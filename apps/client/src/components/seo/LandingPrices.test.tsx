import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { createTranslator } from 'next-intl';
import ru from '../../../messages/ru.json';
import type { LandingFacets } from '@/lib/seo/landingFacts';

vi.mock('next-intl/server', () => ({
  getTranslations: async ({ namespace }: { namespace: string }) =>
    createTranslator({ locale: 'ru', messages: ru, namespace: namespace as never }),
}));

import { LandingPrices } from './LandingPrices';

const facets: LandingFacets = {
  total: 112,
  byType: [],
  byDistrict: [],
  price: { median: 68000, medianPerM2: 1050, count: 111 },
  byRooms: [
    { rooms: 1, count: 3, median: null },
    { rooms: 2, count: 40, median: 62000 },
    { rooms: 5, count: 6, median: 180000 },
  ],
};

describe('LandingPrices', () => {
  it('sale: typical price, per m², rooms with a reliable median, and where the numbers come from', async () => {
    render(await LandingPrices({ locale: 'ru', tx: 'SALE', place: 'Чиланзар, Ташкент', facets }));
    expect(screen.getByRole('heading', { name: 'Цены по объявлениям · Чиланзар, Ташкент' })).toBeInTheDocument();
    const text = document.body.textContent ?? '';
    expect(text).toContain('Типичная цена (медиана)');
    expect(text).toContain('68 000 $');
    expect(text).toContain('Цена за м² (квартиры)');
    expect(text).toContain('2-комн.');
    expect(text).toContain('5+ комн.');
    expect(text).not.toContain('1-комн.'); // 3 объявления — медиане не доверяем
    expect(text).toMatch(/Медиана цен 111 активных объявлений Avino на \d+ \S+ \d{4}/);
  });

  it('rent: per month, no price per m²', async () => {
    render(await LandingPrices({ locale: 'ru', tx: 'RENT', place: 'Юнусабад, Ташкент', facets }));
    const text = document.body.textContent ?? '';
    expect(text).toContain('Типичная аренда (медиана)');
    expect(text).toContain('68 000 $ в месяц');
    expect(text).not.toContain('за м²');
  });

  it('renders nothing without a price (old API or small sample)', async () => {
    expect(await LandingPrices({ locale: 'ru', tx: 'SALE', place: 'X', facets: { ...facets, price: null } })).toBeNull();
  });
});
