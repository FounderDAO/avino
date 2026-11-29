/**
 * Факты гео-лендинга для answer-first блока (AEO): разбивка по типам жилья,
 * районы региона со ссылками и медианы цен. Только числа из /search/facets
 * (backend SEO AUD-12): цены — медиана по всем объявлениям под фильтром на
 * бэкенде, а не из выдачи (там сначала закреплённые промо).
 */
import { resolveApiBase } from '@/lib/api/base';
import { CACHE_TAGS, REVALIDATE_SECONDS } from '@/lib/api/cacheTags';
import type { PropertyType, TransactionType } from '@/lib/mock/types';
import { LANDING_MIN_LISTINGS } from './sitemapData';

export interface LandingPrice {
  /** Медиана цены, USD (UZS переведены по курсу ЦБ на бэкенде). */
  median: number;
  medianPerM2: number | null;
  count: number;
}

export interface LandingFacets {
  total: number;
  byType: { value: PropertyType; count: number }[];
  byDistrict: { id: string; count: number }[];
  /** null — мало объявлений с ценой или старый API. */
  price: LandingPrice | null;
  /** Квартиры по комнатам; rooms 5 = «5+»; median null — малая выборка. */
  byRooms: { rooms: number; count: number; median: number | null }[];
}

interface ApiFacets {
  total: number;
  by_property_type: { value: PropertyType; count: number }[];
  by_district: { id: string; count: number }[];
  price?: { currency: 'USD'; count: number; median: number; median_per_m2: number | null } | null;
  by_rooms?: { rooms: number; count: number; median_price: number | null }[];
}

/**
 * Счётчики под фильтром лендинга (сделка + район или регион). null — API без
 * /search/facets или сбой: лендинг рендерится без фактов, а не падает.
 */
export async function fetchLandingFacets(
  tx: TransactionType,
  scope: { regionId?: string; districtId?: string },
): Promise<LandingFacets | null> {
  const params = new URLSearchParams({ transaction_type: tx });
  if (scope.districtId) params.set('district_id', scope.districtId);
  else if (scope.regionId) params.set('region_id', scope.regionId);
  try {
    const res = await fetch(`${resolveApiBase()}/search/facets?${params.toString()}`, {
      next: { revalidate: REVALIDATE_SECONDS, tags: [CACHE_TAGS.search] },
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const body = (await res.json()) as ApiFacets;
    return {
      total: body.total,
      byType: body.by_property_type ?? [],
      byDistrict: body.by_district ?? [],
      price:
        body.price && body.price.currency === 'USD'
          ? { median: body.price.median, medianPerM2: body.price.median_per_m2, count: body.price.count }
          : null,
      byRooms: (body.by_rooms ?? []).map((r) => ({ rooms: r.rooms, count: r.count, median: r.median_price })),
    };
  } catch {
    return null;
  }
}

/**
 * «Квартира — 1 021 · Участок — 9»: типы по убыванию, без пустых. null — нечего
 * сказать (нет объявлений).
 */
export function typeBreakdown(
  facets: LandingFacets,
  label: (type: PropertyType) => string,
  locale: string,
): string | null {
  const nf = new Intl.NumberFormat(locale);
  const parts = facets.byType
    .filter((t) => t.count > 0)
    .sort((a, b) => b.count - a.count)
    .map((t) => `${label(t.value)} — ${nf.format(t.count)}`);
  return parts.length ? parts.join(' · ') : null;
}

export interface DistrictLink {
  id: string;
  name: string;
  count: number;
  /** Канонический путь лендинга района, без локали. */
  path: string;
}

/**
 * Районы региона для блока ссылок: только непустые лендинги (≥ порога sitemap,
 * чтобы не вести на тонкие страницы), по убыванию числа объявлений. Район без
 * имени в справочнике пропускается.
 */
export function districtLinks(
  facets: LandingFacets,
  names: Map<string, string>,
  tx: TransactionType,
  limit = 16,
): DistrictLink[] {
  return facets.byDistrict
    .filter((d) => d.count >= LANDING_MIN_LISTINGS && names.has(d.id))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((d) => ({
      id: d.id,
      name: names.get(d.id)!,
      count: d.count,
      path: `/search?tx=${tx}&district_id=${d.id}`,
    }));
}

/** «60 000 $» — целые доллары в формате локали. */
export function formatUsd(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value);
}

/** Комнаты с надёжной медианой — строки таблицы цен (1-комн., 2-комн., …, 5+). */
export function roomPrices(facets: LandingFacets): { rooms: number; median: number }[] {
  return facets.byRooms
    .filter((r): r is { rooms: number; count: number; median: number } => r.median !== null)
    .map((r) => ({ rooms: r.rooms, median: r.median }));
}
