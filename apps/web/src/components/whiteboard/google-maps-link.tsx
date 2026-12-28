import Image from 'next/image';
import { googleMapsUrl, type GeoPoint } from './map-geo';

export function GoogleMapsLink({ point, compact = false }: { point: Pick<GeoPoint, 'lat' | 'lon'>; compact?: boolean }) {
  return (
    <a
      href={googleMapsUrl(point)}
      target="_blank"
      rel="noopener noreferrer"
      title="Открыть в Google Maps"
      aria-label="Открыть в Google Maps"
      className="inline-flex shrink-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-[11px] text-zinc-200 transition hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8eabf0]"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <Image src="/brands/google-maps.png" width={18} height={18} alt="" unoptimized />
      {!compact && <span>Google Maps</span>}
    </a>
  );
}
