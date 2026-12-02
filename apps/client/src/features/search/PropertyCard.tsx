/**
 * PropertyCard — компактная карточка объекта (Zillow-минимализм).
 * Вся карточка — ссылка на /listing/[id]; поверх фото: PromoBadge/«Новое» и
 * FavButton. Тело: цена → строка спеков (комнаты·площадь·…·тип жилья) → локация.
 * Лейбл сделки, отдельный заголовок и строка «тип · агентство» убраны намеренно
 * (компактность, ADR/спек 2026-06-26).
 */
'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { MapPin } from 'lucide-react';
import { CardPhotoCarousel } from '@/components/ui/card-photo-carousel';
import { PromoBadge, DaysBadge } from '@/components/ui/promo-badge';
import { Badge } from '@/components/ui/badge';
import { FavButton } from '@/components/ui/fav-button';
import { cardLocation, specs, propertyTypeLabel } from '@/lib/format';
import type { Listing } from '@/lib/mock/types';
import { usePriceFormatter } from '@/lib/usePriceFormatter';
import { listingHeadline } from '@/lib/seo/listingTitle';

export interface PropertyCardProps {
  listing: Listing;
  className?: string;
  /** Карточка в первом экране (LCP): фото грузится сразу, а не лениво. */
  priority?: boolean;
}

export function PropertyCard({ listing, className, priority = false }: PropertyCardProps) {
  const tUnits = useTranslations('units');
  const tEnums = useTranslations('enums');
  const tListing = useTranslations('listing');
  const fmt = usePriceFormatter();
  // alt фото — заголовок из полей на языке страницы, а не title автора
  // (обычно русский адрес: на /uz он давал десятки русских alt).
  const photoAlt = listingHeadline(
    listing,
    (k, v) => tListing(k as never, v as never),
    (k, v) => tUnits(k as never, v as never),
  );
  const parts = specs(listing, tUnits);
  // Тип жилья — последним элементом строки спеков (как «House for sale» у Zillow).
  const specParts = [...parts, propertyTypeLabel(listing.type, tEnums)];
  return (
    <Link
      href={`/listing/${listing.id}`}
      className={
        'group flex h-full flex-col overflow-hidden rounded-card border border-border/60 bg-surface shadow-card transition-shadow duration-200 hover:shadow-card-hover ' +
        (className ?? '')
      }
    >
      {/* Фото — слайдер */}
      <div className="relative aspect-[16/9] shrink-0 overflow-hidden">
        <CardPhotoCarousel
          photos={listing.photos}
          alt={photoAlt}
          sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 25vw"
          priority={priority}
        />
        <div className="absolute left-3 top-3 z-10 flex gap-1.5">
          {/* Закрытое объявление (спека 2026-10-01): «Продано»/«Сдано» — первым
              в стеке бейджей, чтобы сразу было видно, что сделка состоялась. */}
          {(listing.status === 'SOLD' || listing.status === 'RENTED') && (
            <Badge variant="neutral">{tEnums(`listingStatus.${listing.status}`)}</Badge>
          )}
          <PromoBadge promo={listing.promo} />
          <DaysBadge createdAt={listing.createdAt} />
        </div>
        <div className="absolute right-2.5 top-2.5 z-10">
          <FavButton listingId={listing.id} />
        </div>
      </div>

      {/* Тело */}
      <div className="flex flex-1 flex-col px-3 py-2">
        <div className="truncate text-[19px] font-bold tracking-[-0.01em] text-ink">
          {fmt.price(listing)}
        </div>

        {/* Характеристики + тип жилья одной строкой */}
        <div className="mt-1 flex flex-wrap items-center text-[13px] text-muted-foreground">
          {specParts.map((p, i) => (
            <span key={i} className="inline-flex items-center">
              {i > 0 && (
                <span
                  className="mx-2 inline-block h-3 w-px bg-border align-middle"
                  aria-hidden
                />
              )}
              {p}
            </span>
          ))}
        </div>

        {/* Локация: район на языке страницы · адрес (FE-3). */}
        <div className="mt-1 flex items-start gap-1 text-[12.5px] text-muted-foreground">
          <MapPin size={13} strokeWidth={1.8} className="mt-[3px] shrink-0" />
          <span>{cardLocation(listing.district, listing.address)}</span>
        </div>
      </div>
    </Link>
  );
}
