/**
 * LandingDistricts — районы региона обычными ссылками в серверном HTML.
 *
 * Лендинги районов достижимы для краулера не только через sitemap, а от
 * страницы региона; человеку — быстрый переход в район с числом объявлений.
 */
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import type { DistrictLink } from '@/lib/seo/landingFacts';

interface LandingDistrictsProps {
  locale: string;
  title: string;
  districts: DistrictLink[];
}

export async function LandingDistricts({ locale, title, districts }: LandingDistrictsProps) {
  if (districts.length === 0) return null;
  const t = await getTranslations({ locale, namespace: 'search.landing' });
  const nf = new Intl.NumberFormat(locale);
  return (
    <nav aria-label={title} className="px-5 pb-6">
      <h2 className="mb-3 text-[15px] font-bold text-ink">{title}</h2>
      <ul className="flex flex-wrap gap-2">
        {districts.map((d) => (
          <li key={d.id}>
            <Link
              href={d.path}
              locale={locale}
              aria-label={t('districtsAria', { name: d.name, count: d.count })}
              className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-semibold text-ink hover:bg-surface-2"
            >
              {d.name}
              <span className="font-normal text-muted-foreground">{nf.format(d.count)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
