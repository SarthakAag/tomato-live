
const EARTH_RADIUS_KM = 6371;
const AVERAGE_SPEED_KMH = 25;

function toRadians(value: number): number {
  return value * Math.PI / 180;
}

export function calculateEta(
  riderLat: number,
  riderLng: number,
  deliveryLat: number,
  deliveryLng: number
) {
  const dLat = toRadians(deliveryLat - riderLat);
  const dLng = toRadians(deliveryLng - riderLng);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(riderLat)) *
    Math.cos(toRadians(deliveryLat)) *
    Math.sin(dLng / 2) ** 2;

  const distanceKm =
    2 * EARTH_RADIUS_KM *
    Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  const etaMinutes = Math.ceil(
    (distanceKm / AVERAGE_SPEED_KMH) * 60
  );

  return {
    distanceKm: Number(distanceKm.toFixed(2)),
    etaMinutes
  };
}
