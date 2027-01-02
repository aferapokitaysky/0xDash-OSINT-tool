'use client';

import React from 'react';
import { SiteFavicon } from './site-favicon';
import {
  TECH_GROUP_META,
  groupTechStack,
  techHostname,
  type TechGroupKey,
  type TechStackItem,
} from './tech-stack-data';

function monogramFor(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9А-Яа-яЁё]/g, '');
  if (!cleaned) return 'T';
  return cleaned.slice(0, 2).toUpperCase();
}

export function TechPill({
  item,
  compact = false,
}: {
  item: TechStackItem;
  compact?: boolean;
}) {
  const host = techHostname(item.website);
  const meta = TECH_GROUP_META[item.group as TechGroupKey] ?? TECH_GROUP_META.library;
  const iconSize = compact ? 13 : 15;
  const fallback = (
    <span
      aria-hidden="true"
      style={{
        width: iconSize,
        height: iconSize,
        backgroundColor: meta.accentBg,
        color: meta.dotColor,
      }}
      className="inline-flex shrink-0 items-center justify-center rounded-[4px] font-mono text-[8px] font-bold leading-none"
    >
      {monogramFor(item.name)}
    </span>
  );

  const tooltip = [
    item.name,
    item.version ? `v${item.version}` : null,
    meta.label,
    item.confidence ? `${item.confidence}%` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <span
      title={tooltip}
      className={`inline-flex max-w-full items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#141416] text-zinc-100 transition hover:border-white/[0.16] hover:bg-[#1a1a1f] ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-1 text-[11px]'
      }`}
    >
      {host ? (
        <SiteFavicon
          hostname={host}
          size={iconSize}
          fallback={fallback}
          className="rounded-[3px] bg-white/[0.07] p-[1px] ring-white/[0.08]"
        />
      ) : (
        fallback
      )}
      <span className="truncate font-medium leading-none">{item.name}</span>
      {item.version && (
        <span className="shrink-0 rounded bg-white/[0.06] px-1 py-[1px] font-mono text-[9px] leading-none text-zinc-400">
          {item.version}
        </span>
      )}
    </span>
  );
}

/**
 * Grouped Wappalyzer-style tech stack showcase with official logos, versions, and Russian categories.
 * Used in Whiteboard `INFO · СТЕК` cards and the Entity Inspector Overview drawer.
 */
export function TechStackGrid({
  items,
  compact = false,
  maxItems,
}: {
  items: TechStackItem[];
  compact?: boolean;
  maxItems?: number;
}) {
  if (!items || items.length === 0) return null;

  const visibleItems = maxItems && items.length > maxItems ? items.slice(0, maxItems) : items;
  const hiddenCount = maxItems && items.length > maxItems ? items.length - maxItems : 0;
  const sections = groupTechStack(visibleItems);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {sections.map((section) => (
        <div key={section.group}>
          <div className="mb-1 flex items-center gap-1.5">
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: section.dotColor }}
            />
            <span className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500">
              {compact ? section.label : TECH_GROUP_META[section.group].label}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {section.items.map((tech) => (
              <TechPill key={`${section.group}-${tech.name}`} item={tech} compact={compact} />
            ))}
          </div>
        </div>
      ))}
      {hiddenCount > 0 && (
        <div className="font-mono text-[9.5px] text-zinc-500">+{hiddenCount} ещё в инспекторе</div>
      )}
    </div>
  );
}

/**
 * Compact flat row of top technology pills with real logos — ideal for UnifiedReportCard Summary.
 */
export function TechStackPills({
  items,
  max = 6,
}: {
  items: TechStackItem[];
  max?: number;
}) {
  if (!items || items.length === 0) return null;
  const slice = items.slice(0, max);
  const overflow = items.length - slice.length;
  return (
    <div className="flex flex-wrap items-center gap-1">
      {slice.map((tech) => (
        <TechPill key={tech.name} item={tech} compact />
      ))}
      {overflow > 0 && (
        <span className="inline-flex items-center rounded-md border border-white/[0.08] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[9.5px] text-zinc-400">
          +{overflow}
        </span>
      )}
    </div>
  );
}
