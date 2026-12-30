import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="grid min-h-screen place-items-center bg-[#141416] p-6 text-[#ececef]">
      <section className="w-full max-w-lg rounded-2xl border border-white/[0.08] bg-[#18181b] p-8 shadow-2xl">
        <p className="font-mono text-[10.5px] font-semibold uppercase tracking-widest text-[#98aee2]">
          404 · Страница не найдена
        </p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
          Здесь ничего нет
        </h1>
        <p className="mt-3 text-xs leading-6 text-zinc-400">
          Такого маршрута не существует, либо доска была удалена или недоступна для вашей учётной записи.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex rounded-lg bg-[#6c8cd5] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#7d9be0]"
        >
          Вернуться на главную
        </Link>
      </section>
    </main>
  );
}
