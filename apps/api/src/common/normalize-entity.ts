export function normalizeEntityValue(kind: string, value: string): string {
  const trimmed = value.trim();
  if (kind === 'CRYPTO_WALLET' && !/^0x[0-9a-f]{40}$/i.test(trimmed)) return trimmed;
  if (kind === 'URL') return trimmed;
  return trimmed.toLowerCase();
}
