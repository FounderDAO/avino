/**
 * LandingPrices — таблица цен лендинга (AEO): типичная цена, за м² и по
 * комнатам. Отвечает на частые вопросы «сколько стоит квартира в районе» в
 * серверном HTML, с датой и происхождением чисел, чтобы ответ можно было
 * процитировать.
 */
import { getTranslations } from 'next-intl/server';
import { formatUsd, roomPrices, type LandingFacets } from '@/lib/seo/landingFacts';
import type { TransactionType } from '@/lib/mock/types';

interface LandingPricesProps {
  locale: string;
  tx: TransactionType;
  place: string;
  facets: LandingFacets;
}

export async function LandingPrices({ locale, tx, place, facets }: LandingPricesProps) {
  const price = facets.price;
  if (!price) return null;
  const t = await getTranslations({ locale, namespace: 'search.landing' });
  const usd = (v: number) => formatUsd(v, locale);
  const rent = tx === 'RENT';
  const value = (v: number) => (rent ? t('perMonth', { price: usd(v) }) : usd(v));
  const rows: { label: string; value: string }[] = [
    { label: t(rent ? 'rentMedian' : 'priceMedian'), value: value(price.median) },
    ...(!rent && price.medianPerM2 !== null ? [{ label: t('pricePerM2'), value: usd(price.medianPerM2) }] : []),
    ...roomPrices(facets).map((r) => ({ label: t('roomsLabel', { rooms: r.rooms }), value: value(r.median) })),
  ];
  const date = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  const title = t('pricesTitle', { place });

  return (
    <section aria-label={title} className="px-5 pb-6">
      <h2 className="mb-3 text-[15px] font-bold text-ink">{title}</h2>
      <dl className="grid max-w-[520px] grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-sm">
        {rows.map((r) => (
          <div key={r.label} className="contents">
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className="text-right font-semibold text-ink">{r.value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 max-w-[72ch] text-xs text-muted-foreground">
        {t('pricesNote', { count: price.count, date })}
      </p>
    </section>
  );
}
