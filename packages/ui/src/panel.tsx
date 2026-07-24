import type { HTMLAttributes } from 'react';

import { cn } from './utils';

export type PanelProps = HTMLAttributes<HTMLDivElement>;

export function Panel({ className, ...props }: PanelProps) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-white/10 bg-white/[0.035] shadow-xl shadow-black/10',
        className,
      )}
      {...props}
    />
  );
}
