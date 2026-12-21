import * as crypto from 'node:crypto';

export enum AdminRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  CITY_ADMIN = 'CITY_ADMIN',
  OPERATIONS_MANAGER = 'OPERATIONS_MANAGER',
  FINANCE_MANAGER = 'FINANCE_MANAGER',
  CUSTOMER_SUPPORT = 'CUSTOMER_SUPPORT',
  COMPLIANCE_OFFICER = 'COMPLIANCE_OFFICER',
}

export const ROLE_DEFAULT_PERMISSIONS: Record<AdminRole, string[]> = {
  [AdminRole.SUPER_ADMIN]: ['*'],
  [AdminRole.CITY_ADMIN]: [
    'dashboard:read',
    'monitoring:read',
    'customers:read',
    'customers:write',
    'drivers:read',
    'drivers:write',
    'documents:read',
    'documents:write',
    'vehicles:read',
    'vehicles:write',
    'trips:read',
    'reports:read',
    'support:read',
    'support:write',
    'safety:read',
    'notifications:write',
  ],
  [AdminRole.OPERATIONS_MANAGER]: [
    'dashboard:read',
    'monitoring:read',
    'drivers:read',
    'vehicles:read',
    'trips:read',
    'trips:write',
    'safety:read',
    'safety:write',
    'support:read',
    'notifications:write',
  ],
  [AdminRole.FINANCE_MANAGER]: [
    'dashboard:read',
    'finance:read',
    'finance:write',
    'payouts:read',
    'payouts:write',
    'subscriptions:read',
    'subscriptions:write',
    'pricing:read',
    'pricing:write',
    'coupons:read',
    'coupons:write',
    'reports:read',
    'trips:read',
  ],
  [AdminRole.CUSTOMER_SUPPORT]: [
    'dashboard:read',
    'customers:read',
    'drivers:read',
    'trips:read',
    'support:read',
    'support:write',
    'safety:read',
    'safety:write',
    'notifications:write',
  ],
  [AdminRole.COMPLIANCE_OFFICER]: [
    'dashboard:read',
    'drivers:read',
    'documents:read',
    'documents:write',
    'vehicles:read',
    'compliance:read',
    'compliance:write',
    'cities:read',
    'reports:read',
    'safety:read',
  ],
};

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(length = 20): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += BASE32_ALPHABET[bytes[i] % 32];
  }
  return out;
}

function decodeBase32(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpCode(secret: string, timestampMs = Date.now()): string {
  const counter = Math.floor(timestampMs / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter), 0);
  const key = decodeBase32(secret);
  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return (code % 1_000_000).toString().padStart(6, '0');
}

export function verifyTotpCode(secret: string, token: string): boolean {
  const trimmed = token.trim();
  if (!/^\d{6}$/.test(trimmed)) return false;
  const now = Date.now();
  for (const delta of [-30_000, 0, 30_000]) {
    const candidate = generateTotpCode(secret, now + delta);
    if (
      crypto.timingSafeEqual(
        Buffer.from(candidate, 'utf8'),
        Buffer.from(trimmed, 'utf8'),
      )
    ) {
      return true;
    }
  }
  return false;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return '';
  if (phone.length < 6) return '****';
  return `${phone.slice(0, 4)}****${phone.slice(-3)}`;
}

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  const prefix = user.length > 2 ? user.slice(0, 2) : user.slice(0, 1);
  return `${prefix}***@${domain}`;
}
