export const ADMIN_CONFIG = {
  apiBaseUrl:
    process.env.NEXT_PUBLIC_API_BASE_URL ??
    'https://rids-app22.onrender.com/api/v1',
  wsUrl:
    process.env.NEXT_PUBLIC_WS_URL ?? 'https://rids-app22.onrender.com/ws',
  googleMapsApiKey: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? '',
};
