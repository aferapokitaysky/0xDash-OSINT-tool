'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Upload } from 'lucide-react';
import { api, detectEntityKind, type EntityKind } from '@/lib/api';

export default function ImportPage() {
  const router = useRouter();
  const client = useQueryClient();
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function processFile(file: File) {
    const ext = file.name.toLowerCase();
    if (!ext.endsWith('.json') && !ext.endsWith('.html') && !ext.endsWith('.htm')) {
      setError('Поддерживаются только файлы .json, .html и .htm.');
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setError('Размер файла превышает 100 MB.');
      return;
    }
    setBusy(true);
    setError(null);
    setStatus(`Обработка ${file.name}…`);

    try {
      const text = await file.text();
      const baseTitle = file.name.replace(/\.(json|html|htm)$/i, '') || 'Импортированная доска';

      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed = JSON.parse(text) as Record<string, unknown>;
        const invMeta = parsed.investigation as { title?: string; description?: string } | undefined;
        const created = await api.createInvestigation({
          title: invMeta?.title ? `${invMeta.title} (импорт)` : baseTitle,
          description: invMeta?.description ?? 'Импортировано из JSON',
        });

        const rawGraph = (parsed.graph ?? parsed) as {
          nodes?: Array<{ id?: string; label?: string; kind?: EntityKind }>;
          positions?: Record<string, { x: number; y: number }>;
        };
        const idMap: Record<string, string> = {};

        const rawNodes = (rawGraph.nodes ?? []).filter((n) => Boolean(n.label));
        let importedCount = 0;
        for (const node of rawNodes) {
          if (!node.label) continue;
          importedCount++;
          setStatus(`Импорт индикаторов: ${importedCount} / ${rawNodes.length}…`);
          const kind = node.kind || detectEntityKind(node.label) || 'DOMAIN';
          const attached = await api.addEntity(created.id, { kind, value: node.label });
          if (node.id) idMap[node.id] = attached.entity.id;
        }

        const remappedPositions: Record<string, { x: number; y: number }> = {};
        for (const [k, v] of Object.entries(rawGraph.positions ?? {})) {
          remappedPositions[idMap[k] ?? k] = v;
        }

        const rawManualEdges = Array.isArray(parsed.manualEdges)
          ? (parsed.manualEdges as Array<{ id?: string; source?: string; target?: string; relation?: string; confidence?: number; sourceName?: string }>)
          : [];
        const remappedManualEdges = rawManualEdges
          .filter((e) => e && typeof e.source === 'string' && typeof e.target === 'string')
          .map((e) => ({
            ...e,
            source: idMap[e.source!] ?? e.source!,
            target: idMap[e.target!] ?? e.target!,
          }))
          .filter((e) => e.source && e.target && e.source !== e.target);

        const rawCardColors = (parsed.cardColors ?? (parsed.graph as Record<string, unknown> | undefined)?.cardColors) as Record<string, string> | undefined;
        const remappedCardColors: Record<string, string> = {};
        if (rawCardColors && typeof rawCardColors === 'object') {
          for (const [k, v] of Object.entries(rawCardColors)) {
            remappedCardColors[idMap[k] ?? k] = v;
          }
        }

        const rawClusters = (parsed.clusters ?? (parsed.graph as Record<string, unknown> | undefined)?.clusters) as Array<{ id: string; name: string; color: string; cardIds: string[] }> | undefined;
        const remappedClusters = Array.isArray(rawClusters)
          ? rawClusters.map((c) => ({
              ...c,
              cardIds: Array.isArray(c.cardIds) ? c.cardIds.map((cid) => idMap[cid] ?? cid) : [],
            }))
          : [];

        await api.saveGraph(created.id, {
          positions: remappedPositions,
          notes: Array.isArray(parsed.notes) ? parsed.notes.map((note: Record<string, unknown>) => ({ ...note, ...(typeof note.sourceEntityId === 'string' ? { sourceEntityId: idMap[note.sourceEntityId] ?? note.sourceEntityId } : {}) })) : [],
          maps: Array.isArray(parsed.maps) ? parsed.maps.map((map: Record<string, unknown>) => ({ ...map, ...(typeof map.sourceNodeId === 'string' ? { sourceNodeId: idMap[map.sourceNodeId] ?? map.sourceNodeId } : {}) })) : [],
          manualEdges: remappedManualEdges,
          strokes: Array.isArray(parsed.strokes) ? parsed.strokes : [],
          hiddenIds: Array.isArray(parsed.hiddenIds) ? parsed.hiddenIds.filter((id): id is string => typeof id === 'string').map((id) => idMap[id] ?? id) : [],
          pinnedIds: Array.isArray(parsed.pinnedIds) ? parsed.pinnedIds.filter((id): id is string => typeof id === 'string').map((id) => idMap[id] ?? id) : [],
          cardConfidence: parsed.cardConfidence && typeof parsed.cardConfidence === 'object' && !Array.isArray(parsed.cardConfidence) ? Object.fromEntries(Object.entries(parsed.cardConfidence).map(([id, value]) => [idMap[id] ?? id, value])) : {},
          ...(typeof parsed.zoom === 'number' && Number.isFinite(parsed.zoom) ? { zoom: parsed.zoom } : {}),
          ...(parsed.pan && typeof parsed.pan === 'object' ? { pan: parsed.pan } : {}),
          ...(Object.keys(remappedCardColors).length ? { cardColors: remappedCardColors } : {}),
          ...(remappedClusters.length ? { clusters: remappedClusters } : {}),
        });

        client.invalidateQueries({ queryKey: ['investigations'] });
        setStatus('Доска успешно импортирована! Открываю…');
        setTimeout(() => router.push(`/investigations/${created.id}`), 500);
        return;
      }

      // HTML / HTM import: extract IPs, emails, domains into a new board
      const created = await api.createInvestigation({
        title: baseTitle,
        description: `Импортировано из ${file.name}`,
      });
      const ips = Array.from(new Set(text.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) ?? [])).slice(0, 15);
      const emails = Array.from(new Set(text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? [])).slice(0, 15);

      let imported = 0;
      for (const ip of ips) {
        if (await api.addEntity(created.id, { kind: 'IP', value: ip }).catch(() => null)) imported++;
      }
      for (const em of emails) {
        if (await api.addEntity(created.id, { kind: 'EMAIL', value: em }).catch(() => null)) imported++;
      }

      client.invalidateQueries({ queryKey: ['investigations'] });
      const failed = ips.length + emails.length - imported;
      setStatus(`Импортировано индикаторов: ${imported}.${failed ? ` Не удалось добавить: ${failed}.` : ''} Открываю доску…`);
      setTimeout(() => router.push(`/investigations/${created.id}`), 600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось импортировать файл.');
      setStatus(null);
    } finally {
      setBusy(false);
    }
  }

  function onDrop(e: React.DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-xl flex-col items-center justify-center animate-fade-up text-center">
      <h1 className="text-xl font-semibold text-white">Импорт данных и досок</h1>
      <p className="mt-1.5 text-xs text-zinc-500">Загрузите ранее экспортированный HTML или JSON файл</p>

      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`mt-6 flex w-full cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-14 transition ${
          dragging
            ? 'border-[#6c8cd5] bg-[#6c8cd5]/10'
            : 'border-white/15 bg-[#18181b]/70 hover:border-white/25 hover:bg-[#1c1c20]'
        }`}
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#27272c] text-zinc-300">
          {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Upload className="h-5 w-5" />}
        </div>
        <p className="mt-4 text-xs font-semibold text-zinc-100">
          Нажмите или перетащите сюда HTML / JSON файл
        </p>
        <p className="mt-1 text-[11px] text-zinc-500">
          Поддерживаются форматы .html, .htm и .json (до 100 MB)
        </p>
        <input
          type="file"
          accept=".json,.html,.htm"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.currentTarget.value = '';
            if (f) void processFile(f);
          }}
        />
      </label>

      {status && (
        <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300">
          <CheckCircle2 className="h-4 w-4" /> {status}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200">
          {error}
        </div>
      )}
    </div>
  );
}
