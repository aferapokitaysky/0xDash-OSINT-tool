import { BaseProvider, ProviderMetadata, ProviderRunContext, ProviderRunResult } from '@osint/plugin-sdk';
import { EntityKind } from '@osint/types';
import { readJsonLimited } from '../../../common/read-json-limited';

export class CryptoLabelsProvider extends BaseProvider {
  readonly meta: ProviderMetadata = {
    name: 'crypto-labels', displayName: 'Метки адреса Dune',
    description: 'Метки из результата настроенного запроса Dune с указанием источника и даты.',
    supports: [EntityKind.CRYPTO_WALLET], requiresApiKey: true,
    freeTier: 'Доступ зависит от тарифа Dune', homepage: 'https://dune.com/docs/data-catalog/curated/labels/overview',
  };

  override isEnabled(): boolean {
    return super.isEnabled() && /^\d+$/.test(process.env.DUNE_LABELS_QUERY_ID?.trim() || '');
  }

  protected async query(ctx: ProviderRunContext): Promise<ProviderRunResult> {
    const address = ctx.value.trim().toLowerCase();
    if (!/^0x[a-f0-9]{40}$/.test(address)) return { data: null };
    const queryId = process.env.DUNE_LABELS_QUERY_ID?.trim() || '';
    if (!/^\d+$/.test(queryId) || !ctx.apiKey) throw new Error('Для Dune требуются API-ключ и идентификатор запроса меток');
    const url = new URL(`https://api.dune.com/api/v1/query/${queryId}/results`);
    url.searchParams.set('filters', `address = '${address}'`);
    url.searchParams.set('limit', '100');
    let response: Response;
    try {
      response = await fetch(url, { headers: { 'X-Dune-API-Key': ctx.apiKey, Accept: 'application/json' }, signal: AbortSignal.timeout(15_000) });
    } catch {
      throw new Error('Не удалось подключиться к Dune');
    }
    if (!response.ok) throw new Error(`Dune HTTP ${response.status}`);
    const payload = await readJsonLimited(response, 'Dune');
    if (!payload || typeof payload !== 'object') throw new Error('Некорректный ответ Dune');
    const result = (payload as { result?: { rows?: unknown }; next_uri?: unknown; execution_ended_at?: unknown }).result;
    if (!Array.isArray(result?.rows)) throw new Error('Dune не вернул список меток');
    const rows = result.rows.map((value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Некорректная запись Dune');
      const row = value as Record<string, unknown>;
      if (typeof row.address !== 'string' || row.address.toLowerCase() !== address) throw new Error('Запрос Dune вернул запись другого адреса');
      return row;
    });
    return { data: { address, queryId, labels: rows, executionEndedAt: (payload as { execution_ended_at?: unknown }).execution_ended_at ?? null, truncated: Boolean((payload as { next_uri?: unknown }).next_uri), source: 'Dune' } };
  }
}
