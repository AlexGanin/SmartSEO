import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import HomePage from './page';

describe('HomePage', () => {
  it('объясняет назначение Smart SEO и честно обозначает текущий этап', () => {
    render(<HomePage />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Контроль технического SEO — без слепых зон.',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/единый контур для аудита сайта, данных об индексации и динамики позиций/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Этап 0 · Основа монорепозитория');
  });

  it('показывает три смысловых слоя платформы', () => {
    render(<HomePage />);

    expect(screen.getByRole('region', { name: 'Контур платформы' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Интерфейс' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Обработка' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Данные' })).toBeInTheDocument();
  });
});
