'use client';

import { useEffect, useRef, useState } from 'react';

interface TooltipState {
  text: string;
  x: number;
  y: number;
  placement: 'top' | 'bottom' | 'left';
}

const HOVER_DELAY_MS = 500;

/**
 * Global 0.5s dark glassmorphism tooltip layer.
 * Automatically intercepts native `title` attributes across the app so every button,
 * icon, and toolbar control displays a crisp tooltip after 500ms instead of waiting
 * for the slow OS/browser native tooltip (~1.2–1.5s).
 */
export function FastTooltipLayer() {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeElRef = useRef<HTMLElement | null>(null);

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
    }

    function computePosition(el: HTMLElement, text: string): TooltipState {
      const rect = el.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      // Buttons near the right edge (e.g. right mini-toolbar) -> show tooltip to the left
      if (rect.right > vw - 110 && rect.width <= 64) {
        const cy = Math.max(20, Math.min(vh - 20, rect.top + rect.height / 2));
        return { text, x: rect.left - 10, y: cy, placement: 'left' };
      }

      const cx = Math.max(96, Math.min(vw - 96, rect.left + rect.width / 2));

      // Buttons near the top edge (e.g. top header) -> show tooltip below
      if (rect.top < 56) {
        return { text, x: cx, y: rect.bottom + 8, placement: 'bottom' };
      }

      // Default: show tooltip above
      return { text, x: cx, y: rect.top - 8, placement: 'top' };
    }

    function findTooltipTarget(node: EventTarget | null): HTMLElement | null {
      if (!(node instanceof Element)) return null;
      const el = node.closest('[title], [data-ox-tooltip]') as HTMLElement | null;
      return el;
    }

    function onMouseOver(e: MouseEvent) {
      const el = findTooltipTarget(e.target);
      if (!el) {
        if (activeElRef.current) hide();
        return;
      }

      // Always promote fresh `title` into `data-ox-tooltip` and suppress native browser tooltip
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
        setTip(computePosition(el, text));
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

  if (!tip) return null;

  const transform =
    tip.placement === 'left'
      ? 'translate(-100%, -50%)'
      : tip.placement === 'bottom'
        ? 'translate(-50%, 0)'
        : 'translate(-50%, -100%)';

  return (
    <div
      role="tooltip"
      style={{ left: tip.x, top: tip.y, transform }}
      className="pointer-events-none fixed z-[9999] max-w-[260px] animate-fade-in rounded-lg border border-white/[0.12] bg-[#16161c]/95 px-2.5 py-1 text-[11px] font-medium leading-4 text-zinc-100 shadow-[0_10px_30px_rgba(0,0,0,0.75)] backdrop-blur-md"
    >
      {tip.text}
    </div>
  );
}
