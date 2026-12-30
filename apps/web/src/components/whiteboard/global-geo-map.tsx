'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X, MapPin, Plane, Car, Navigation, LocateFixed, ArrowUpRight } from 'lucide-react';
import type { BoardMapCard } from '@/lib/api';
import { GlassSelect } from '@/components/ui/primitives';
import { estimateTravelTimes, haversineKm } from './whiteboard-geometry';
import { GoogleMapsLink } from './google-maps-link';
import { InvestigationMap } from './investigation-map';
import { isValidGeoPoint } from './map-geo';

interface Props {
  maps: BoardMapCard[];
  onFocusCard: (cardId: string) => void;
  onClose: () => void;
}

export function GlobalGeoMapModal({ maps, onFocusCard, onClose }: Props) {
  const points = useMemo(() => maps.filter(isValidGeoPoint), [maps]);
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [pointAId, setPointAId] = useState(points[0]?.id ?? '');
  const [pointBId, setPointBId] = useState('');
  const [focused, setFocused] = useState<{ id: string; version: number } | null>(null);
  const [fitVersion, setFitVersion] = useState(0);
  const pointA = points.find((point) => point.id === pointAId);
  const pointB = points.find((point) => point.id === pointBId);
  const selectedIds = useMemo(() => [pointAId, pointBId].filter(Boolean), [pointAId, pointBId]);
  const travel = useMemo(() => {
    if (!pointA || !pointB || pointA.id === pointB.id) return null;
    const km = haversineKm(pointA.lat, pointA.lon, pointB.lat, pointB.lon);
    return { km, ...estimateTravelTimes(km) };
  }, [pointA, pointB]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) { if (event.key === 'Escape') onClose(); }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  function selectPoint(id: string) {
    if (!pointAId || (pointAId && pointBId && pointAId !== pointBId)) {
      setPointAId(id);
      setPointBId('');
    } else if (id !== pointAId) setPointBId(id);
  }

  function focusPoint(id: string) {
    setFocused((previous) => ({ id, version: (previous?.version ?? 0) + 1 }));
  }

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="investigation-map-title" className="fixed inset-0 z-50 flex flex-col bg-[#101216] text-zinc-100">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#6c8cd5]/15 text-[#91adf0]"><MapPin className="h-4 w-4" /></div>
          <div className="min-w-0">
            <h3 id="investigation-map-title" className="text-sm font-semibold">Геокарта расследования</h3>
            <p className="text-xs text-zinc-400">{points.length} {points.length === 1 ? 'точка' : points.length >= 2 && points.length <= 4 ? 'точки' : 'точек'} · Выберите две точки для расчёта расстояния</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {points.length > 0 && <button type="button" onClick={() => setFitVersion((value) => value + 1)} className="rounded-lg border border-white/10 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-white/10 hover:text-white">Все точки</button>}
          <div className="flex rounded-lg border border-white/10 bg-[#1b1e24] p-0.5 text-xs">
            {(['2d', '3d'] as const).map((item) => <button key={item} type="button" aria-pressed={mode === item} onClick={() => setMode(item)} className={`rounded-md px-3 py-1.5 ${mode === item ? 'bg-[#6c8cd5] text-white' : 'text-zinc-400 hover:text-white'}`}>{item.toUpperCase()}</button>)}
          </div>
          <button type="button" aria-label="Закрыть карту" onClick={onClose} className="rounded-lg p-2 text-zinc-400 hover:bg-white/10 hover:text-white"><X className="h-4 w-4" /></button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 md:flex-row md:p-4">
        <div className="relative min-h-[300px] flex-1 overflow-hidden rounded-2xl border border-white/10 bg-[#151a20]">
          {points.length ? <InvestigationMap points={points} mode={mode} selectedIds={selectedIds} onSelectPoint={selectPoint} focusId={focused?.id} focusVersion={focused?.version} fitVersion={fitVersion} /> : <div className="flex h-full items-center justify-center px-6 text-center text-sm text-zinc-400">На доске пока нет точек с корректными координатами.</div>}
          {mode === '3d' && points.length > 0 && <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-[#161a21]/90 px-3 py-2 text-[11px] text-zinc-300">Перемещайте карту и меняйте масштаб</div>}
        </div>
        <aside className="flex max-h-[40vh] w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#191c22] md:max-h-none md:w-80">
          <div className="border-b border-white/10 px-4 py-3">
            <div className="flex items-center justify-between"><h4 className="text-sm font-semibold">Точки на доске</h4><span className="text-xs text-zinc-400">{points.length}</span></div>
            {maps.length > points.length && <p className="mt-1 text-[11px] text-zinc-400">Точки с некорректными координатами не показаны.</p>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-2 wb-scroll">
            {points.map((point) => (
              <div key={point.id} className={`flex items-center gap-1 rounded-xl px-2 py-2 ${selectedIds.includes(point.id) ? 'bg-[#6c8cd5]/15' : 'hover:bg-white/5'}`}>
                <button type="button" onClick={() => { selectPoint(point.id); focusPoint(point.id); }} className="min-w-0 flex-1 text-left" title="Выбрать и показать на карте">
                  <span className="block truncate text-xs font-medium text-zinc-100">{point.label}</span>
                  <span className="mt-0.5 block font-mono text-[10px] text-zinc-400">{point.lat.toFixed(4)}, {point.lon.toFixed(4)}</span>
                </button>
                <button type="button" title="Показать на карте" aria-label={`Показать ${point.label} на карте`} onClick={() => focusPoint(point.id)} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"><LocateFixed className="h-3.5 w-3.5" /></button>
                <button type="button" title="Перейти к карточке на доске" aria-label={`Перейти к карточке ${point.label}`} onClick={() => { onFocusCard(point.id); onClose(); }} className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"><ArrowUpRight className="h-3.5 w-3.5" /></button>
                <GoogleMapsLink point={point} compact />
              </div>
            ))}
          </div>
          {points.length >= 2 && (
            <div className="border-t border-white/10 p-3">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold"><Navigation className="h-3.5 w-3.5 text-amber-400" />Расстояние между точками</div>
              <div className="grid grid-cols-2 gap-2">
                <GlassSelect value={pointAId} onChange={setPointAId} ariaLabel="Первая точка для расчёта расстояния" placeholder="Точка A" options={points.map((point) => ({ value: point.id, label: point.label }))} />
                <GlassSelect value={pointBId} onChange={setPointBId} ariaLabel="Вторая точка для расчёта расстояния" placeholder="Точка B" options={[{ value: '', label: 'Точка B' }, ...points.map((point) => ({ value: point.id, label: point.label }))]} />
              </div>
              {travel ? <div className="mt-3 rounded-xl bg-black/20 px-3 py-2">
                <div className="text-sm font-semibold text-amber-300">{travel.km.toLocaleString('ru-RU')} км</div>
                <div className="mt-1 flex gap-4 text-[11px] text-zinc-300"><span className="flex items-center gap-1"><Plane className="h-3 w-3" /> ~{travel.flightHours} ч</span><span className="flex items-center gap-1"><Car className="h-3 w-3" /> ~{travel.driveHours} ч</span></div>
                <p className="mt-1.5 text-[10px] leading-4 text-zinc-400">По прямой; время указано приблизительно, без учёта маршрута.</p>
              </div> : <p className="mt-2 text-[11px] text-zinc-400">Выберите две разные точки.</p>}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
