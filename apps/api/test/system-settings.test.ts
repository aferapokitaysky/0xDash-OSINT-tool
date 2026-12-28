import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../src/modules/prisma/prisma.service';
import { SystemSettingsService } from '../src/common/system-settings.service';

function createMockDb() {
  const store = new Map<string, string>();
  const prisma = {
    $executeRawUnsafe: async (sql: string, ...args: unknown[]) => {
      if (sql.includes('CREATE TABLE')) return 0;
      if (sql.includes('INSERT INTO "SystemSetting"')) {
        store.set(String(args[0]), String(args[1]));
        return 1;
      }
      if (sql.includes('DELETE FROM "SystemSetting"')) {
        store.delete(String(args[0]));
        return 1;
      }
      return 0;
    },
    $queryRawUnsafe: async (_sql: string, key: string) => {
      const value = store.get(key);
      return value !== undefined ? [{ value }] : [];
    },
  };
  const config = {
    get: (k: string) => (k === 'JWT_ACCESS_SECRET' ? 'super-secret-test-key-32-chars!!' : undefined),
  };
  return {
    store,
    service: new SystemSettingsService(
      prisma as unknown as PrismaService,
      config as unknown as ConfigService,
    ),
  };
}

test('SystemSettingsService шифрует API-ключи в AES-256-GCM и расшифровывает обратно', async () => {
  const { store, service } = createMockDb();
  const secretPayload = { geminiApiKey: 'AIzaSyTestSecretKey123456789', geminiModel: 'gemini-helium' };

  await service.setJson('ai.config', secretPayload);

  const rawStored = store.get('ai.config');
  assert.ok(rawStored, 'Запись должна быть сохранена в БД');
  assert.ok(rawStored.startsWith('enc:v1:'), 'Значение должно храниться в зашифрованном формате enc:v1:');
  assert.ok(!rawStored.includes('AIzaSyTestSecretKey123456789'), 'Открытый API-ключ не должен попадать в БД');

  const loaded = await service.getJson<typeof secretPayload>('ai.config');
  assert.deepEqual(loaded, secretPayload);
});

test('SystemSettingsService использует уникальный случайный IV при каждом сохранении', async () => {
  const { store, service } = createMockDb();
  const payload = { shodan: 'shodan-secret-key-xyz' };

  await service.setJson('providers.keys', payload);
  const firstCipher = store.get('providers.keys');

  await service.setJson('providers.keys', payload);
  const secondCipher = store.get('providers.keys');

  assert.notEqual(firstCipher, secondCipher, 'Повторное шифрование должно давать разный шифротекст');
  assert.deepEqual(await service.getJson('providers.keys'), payload);
});

test('SystemSettingsService безопасно отклоняет подделку шифротекста и поддерживает delete', async () => {
  const { store, service } = createMockDb();
  await service.setJson('ai.config', { geminiApiKey: 'AIzaSyValidKey123456' });

  const original = store.get('ai.config')!;
  const tampered = `${original.slice(0, -4)}ffff`;
  store.set('ai.config', tampered);

  // Tampered auth tag / ciphertext must not crash and must return null
  const result = await service.getJson('ai.config');
  assert.equal(result, null);

  // Legacy plaintext JSON fallback still works
  store.set('legacy.key', JSON.stringify({ ok: true }));
  assert.deepEqual(await service.getJson('legacy.key'), { ok: true });

  await service.delete('legacy.key');
  assert.equal(await service.getJson('legacy.key'), null);
});
