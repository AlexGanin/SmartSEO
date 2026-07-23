import { StatusBadge } from '@smart-seo/ui';

const platformLayers = [
  {
    index: '01',
    title: 'Интерфейс',
    description: 'Быстрый русский интерфейс для ясной картины по каждому сайту.',
  },
  {
    index: '02',
    title: 'Обработка',
    description: 'API и фоновые процессы разделены, чтобы долгие проверки не задерживали работу.',
  },
  {
    index: '03',
    title: 'Данные',
    description: 'История наблюдений сохраняется и остаётся основой для честного сравнения.',
  },
] as const;

export default function HomePage() {
  return (
    <div className="relative isolate min-h-screen overflow-hidden bg-[#07110f] text-stone-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(circle_at_16%_12%,rgba(74,222,128,0.13),transparent_28%),radial-gradient(circle_at_86%_82%,rgba(45,212,191,0.09),transparent_30%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-[0.045] [background-image:linear-gradient(rgba(255,255,255,.9)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.9)_1px,transparent_1px)] [background-size:72px_72px]"
      />

      <header className="mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-7 sm:px-10 lg:px-12">
        <div className="flex items-center gap-3" aria-label="Smart SEO">
          <span
            aria-hidden="true"
            className="grid size-9 place-items-center rounded-xl border border-emerald-300/20 bg-emerald-300/10 font-mono text-sm font-semibold text-emerald-200"
          >
            S
          </span>
          <span className="text-sm font-semibold tracking-[0.18em] text-stone-100 uppercase">
            Smart SEO
          </span>
        </div>
        <span className="font-mono text-xs text-stone-400">stage / 00</span>
      </header>

      <main className="mx-auto grid w-full max-w-7xl gap-16 px-6 pt-16 pb-20 sm:px-10 sm:pt-24 lg:grid-cols-[minmax(0,1.15fr)_minmax(320px,.72fr)] lg:items-end lg:gap-24 lg:px-12 lg:pt-28">
        <section aria-labelledby="hero-heading">
          <StatusBadge tone="progress">Этап 0 · Основа монорепозитория</StatusBadge>

          <h1
            id="hero-heading"
            className="mt-8 max-w-4xl text-5xl leading-[0.98] font-semibold tracking-[-0.055em] text-balance sm:text-6xl lg:text-[5.4rem]"
          >
            Контроль технического SEO — <span className="text-emerald-300">без слепых зон.</span>
          </h1>

          <p className="mt-8 max-w-2xl text-lg leading-8 text-stone-300 sm:text-xl">
            Единый контур для аудита сайта, данных об индексации и динамики позиций — с прозрачной
            историей каждого изменения.
          </p>

          <div className="mt-12 flex items-center gap-4 border-l border-emerald-300/40 pl-5">
            <span className="font-mono text-xs tracking-[0.18em] text-emerald-300 uppercase">
              Сейчас
            </span>
            <p className="text-sm leading-6 text-stone-400">
              Закладываем надёжную техническую основу платформы.
            </p>
          </div>
        </section>

        <section
          aria-labelledby="platform-heading"
          className="rounded-[2rem] border border-white/10 bg-white/[0.035] p-6 shadow-2xl shadow-black/20 backdrop-blur-sm sm:p-8"
        >
          <div className="flex items-end justify-between gap-6 border-b border-white/10 pb-6">
            <div>
              <p className="font-mono text-xs tracking-[0.16em] text-stone-500 uppercase">
                Smart SEO
              </p>
              <h2
                id="platform-heading"
                className="mt-2 text-xl font-medium tracking-tight text-stone-100"
              >
                Контур платформы
              </h2>
            </div>
            <span aria-label="Три слоя платформы" className="font-mono text-3xl text-stone-600">
              03
            </span>
          </div>

          <ol className="divide-y divide-white/10">
            {platformLayers.map((layer) => (
              <li key={layer.index} className="grid grid-cols-[2rem_1fr] gap-4 py-6">
                <span aria-hidden="true" className="pt-1 font-mono text-xs text-emerald-300/70">
                  {layer.index}
                </span>
                <div>
                  <h3 className="font-medium text-stone-100">{layer.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-stone-400">{layer.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-7xl flex-col gap-2 border-t border-white/10 px-6 py-7 text-xs text-stone-500 sm:flex-row sm:items-center sm:justify-between sm:px-10 lg:px-12">
        <p>Smart SEO · системный мониторинг сайтов</p>
        <p>Инфраструктурный каркас</p>
      </footer>
    </div>
  );
}
