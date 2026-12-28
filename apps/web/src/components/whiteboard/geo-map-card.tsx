'use client';

import React, { useState } from 'react';
import { MapPin, Copy, Check, Pencil, X } from 'lucide-react';
import type { BoardMapCard } from '@/lib/api';
import { GoogleMapsLink } from './google-maps-link';
import { InvestigationMap } from './investigation-map';
import { isValidGeoPoint } from './map-geo';

interface Props {
  map: BoardMapCard;
  onCopyCoords: (text: string) => void;
  onUpdateLabel?: (nextLabel: string) => void;
  onRemove: () => void;
}

export function GeoMapCard({ map, onCopyCoords, onUpdateLabel, onRemove }: Props) {
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(map.label);
  const coordsText = `${map.lat.toFixed(5)}, ${map.lon.toFixed(5)}`;

  function commitEdit() {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== map.label) onUpdateLabel?.(trimmed);
  }

  return (
    <div className="overflow-hidden rounded-xl bg-[#18181b]">
      <div className="flex cursor-move items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#8daaf0]" />
          {editing ? (
            <input autoFocus value={draft} onPointerDown={(event) => event.stopPropagation()} onChange={(event) => setDraft(event.target.value)} onBlur={commitEdit}
              onKeyDown={(event) => { if (event.key === 'Enter') commitEdit(); if (event.key === 'Escape') { setDraft(map.label); setEditing(false); } }}
              aria-label="Название локации" className="w-full rounded border border-[#6c8cd5] bg-[#141416] px-1.5 py-0.5 text-[11px] text-white outline-none" />
          ) : <span className="truncate text-[11.5px] font-semibold text-zinc-100" title={map.label}>{map.label}</span>}
        </div>
        <div className="flex shrink-0 items-center gap-1" onPointerDown={(event) => event.stopPropagation()}>
          <div className="flex rounded-lg border border-white/10 bg-[#111113] p-0.5 text-[10px]">
            {(['2d', '3d'] as const).map((item) => (
              <button key={item} type="button" aria-pressed={mode === item} onClick={() => setMode(item)} className={`rounded-md px-1.5 py-0.5 ${mode === item ? 'bg-[#303744] text-white' : 'text-zinc-400 hover:text-white'}`}>{item.toUpperCase()}</button>
            ))}
          </div>
          {onUpdateLabel && <button type="button" onClick={() => { setDraft(map.label); setEditing(true); }} title="Переименовать локацию" className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"><Pencil className="h-3 w-3" /></button>}
          <button type="button" onClick={onRemove} title="Скрыть карту" className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white"><X className="h-3 w-3" /></button>
        </div>
      </div>
      <div className="h-[155px]">
        {isValidGeoPoint(map) ? <InvestigationMap points={[map]} mode={mode} compact /> : <div className="flex h-full items-center justify-center text-xs text-zinc-400">Некорректные координаты</div>}
      </div>
      <div className="flex items-center justify-between gap-1 border-t border-white/[0.07] px-2.5 py-1.5" onPointerDown={(event) => event.stopPropagation()}>
        <span className="truncate font-mono text-[10px] text-zinc-300">{coordsText}</span>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => { onCopyCoords(coordsText); setCopied(true); setTimeout(() => setCopied(false), 1600); }} title="Копировать координаты" className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-white">
            {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          </button>
          {isValidGeoPoint(map) && <GoogleMapsLink point={map} compact />}
        </div>
      </div>
    </div>
  );
}
