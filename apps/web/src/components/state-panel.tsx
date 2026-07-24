import { Button, Panel } from '@smart-seo/ui';
import { AlertTriangle, Inbox, LockKeyhole } from 'lucide-react';

interface StatePanelProps {
  actionLabel?: string | undefined;
  description: string;
  kind?: 'empty' | 'error' | 'permission' | undefined;
  onAction?: (() => void) | undefined;
  title: string;
}

export function StatePanel({
  actionLabel,
  description,
  kind = 'empty',
  onAction,
  title,
}: StatePanelProps) {
  const Icon = kind === 'error' ? AlertTriangle : kind === 'permission' ? LockKeyhole : Inbox;
  return (
    <Panel className="grid min-h-64 place-items-center p-8 text-center">
      <div className="max-w-md">
        <Icon aria-hidden="true" className="mx-auto size-9 text-stone-400" />
        <h2 className="mt-4 text-lg font-semibold text-stone-100">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-stone-400">{description}</p>
        {actionLabel && onAction ? (
          <Button className="mt-5" onClick={onAction} variant="secondary">
            {actionLabel}
          </Button>
        ) : null}
      </div>
    </Panel>
  );
}

export function LoadingPanel({ label = 'Загружаем данные' }: { label?: string }) {
  return (
    <Panel aria-busy="true" aria-live="polite" className="space-y-4 p-6">
      <span className="sr-only">{label}</span>
      <div className="h-6 w-48 animate-pulse rounded bg-white/10" />
      <div className="h-20 animate-pulse rounded-xl bg-white/5" />
      <div className="h-20 animate-pulse rounded-xl bg-white/5" />
    </Panel>
  );
}
