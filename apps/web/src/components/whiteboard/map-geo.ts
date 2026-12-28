export interface GeoPoint {
  id: string;
  label: string;
  lat: number;
  lon: number;
}

export const MAX_MERCATOR_LATITUDE = 85.05112878;

export function isValidGeoPoint(point: Pick<GeoPoint, 'lat' | 'lon'>): boolean {
  return Number.isFinite(point.lat) && Number.isFinite(point.lon) && Math.abs(point.lat) <= 90 && Math.abs(point.lon) <= 180;
}

export function googleMapsUrl(point: Pick<GeoPoint, 'lat' | 'lon'>): string {
  const params = new URLSearchParams({ api: '1', query: `${point.lat},${point.lon}` });
  return `https://www.google.com/maps/search/?${params.toString()}`;
}

export function mapCoordinates(point: Pick<GeoPoint, 'lat' | 'lon'>): [number, number] {
  return [point.lon, Math.max(-MAX_MERCATOR_LATITUDE, Math.min(MAX_MERCATOR_LATITUDE, point.lat))];
}

/** Подбираем короткую дугу долготы, в том числе через линию перемены дат. */
export function mapBounds(points: GeoPoint[]): [[number, number], [number, number]] | null {
  const valid = points.filter(isValidGeoPoint);
  if (!valid.length) return null;
  const longitudes = valid.map((point) => (point.lon + 360) % 360).sort((a, b) => a - b);
  let largestGap = -1, start = 0;
  for (let i = 0; i < longitudes.length; i++) {
    const next = i + 1 < longitudes.length ? longitudes[i + 1] : longitudes[0] + 360;
    if (next - longitudes[i] > largestGap) { largestGap = next - longitudes[i]; start = next % 360; }
  }
  const unwrapped = longitudes.map((longitude) => longitude < start ? longitude + 360 : longitude);
  let west = Math.min(...unwrapped), east = Math.max(...unwrapped);
  if (west > 180) { west -= 360; east -= 360; }
  const latitudes = valid.map((point) => mapCoordinates(point)[1]);
  return [[west, Math.min(...latitudes)], [east, Math.max(...latitudes)]];
}
