import * as crypto from 'node:crypto';

/**
 * Constant-time string comparison using SHA-256 pre-hashing so neither timing nor length leaks.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Resolves strict CORS origins: never allows wildcard '*' in production.
 */
export function resolveCorsOriginConfig(): boolean | string[] {
  const raw = (process.env.CORS_ORIGIN ?? '*').trim();
  const isProd = process.env.NODE_ENV === 'production';

  if (raw === '*') {
    return isProd ? false : true;
  }

  const origins = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return origins.length > 0 ? origins : false;
}
