export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export async function estimateRouteDistanceAndDuration(
  pickupLat: number,
  pickupLng: number,
  dropLat: number,
  dropLng: number,
  googleMapsApiKey?: string,
): Promise<{ distanceKm: number; durationMin: number; polyline?: string }> {
  if (googleMapsApiKey && googleMapsApiKey.trim().length > 0) {
    try {
      const url = new URL(
        'https://maps.googleapis.com/maps/api/directions/json',
      );
      url.searchParams.set('origin', `${pickupLat},${pickupLng}`);
      url.searchParams.set('destination', `${dropLat},${dropLng}`);
      url.searchParams.set('mode', 'driving');
      url.searchParams.set('key', googleMapsApiKey);

      const response = await fetch(url.toString());
      if (response.ok) {
        const data = (await response.json()) as {
          status?: string;
          routes?: Array<{
            overview_polyline?: { points?: string };
            legs?: Array<{
              distance?: { value?: number };
              duration?: { value?: number };
            }>;
          }>;
        };
        const leg = data.routes?.[0]?.legs?.[0];
        if (
          data.status === 'OK' &&
          leg?.distance?.value != null &&
          leg?.duration?.value != null
        ) {
          return {
            distanceKm: Math.max(
              0.5,
              Number((leg.distance.value / 1000).toFixed(2)),
            ),
            durationMin: Math.max(2, Math.ceil(leg.duration.value / 60)),
            polyline: data.routes?.[0]?.overview_polyline?.points,
          };
        }
      }
    } catch {
      // Fallback to road-adjusted Haversine if external Directions call fails
    }
  }

  const straightKm = haversineDistanceKm(
    pickupLat,
    pickupLng,
    dropLat,
    dropLng,
  );
  // Indian urban road factor ~1.28x over straight-line distance
  const distanceKm = Math.max(0.5, Number((straightKm * 1.28).toFixed(2)));
  // Average Indian urban speed ~24 km/h -> 2.5 min/km
  const durationMin = Math.max(3, Math.ceil(distanceKm * 2.5));
  return { distanceKm, durationMin };
}
