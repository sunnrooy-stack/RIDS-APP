const DEFAULT_PROD_API_BASE_URL = 'https://rids-app22.onrender.com/api/v1';
const DEFAULT_PROD_WS_URL = 'https://rids-app22.onrender.com/ws';

function resolvePublicUrl(raw: string | undefined, fallback: string): string {
  const value = raw?.trim();
  if (!value) return fallback;
  const isLocalTarget = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/|$)/i.test(
    value,
  );
  if (
    isLocalTarget &&
    typeof window !== 'undefined' &&
    !/^(127\.0\.0\.1|localhost)$/i.test(window.location.hostname)
  ) {
    return fallback;
  }
  return value.replace(/\/+$/, '');
}

export const ADMIN_CONFIG = {
  get apiBaseUrl(): string {
    return resolvePublicUrl(
      process.env.NEXT_PUBLIC_API_BASE_URL,
      DEFAULT_PROD_API_BASE_URL,
    );
  },
  get wsUrl(): string {
    return resolvePublicUrl(
      process.env.NEXT_PUBLIC_WS_URL,
      DEFAULT_PROD_WS_URL,
    );
  },
  googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '',
};
