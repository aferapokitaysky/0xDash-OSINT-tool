import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Validates that an external URL uses strictly http: or https: protocol.
 * Blocks javascript:, data:, vbscript:, file:, and malformed URLs to prevent XSS.
 */
export function safeHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

const ALLOWED_APP_PROTOCOLS = new Set(['http:', 'https:', 'viber:', 'tg:', 'mailto:', 'tel:']);

/**
 * Validates that an external link uses either http/https or an explicitly allowlisted
 * local messenger/contact URI scheme (viber:, tg:, mailto:, tel:).
 * Blocks javascript:, data:, vbscript:, file:, and control characters.
 */
export function safeAppOrHttpUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (ALLOWED_APP_PROTOCOLS.has(parsed.protocol)) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}
