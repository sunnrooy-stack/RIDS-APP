export const ADMIN_CONFIG = {
  apiBaseUrl:
    process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:3000/api/v1',
  wsUrl: process.env.NEXT_PUBLIC_WS_URL ?? 'http://127.0.0.1:3000/ws',
  googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '',
};
