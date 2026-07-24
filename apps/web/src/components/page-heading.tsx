import type { ReactNode } from 'react';

export function PageHeading({
  actions,
  description,
  eyebrow,
  title,
}: {
  actions?: ReactNode | undefined;
  description?: string | undefined;
  eyebrow?: string | undefined;
  title: string;
}) {
  return (
    <header className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow ? (
          <p className="font-mono text-xs tracking-[0.12em] text-emerald-300 uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-stone-100">{title}</h1>
        {description ? (
          <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-400">{description}</p>
        ) : null}
      </div>
      {actions}
    </header>
  );
}
