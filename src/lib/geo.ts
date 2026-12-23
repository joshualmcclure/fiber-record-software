import type { LatLng, Pole } from "./types";

export function distanceMeters(a: LatLng, b: LatLng): number {
  const toRad = (value: number) => (value * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export type PathDistance = {
  meters: number;
  feet: number;
  inches: number;
  miles: number;
};

export function pathLengthMeters(route: LatLng[]): number {
  let total = 0;
  for (let index = 1; index < route.length; index += 1) {
    total += distanceMeters(route[index - 1], route[index]);
  }
  return total;
}

export function pathDistance(route: LatLng[] | null | undefined): PathDistance | null {
  if (!route || route.length < 2) return null;
  const meters = pathLengthMeters(route);
  return {
    meters,
    feet: meters * 3.280839895013123,
    inches: meters * 39.37007874015748,
    miles: meters / 1609.344,
  };
}

export function formatDistance(value: number, digits: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function nearestPole(point: LatLng, poles: Pole[], maxMeters = 40): Pole | null {
  let best: Pole | null = null;
  let bestDistance = maxMeters;
  for (const pole of poles) {
    const distance = distanceMeters(point, [pole.latitude, pole.longitude]);
    if (distance <= bestDistance) {
      best = pole;
      bestDistance = distance;
    }
  }
  return best;
}
