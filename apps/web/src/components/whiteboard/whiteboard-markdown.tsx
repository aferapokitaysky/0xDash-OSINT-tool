'use client';

import React from 'react';
import { safeHttpUrl } from '@/lib/utils';
import type { IntelTone } from './osint-result-summary';

export function intelChipClasses(tone: IntelTone): string {
  switch (tone) {
    case 'rose':
      return 'border-rose-500/25 bg-rose-500/10 text-rose-300';
    case 'emerald':
      return 'border-white/[0.08] bg-white/[0.045] text-emerald-300';
    case 'amber':
      return 'border-white/[0.08] bg-white/[0.045] text-amber-200';
    default:
      return 'border-white/[0.07] bg-white/[0.04] text-zinc-300';
  }
}

export function renderInlineMarkdown(text: string): React.ReactNode[] {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)<>]+)/g);
  return tokens.map((tok, i) => {
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return <strong key={i} className="font-semibold text-white">{tok.slice(2, -2)}</strong>;
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code key={i} className="break-all rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[11px] text-[#b4c8f5]">
          {tok.slice(1, -1)}
        </code>
      );
    }
    if (/^https?:\/\//i.test(tok)) {
      const safe = safeHttpUrl(tok);
      if (safe) {
        return (
          <a
            key={i}
            href={safe}
            target="_blank"
            rel="noopener noreferrer"
            onPointerDown={(e) => e.stopPropagation()}
            className="break-all rounded-sm text-[#8cb0f8] underline decoration-[#8cb0f8]/40 underline-offset-2 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6c8cd5]"
          >
            {tok}
          </a>
        );
      }
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>;
  });
}

export function renderAiReportMarkdown(
  body: string,
  onToggleCheckbox?: (lineIndex: number) => void,
): React.ReactNode {
  const lines = body.split(/\r?\n/);
  return (
    <div className="select-text space-y-1.5 break-words text-[12px] leading-relaxed text-[hsl(var(--foreground))]">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1.5" />;
        if (/^-{3,}$/.test(line)) {
          return <hr key={idx} className="my-2.5 border-white/[0.1]" />;
        }
        const taskMatch = line.match(/^[-•*]\s+\[([ xX])\]\s+(.*)$/);
        if (taskMatch) {
          const checked = taskMatch[1].toLowerCase() === 'x';
          return (
            <label
              key={idx}
              onPointerDown={(e) => e.stopPropagation()}
              className="flex cursor-pointer items-start gap-2 rounded-md px-1 py-0.5 transition hover:bg-white/[0.04]"
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => onToggleCheckbox?.(idx)}
                className="mt-1 h-3.5 w-3.5 shrink-0 accent-emerald-400"
              />
              <span className={`min-w-0 flex-1 ${checked ? 'text-zinc-500 line-through' : 'text-zinc-200'}`}>
                {renderInlineMarkdown(taskMatch[2])}
              </span>
            </label>
          );
        }
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="pt-3 text-[12px] font-semibold text-[hsl(var(--foreground))]">
              {renderInlineMarkdown(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={idx} className="border-b border-[var(--wb-border)] pb-1.5 pt-3 text-[13px] font-semibold text-[hsl(var(--foreground))]">
              {renderInlineMarkdown(line.slice(3))}
            </h3>
          );
        }
        if (line.startsWith('# ')) {
          return (
            <h2 key={idx} className="pt-1 text-[14px] font-semibold text-[hsl(var(--foreground))]">
              {renderInlineMarkdown(line.slice(2))}
            </h2>
          );
        }
        if (/^[-•*]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#6c8cd5]" />
              <span className="min-w-0 flex-1">{renderInlineMarkdown(line.replace(/^[-•*]\s+/, ''))}</span>
            </div>
          );
        }
        if (/^\d+[.)]\s+/.test(line)) {
          const m = line.match(/^(\d+[.)])\s+(.*)$/);
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="shrink-0 font-mono text-[11px] font-semibold text-[#98aee2]">{m?.[1]}</span>
              <span className="min-w-0 flex-1">{renderInlineMarkdown(m?.[2] ?? line)}</span>
            </div>
          );
        }
        return <p key={idx} className="text-[hsl(var(--foreground))]">{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}
