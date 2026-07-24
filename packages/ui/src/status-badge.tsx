import type { HTMLAttributes } from 'react';

import { cn } from './utils';

const toneClasses = {
  neutral: 'border-white/10 bg-white/5 text-stone-300',
  progress: 'border-emerald-300/20 bg-emerald-300/10 text-emerald-200',
  warning: 'border-amber-300/25 bg-amber-300/10 text-amber-200',
  danger: 'border-rose-300/25 bg-rose-300/10 text-rose-200',
} as const;

export interface StatusBadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: keyof typeof toneClasses;
}

export function StatusBadge({ children, className, tone = 'neutral', ...props }: StatusBadgeProps) {
  return (
    <span
      role="status"
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 font-mono text-xs tracking-[0.08em] uppercase',
        toneClasses[tone],
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="size-1.5 rounded-full bg-current shadow-[0_0_12px_currentColor]"
      />
      {children}
    </span>
  );
}
