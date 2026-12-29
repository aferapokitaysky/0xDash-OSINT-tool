'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { isValidGeoPoint, mapBounds, mapCoordinates, type GeoPoint } from './map-geo';

interface Props {
  points: GeoPoint[];
  mode: '2d' | '3d';
  compact?: boolean;
  selectedIds?: string[];
  focusId?: string;
  focusVersion?: number;
  fitVersion?: number;
  onSelectPoint?: (id: string) => void;
}

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/dark';

export function InvestigationMap({ points, mode, compact = false, selectedIds = [], focusId, focusVersion = 0, fitVersion = 0, onSelectPoint }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const callbackRef = useRef(onSelectPoint);
  const initialRef = useRef({ points, mode });
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const validPoints = useMemo(() => points.filter(isValidGeoPoint), [points]);
  const hasPoints = validPoints.length > 0;
  const focusPoint = validPoints.find((point) => point.id === focusId);
  callbackRef.current = onSelectPoint;
  initialRef.current = { points, mode };

  useEffect(() => {
    let cancelled = false;
    let map: MapLibreMap | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let observer: ResizeObserver | undefined;
    setStatus('loading');
    const initial = initialRef.current.points.filter(isValidGeoPoint);
    const first = initial[0];
    if (!first) { setStatus('error'); return; }
    void import('maplibre-gl').then((maplibre) => {
      if (cancelled || !containerRef.current) return;
      try {
        map = new maplibre.Map({
          container: containerRef.current,
          style: MAP_STYLE,
          center: mapCoordinates(first),
          zoom: compact ? 15 : initial.length === 1 ? 11 : 1,
          pitch: initialRef.current.mode === '3d' ? 50 : 0,
          bearing: initialRef.current.mode === '3d' ? -18 : 0,
          interactive: !compact,
          attributionControl: false,
          antialias: true,
        });
        instanceRef.current = map;
        if (!compact) map.addControl(new maplibre.NavigationControl({ visualizePitch: true }), 'top-right');
        map.on('styleimagemissing', (e) => {
          if (!map || cancelled || map.hasImage(e.id)) return;
          map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
        });
        map.on('load', () => {
          if (!map || cancelled) return;
          const labelLayer = map.getStyle().layers.find((layer) => layer.type === 'symbol' && layer.layout?.['text-field']);
          if (!map.getLayer('investigation-buildings') && map.getSource('openmaptiles')) {
            map.addLayer({
              id: 'investigation-buildings',
              source: 'openmaptiles',
              'source-layer': 'building',
              type: 'fill-extrusion',
              minzoom: 14,
              filter: ['!=', ['get', 'hide_3d'], true],
              paint: {
                'fill-extrusion-color': '#59677b',
                'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
                'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
                'fill-extrusion-opacity': 0.85,
              },
            }, labelLayer?.id);
          }
          if (!compact && initial.length > 1) {
            const bounds = mapBounds(initial);
            if (bounds) map.fitBounds(bounds, { padding: 72, maxZoom: 14, duration: 0 });
          }
          if (timer) clearTimeout(timer);
          setStatus('ready');
        });
        observer = new ResizeObserver(() => map?.resize());
        observer.observe(containerRef.current);
        timer = setTimeout(() => { if (!cancelled) setStatus('error'); }, 15000);
      } catch {
        if (!cancelled) setStatus('error');
      }
    }).catch(() => { if (!cancelled) setStatus('error'); });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      observer?.disconnect();
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = [];
      map?.remove();
      if (instanceRef.current === map) instanceRef.current = null;
    };
  }, [attempt, compact, hasPoints]);

  useEffect(() => {
    const map = instanceRef.current;
    if (!map || status !== 'ready') return;
    let cancelled = false;
    void import('maplibre-gl').then((maplibre) => {
      if (cancelled || instanceRef.current !== map) return;
      markersRef.current.forEach((marker) => marker.remove());
      markersRef.current = validPoints.map((point) => {
        const element = document.createElement(compact ? 'div' : 'button');
        if (element instanceof HTMLButtonElement) element.type = 'button';
        element.className = `investigation-map-marker${selectedIds.includes(point.id) ? ' is-selected' : ''}`;
        if (compact) element.setAttribute('aria-hidden', 'true');
        else element.setAttribute('aria-label', point.label);
        element.title = point.label;
        element.addEventListener('click', (event) => { event.stopPropagation(); callbackRef.current?.(point.id); });
        return new maplibre.Marker({ element, anchor: 'bottom' }).setLngLat(mapCoordinates(point)).addTo(map);
      });
      if (compact) return;
      const selected = selectedIds.map((id) => validPoints.find((point) => point.id === id)).filter((point): point is GeoPoint => Boolean(point));
      const coordinates = selected.slice(0, 2).map(mapCoordinates);
      if (coordinates.length === 2) {
        if (coordinates[1][0] - coordinates[0][0] > 180) coordinates[1][0] -= 360;
        if (coordinates[1][0] - coordinates[0][0] < -180) coordinates[1][0] += 360;
      }
      const line = {
        type: 'FeatureCollection' as const,
        features: coordinates.length === 2 ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates } }] : [],
      };
      const source = map.getSource('investigation-selection');
      if (source instanceof maplibre.GeoJSONSource) source.setData(line);
      else if (!source) {
        map.addSource('investigation-selection', { type: 'geojson', data: line });
        map.addLayer({ id: 'investigation-selection', type: 'line', source: 'investigation-selection', paint: { 'line-color': '#f0b84b', 'line-width': 2, 'line-dasharray': [3, 2] } });
      }
    });
    return () => { cancelled = true; };
  }, [status, validPoints, selectedIds, compact]);

  useEffect(() => {
    const map = instanceRef.current;
    if (!map || status !== 'ready') return;
    map.easeTo({ pitch: mode === '3d' ? 50 : 0, bearing: mode === '3d' ? -18 : 0, zoom: mode === '3d' && validPoints.length === 1 ? Math.max(map.getZoom(), 15) : map.getZoom(), duration: 450 });
  }, [mode, status, validPoints.length]);

  useEffect(() => {
    const map = instanceRef.current;
    if (!map || !focusPoint || status !== 'ready') return;
    map.flyTo({ center: mapCoordinates(focusPoint), zoom: Math.max(map.getZoom(), 13), duration: 800 });
  }, [focusPoint, focusVersion, status]);

  useEffect(() => {
    const map = instanceRef.current;
    if (!map || !fitVersion || status !== 'ready' || !validPoints.length) return;
    if (validPoints.length === 1) map.easeTo({ center: mapCoordinates(validPoints[0]), zoom: 11, duration: 500 });
    else {
      const bounds = mapBounds(validPoints);
      if (bounds) map.fitBounds(bounds, { padding: 72, maxZoom: 14, duration: 500 });
    }
  }, [fitVersion, status, validPoints]);

  useEffect(() => {
    const map = instanceRef.current;
    if (compact && map && status === 'ready' && validPoints[0]) map.setCenter(mapCoordinates(validPoints[0]));
  }, [compact, status, validPoints]);

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#151a20]" onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
      <div ref={containerRef} className="absolute inset-0" aria-label="Географическая карта" />
      {status === 'loading' && <div className="absolute inset-0 flex items-center justify-center bg-[#151a20] text-xs text-zinc-400">Загрузка карты…</div>}
      {status === 'error' && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#151a20] px-3 text-center text-xs text-zinc-300">
          <span>Не удалось загрузить карту.</span>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="rounded-lg border border-white/20 px-2.5 py-1.5 hover:bg-white/10">Повторить</button>
        </div>
      )}
      <div className="absolute bottom-1 right-1 rounded bg-[#111318]/85 px-1.5 py-0.5 text-[9px] text-zinc-300">
        <a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer" className="hover:underline">OpenFreeMap</a>
        {' · '}<a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer" className="hover:underline">© OpenMapTiles</a>
        {' · '}<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="hover:underline">© OpenStreetMap</a>
      </div>
    </div>
  );
}
