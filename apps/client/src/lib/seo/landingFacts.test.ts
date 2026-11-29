import { afterEach, describe, expect, it, vi } from 'vitest';
import { districtLinks, fetchLandingFacets, formatUsd, roomPrices, typeBreakdown, type LandingFacets } from './landingFacts';

const facets: LandingFacets = {
  total: 1038,
  byType: [
    { value: 'LAND', count: 9 },
    { value: 'APARTMENT', count: 1021 },
    { value: 'HOUSE', count: 0 },
  ],
  byDistrict: [
    { id: 'd-chil', count: 112 },
    { id: 'd-yash', count: 221 },
    { id: 'd-bek', count: 2 },
    { id: 'd-unknown', count: 50 },
  ],
  price: { median: 60000, medianPerM2: 1000, count: 1030 },
  byRooms: [
    { rooms: 1, count: 4, median: null },
    { rooms: 2, count: 300, median: 62000 },
    { rooms: 5, count: 12, median: 180000 },
  ],
};

const LABELS: Record<string, string> = { APARTMENT: 'Квартира', LAND: 'Участок', HOUSE: 'Дом' };

describe('typeBreakdown', () => {
  it('lists non-empty types by count, with locale digits', () => {
    expect(typeBreakdown(facets, (t) => LABELS[t], 'ru')).toBe('Квартира — 1 021 · Участок — 9');
  });

  it('is null when there is nothing to say', () => {
    expect(typeBreakdown({ ...facets, byType: [] }, (t) => LABELS[t], 'ru')).toBeNull();
  });
});

describe('districtLinks', () => {
  const names = new Map([
    ['d-chil', 'Чиланзар'],
    ['d-yash', 'Яшнабад'],
    ['d-bek', 'Бектемир'],
  ]);

  it('links only non-thin districts with a known name, biggest first', () => {
    expect(districtLinks(facets, names, 'SALE')).toEqual([
      { id: 'd-yash', name: 'Яшнабад', count: 221, path: '/search?tx=SALE&district_id=d-yash' },
      { id: 'd-chil', name: 'Чиланзар', count: 112, path: '/search?tx=SALE&district_id=d-chil' },
    ]);
  });

  it('respects the limit', () => {
    expect(districtLinks(facets, names, 'RENT', 1).map((d) => d.id)).toEqual(['d-yash']);
  });
});

describe('prices', () => {
  it('roomPrices keeps only rooms with a reliable median', () => {
    expect(roomPrices(facets)).toEqual([
      { rooms: 2, median: 62000 },
      { rooms: 5, median: 180000 },
    ]);
  });

  it('formatUsd writes whole dollars in the locale format', () => {
    expect(formatUsd(60000, 'en')).toBe('$60,000');
    expect(formatUsd(60000, 'ru')).toBe('60\u00a0000\u00a0$');
  });
});

describe('fetchLandingFacets', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('asks for the district when there is one, else the region', async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ total: 3, by_property_type: [], by_district: [] }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    await fetchLandingFacets('SALE', { regionId: 'r1', districtId: 'd1' });
    await fetchLandingFacets('RENT', { regionId: 'r1' });

    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls[0]).toContain('/search/facets?transaction_type=SALE&district_id=d1');
    expect(urls[1]).toContain('/search/facets?transaction_type=RENT&region_id=r1');
  });

  it('maps price and rooms; an old API without them gives no price', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({
        total: 10, by_property_type: [], by_district: [],
        price: { currency: 'USD', count: 10, median: 55000, median_per_m2: 900 },
        by_rooms: [{ rooms: 2, plus: false, count: 6, median_price: 50000 }],
      }),
    })));
    const f = await fetchLandingFacets('SALE', { districtId: 'd1' });
    expect(f?.price).toEqual({ median: 55000, medianPerM2: 900, count: 10 });
    expect(f?.byRooms).toEqual([{ rooms: 2, count: 6, median: 50000 }]);

    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ total: 1, by_property_type: [], by_district: [] }) })));
    const old = await fetchLandingFacets('SALE', { districtId: 'd1' });
    expect(old?.price).toBeNull();
    expect(old?.byRooms).toEqual([]);
  });

  it('returns null on an API error instead of failing the page', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })));
    expect(await fetchLandingFacets('SALE', { regionId: 'r1' })).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
    expect(await fetchLandingFacets('SALE', { regionId: 'r1' })).toBeNull();
  });
});
