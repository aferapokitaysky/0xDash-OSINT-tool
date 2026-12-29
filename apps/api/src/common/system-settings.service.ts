import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'node:crypto';
import { PrismaService } from '../modules/prisma/prisma.service';

const ENC_PREFIX = 'enc:v1:';

/**
 * Persistent key-value store backed by PostgreSQL ("SystemSetting" table)
 * with transparent AES-256-GCM encryption at rest.
 *
 * Survives container rebuilds, API restarts, and browser reloads.
 * Lazily ensures the table exists so zero manual migrations are required.
 */
@Injectable()
export class SystemSettingsService {
  private readonly logger = new Logger(SystemSettingsService.name);
  private tableReady: Promise<void> | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {}

  private deriveKey(): Buffer {
    const secret =
      this.configService.get<string>('SETTINGS_ENCRYPTION_KEY') ||
      this.configService.get<string>('JWT_ACCESS_SECRET') ||
      this.configService.get<string>('DATABASE_URL') ||
      '0xdash-local-settings-fallback-key';
    return crypto
      .createHash('sha256')
      .update(`0xdash:system-settings:v1:${secret}`)
      .digest();
  }

  private encrypt(plaintext: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.deriveKey(), iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${ENC_PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  private decrypt(stored: string): string {
    if (!stored.startsWith(ENC_PREFIX)) {
      return stored;
    }
    const parts = stored.slice(ENC_PREFIX.length).split(':');
    if (parts.length !== 3) {
      throw new Error('Malformed encrypted setting payload');
    }
    const [ivHex, tagHex, dataHex] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      this.deriveKey(),
      Buffer.from(ivHex, 'hex'),
    );
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  private ensureTable(): Promise<void> {
    if (!this.tableReady) {
      this.tableReady = this.prisma
        .$executeRawUnsafe(
          `CREATE TABLE IF NOT EXISTS "SystemSetting" (
            "key" TEXT PRIMARY KEY,
            "value" TEXT NOT NULL,
            "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
          )`,
        )
        .then(() => undefined)
        .catch((err) => {
          this.tableReady = null;
          throw err;
        });
    }
    return this.tableReady;
  }

  async getJson<T>(key: string): Promise<T | null> {
    try {
      await this.ensureTable();
      const rows = await this.prisma.$queryRawUnsafe<Array<{ value: string }>>(
        `SELECT "value" FROM "SystemSetting" WHERE "key" = $1 LIMIT 1`,
        key,
      );
      if (!rows || rows.length === 0) return null;
      const raw = this.decrypt(rows[0].value);
      return JSON.parse(raw) as T;
    } catch (err) {
      this.logger.warn(`Failed to read setting "${key}" from DB: ${(err as Error).message}`);
      return null;
    }
  }

  async setJson(key: string, payload: unknown): Promise<void> {
    await this.ensureTable();
    const encoded = this.encrypt(JSON.stringify(payload));
    await this.prisma.$executeRawUnsafe(
      `INSERT INTO "SystemSetting" ("key", "value", "updatedAt")
       VALUES ($1, $2, NOW())
       ON CONFLICT ("key")
       DO UPDATE SET "value" = EXCLUDED."value", "updatedAt" = NOW()`,
      key,
      encoded,
    );
  }

  async delete(key: string): Promise<void> {
    try {
      await this.ensureTable();
      await this.prisma.$executeRawUnsafe(
        `DELETE FROM "SystemSetting" WHERE "key" = $1`,
        key,
      );
    } catch (err) {
      this.logger.warn(`Failed to delete setting "${key}" from DB: ${(err as Error).message}`);
    }
  }
}
