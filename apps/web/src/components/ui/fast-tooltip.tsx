'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface TooltipState {
  text: string;
  anchorRect: { left: number; right: number; top: number; bottom: number; width: number; height: number };
  placement: 'top' | 'bottom' | 'left';
}

const HOVER_DELAY_MS = 500;
const SHORTCUT_RE = /^(.+?)\s*\(([A-Za-z0-9+\-/\s]{1,12})\)$/;

function splitLabelAndShortcut(raw: string): { label: string; shortcut: string | null } {
  const match = SHORTCUT_RE.exec(raw.trim());
  if (!match) return { label: raw.trim(), shortcut: null };
  const label = match[1].trim();
  const shortcut = match[2].trim();
  // Only treat short hotkey tokens as <kbd> badges (e.g. F, V, Ctrl+K, Ctrl+Z, Space, +, 0)
  if (/^(Ctrl|Cmd|Alt|Shift|Space|Enter|Esc|[A-Z0-9+\-/]{1,4})([+\-\s][A-Za-z0-9+\-/]{1,6})*$/i.test(shortcut)) {
    return { label, shortcut };
  }
  return { label: raw.trim(), shortcut: null };
}

/**
 * Global 0.5s 0xDash obsidian glassmorphism tooltip layer.
 * Keeps labels cleanly on a single line (no awkward word wraps), renders trailing
 * keyboard shortcuts as crisp <kbd> pills, and auto-clamps to viewport bounds so
 * nothing ever clips off-screen.
 */
export function FastTooltipLayer() {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; ready: boolean }>({
    left: 0,
    top: 0,
    ready: false,
  });
  const timerRef = useRef<number | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function clearTimer() {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    }

    function hide() {
      clearTimer();
      activeElRef.current = null;
      setTip(null);
      setCoords((c) => (c.ready ? { ...c, ready: false } : c));
    }

    function buildState(el: HTMLElement, text: string): TooltipState {
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const placement: TooltipState['placement'] =
        rect.right > vw - 110 && rect.width <= 68
          ? 'left'
          : rect.top < 56
            ? 'bottom'
            : 'top';
      return {
        text,
        placement,
        anchorRect: {
          left: rect.left,
          right: rect.right,
          top: rect.top,
          bottom: rect.bottom,
          width: rect.width,
          height: rect.height,
        },
      };
    }

    function findTooltipTarget(node: EventTarget | null): HTMLElement | null {
      if (!(node instanceof Element)) return null;
      return node.closest('[title], [data-ox-tooltip]') as HTMLElement | null;
    }

    function onMouseOver(e: MouseEvent) {
      const el = findTooltipTarget(e.target);
      if (!el) {
        if (activeElRef.current) hide();
        return;
      }

      const nativeTitle = el.getAttribute('title');
      if (nativeTitle !== null) {
        if (nativeTitle.trim()) {
          el.setAttribute('data-ox-tooltip', nativeTitle.trim());
        } else {
          el.removeAttribute('data-ox-tooltip');
        }
        el.removeAttribute('title');
      }

      const text = el.getAttribute('data-ox-tooltip')?.trim();
      if (!text) {
        if (activeElRef.current) hide();
        return;
      }

      if (activeElRef.current === el) return;

      clearTimer();
      activeElRef.current = el;
      setTip(null);

      timerRef.current = window.setTimeout(() => {
        if (activeElRef.current !== el || !document.contains(el)) return;
        setTip(buildState(el, text));
      }, HOVER_DELAY_MS);
    }

    function onMouseOut(e: MouseEvent) {
      const active = activeElRef.current;
      if (!active) return;
      const related = e.relatedTarget as Node | null;
      if (related && active.contains(related)) return;
      hide();
    }

    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('mouseout', onMouseOut, true);
    window.addEventListener('pointerdown', hide, true);
    window.addEventListener('wheel', hide, { passive: true, capture: true });
    window.addEventListener('keydown', hide, true);
    window.addEventListener('blur', hide);

    return () => {
      clearTimer();
      document.removeEventListener('mouseover', onMouseOver, true);
      document.removeEventListener('mouseout', onMouseOut, true);
      window.removeEventListener('pointerdown', hide, true);
      window.removeEventListener('wheel', hide, true);
      window.removeEventListener('keydown', hide, true);
      window.removeEventListener('blur', hide);
    };
  }, []);

  // Measure actual tooltip dimensions and clamp strictly inside viewport bounds
  useLayoutEffect(() => {
    if (!tip || !tooltipRef.current) return;
    const el = tooltipRef.current;
    const tw = el.offsetWidth;
    const th = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 12;
    const gap = 10;
    const { anchorRect, placement } = tip;

    let left = 0;
    let top = 0;

    if (placement === 'left') {
      left = anchorRect.left - tw - gap;
      top = anchorRect.top + anchorRect.height / 2 - th / 2;
    } else if (placement === 'bottom') {
      left = anchorRect.left + anchorRect.width / 2 - tw / 2;
      top = anchorRect.bottom + gap;
    } else {
      left = anchorRect.left + anchorRect.width / 2 - tw / 2;
      top = anchorRect.top - th - gap;
    }

    left = Math.max(pad, Math.min(vw - tw - pad, left));
    top = Math.max(pad, Math.min(vh - th - pad, top));

    setCoords({ left: Math.round(left), top: Math.round(top), ready: true });
  }, [tip]);

  if (!tip) return null;

  const { label, shortcut } = splitLabelAndShortcut(tip.text);

  return (
    <div
      ref={tooltipRef}
      role="tooltip"
      style={{
        left: coords.left,
        top: coords.top,
        opacity: coords.ready ? 1 : 0,
        transform: coords.ready ? 'scale(1)' : 'scale(0.96)',
      }}
      className="pointer-events-none fixed z-[9999] inline-flex max-w-[min(420px,calc(100vw-24px))] items-center gap-2 rounded-xl border border-white/[0.11] bg-[#14141a]/95 px-3 py-1.5 text-[11.5px] font-medium tracking-[-0.01em] text-zinc-100 shadow-[0_14px_38px_-8px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl transition-[opacity,transform] duration-150 ease-out"
    >
      <span className="whitespace-nowrap truncate">{label}</span>
      {shortcut && (
        <kbd className="shrink-0 rounded-md border border-white/[0.12] bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] leading-none text-[#98aee2]">
          {shortcut}
        </kbd>
      )}
    </div>
  );
}
