export type ParsedCoords = { latitude: number; longitude: number };

const PAIR =
  /^\s*([+-]?\d+(?:\.\d+)?)\s*[,;\s]\s*([+-]?\d+(?:\.\d+)?)\s*$/;

export function isValidLatitude(value: number): boolean {
  return Number.isFinite(value) && value >= -90 && value <= 90;
}

export function isValidLongitude(value: number): boolean {
  return Number.isFinite(value) && value >= -180 && value <= 180;
}

export function parseCoordinatePair(value: string): ParsedCoords | null {
  const match = PAIR.exec(value);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (!isValidLatitude(latitude) || !isValidLongitude(longitude)) return null;
  return { latitude, longitude };
}

export function parseLatLngFields(
  latitudeText: string,
  longitudeText: string,
): ParsedCoords | { error: string } | null {
  const combined = parseCoordinatePair(latitudeText) ?? parseCoordinatePair(longitudeText);
  if (combined && (latitudeText.includes(",") || longitudeText.includes(","))) {
    return combined;
  }
  if (!latitudeText.trim() && !longitudeText.trim()) return null;
  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);
  if (!latitudeText.trim() || !longitudeText.trim() || !isValidLatitude(latitude) || !isValidLongitude(longitude)) {
    return { error: "Enter a valid latitude and longitude, or paste a pair such as 34.6948, -84.4821." };
  }
  return { latitude, longitude };
}

export function formatCoord(value: number): string {
  return String(Number(value.toFixed(6)));
}
