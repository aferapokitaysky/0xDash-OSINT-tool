'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { RotateCcw, TriangleAlert } from 'lucide-react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error('Route error', error);
  }, [error]);

  return (
    <main className="grid min-h-screen place-items-center bg-[#141416] p-6 text-[#ececef]">
      <section className="w-full max-w-lg rounded-2xl border border-rose-500/25 bg-[#18181b] p-8 shadow-2xl">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300">
          <TriangleAlert className="h-5 w-5" />
        </div>
        <p className="mt-5 font-mono text-[10.5px] font-semibold uppercase tracking-widest text-rose-300">
          Сбой интерфейса
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-white">
          Не удалось отобразить страницу
        </h1>
        <p className="mt-3 text-xs leading-6 text-zinc-400">
          Данные расследований не затронуты. Попробуйте перезагрузить экран или вернуться на главную.
        </p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="inline-flex items-center gap-2 rounded-lg bg-[#6c8cd5] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#7d9be0]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Повторить
          </button>
          <Link
            href="/"
            className="rounded-lg border border-white/[0.1] bg-[#202024] px-4 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-[#27272c] hover:text-white"
          >
            На главную
          </Link>
        </div>
        {error.digest && (
          <p className="mt-5 font-mono text-[10px] text-zinc-500">Код ошибки: {error.digest}</p>
        )}
      </section>
    </main>
  );
}
