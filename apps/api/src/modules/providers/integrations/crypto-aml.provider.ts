import { BaseProvider, ProviderMetadata, ProviderRunContext, ProviderRunResult } from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { readJsonLimited } from '../../../common/read-json-limited';

export class CryptoAmlProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'crypto-aml', displayName: 'Жалобы Chainabuse',
    description: 'Публичные жалобы на адрес. Сообщения не подтверждают причастность владельца к мошенничеству.',
    supports: [EntityKind.CRYPTO_WALLET], requiresApiKey: true,
    freeTier: 'Лимит и доступ зависят от учётной записи Chainabuse', homepage: 'https://www.chainabuse.com/',
  };

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult> {
    const address = ctx.value.trim();
    if (!address || address.length > 128 || !/^[a-zA-Z0-9:_-]+$/.test(address)) throw new Error('Некорректный адрес кошелька');
    if (!ctx.apiKey) throw new Error('Для Chainabuse нужен API-ключ');
    const url = new URL('https://api.chainabuse.com/v0/reports');
    url.searchParams.set('address', address);
    url.searchParams.set('page', '1');
    url.searchParams.set('perPage', '50');
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Accept: 'application/json', Authorization: `Basic ${Buffer.from(`${ctx.apiKey}:${ctx.apiKey}`).toString('base64')}` },
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new Error('Не удалось подключиться к Chainabuse');
    }
    if (!response.ok) throw new Error(`Chainabuse HTTP ${response.status}`);
    const reports = await readJsonLimited(response, 'Chainabuse');
    if (!reports || typeof reports !== 'object') throw new Error('Некорректный ответ Chainabuse');
    return { data: { address, reports, source: 'Chainabuse', maxReports: 50, note: 'Жалобы требуют независимой проверки. Отсутствие жалоб не подтверждает безопасность адреса.' } };
  }
}
