'use client';

import { StatePanel } from '@/components/state-panel';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <StatePanel
      actionLabel="Повторить"
      description="Не удалось отобразить страницу. Данные не были изменены."
      kind="error"
      onAction={reset}
      title="Что-то пошло не так"
    />
  );
}
