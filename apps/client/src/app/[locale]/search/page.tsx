/**
 * Страница поиска /search — server component.
 *
 * Читает фильтры из URL (searchParams), вызывает мок-селектор getListings и
 * рендерит: FilterBar (sticky, client) сверху + SearchResults (список/карта).
 * Фильтры — единственный источник истины в URL, поэтому страница
 * пересобирается при каждом изменении query (FilterBar → router.replace).
 *
 * SEO (ADR-0104, правила — в lib/seo/searchHeading):
 * - Индексируемые лендинги: tx, один type, new_construction, region_id, district_id.
 *   Canonical собирается в стабильном порядке, без tx — tx=SALE.
 * - noindex, follow (без canonical): длиннохвостые фильтры, сортировка, карта,
 *   несколько type, текстовый запрос, «Все регионы».
 * - H1 и <title> уникальны для лендинга: «Аренда домов · Ташкент».
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getAgentById } from '@/lib/api/agents';
import { getDistricts, getRegions } from '@/lib/api/geo';
import {
  SEARCH_PAGE_SIZE,
  searchListingsByBounds,
  searchListingsPageAt,
  type SearchListingsPage,
} from '@/lib/api/listings';
import { deserializePolygonRing, parseBoundsParams } from '@/lib/geo';
import type {
  Amenity,
  ListingFilter,
  ParkingType,
  PropertyType,
  SortOption,
  TransactionType,
} from '@/lib/mock/types';
import { PARKING_TYPES } from '@/lib/mock/types';
import { FilterBar, type FilterValues } from '@/features/search/FilterBar';
import { SearchResults } from '@/features/search/SearchResults';
import { SearchTransitionProvider } from '@/features/search/SearchTransition';
import { SearchTracker } from '@/features/search/SearchTracker';
import { alternatesFor } from '@/lib/seo/alternates';
import { buildSearchCanonical, buildSearchHeading } from '@/lib/seo/searchHeading';
import { parsePageParam, totalPages } from '@/lib/seo/pagination';
import { PageNav } from '@/components/seo/PageNav';
import { LandingDistricts } from '@/components/seo/LandingDistricts';
import { LandingPrices } from '@/components/seo/LandingPrices';
import { districtLinks, fetchLandingFacets, formatUsd, typeBreakdown } from '@/lib/seo/landingFacts';
import { propertyTypeLabel } from '@/lib/format';
import { SiteGraph } from '@/components/seo/SiteGraph';
import { BASE } from '@/lib/seo/base';
import { breadcrumbNode, itemListNode } from '@/lib/seo/graph';

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale, namespace: 'search' });

  // Канонический лендинг (tx/type/new_construction/region_id/district_id) или noindex.
  const canonical = buildSearchCanonical(sp);

  // <title> и description — той же функцией, что и H1 (уникальны для каждого лендинга).
  // Справочники гео кэшируются (revalidate 3600), агент — дедуп запроса со страницей.
  const districtId = first(sp.district_id);
  const regionId = first(sp.region_id);
  const agentId = first(sp.agent_id);
  const [districts, regions, agent] = await Promise.all([
    districtId ? getDistricts(locale) : Promise.resolve([]),
    // Регионы нужны и району — назвать город: «Юнусабад, Ташкент».
    (regionId && regionId !== 'all') || districtId ? getRegions(locale) : Promise.resolve([]),
    agentId ? getAgentById(agentId).catch(() => null) : Promise.resolve(null),
  ]);
  const rawTypes = Array.isArray(sp.type) ? sp.type : sp.type ? [sp.type] : [];
  const tCatalog = agent ? await getTranslations({ locale, namespace: 'agentsCatalog' }) : null;
  const { heading, description } = buildSearchHeading({
    tx: first(sp.tx) === 'RENT' ? 'RENT' : 'SALE',
    types: rawTypes.filter((v): v is PropertyType => PROPERTY_TYPES.includes(v as PropertyType)),
    newConstruction: first(sp.new_construction) === 'true' || rawTypes.includes('NEW_BUILDING'),
    districtName: districts.find((d) => d.id === districtId)?.name,
    cityName: districtCityName(districtId, districts, regions, t),
    regionName: regionId === 'all' ? t('filters.allRegions') : regions.find((r) => r.id === regionId)?.name,
    query: first(sp.query),
    agentName: agent ? agent.name?.trim() || agent.agencyName || tCatalog!('privateAgent') : undefined,
    t,
  });

  // Страница 2+ — свой заголовок («… — страница 2»), иначе дубли title.
  const pageNum = parsePageParam(sp.page) ?? 1;
  const tPage = await getTranslations({ locale, namespace: 'pagination' });
  const title = pageNum > 1 ? tPage('titleSuffix', { title: heading, page: pageNum }) : heading;

  return {
    title,
    description,
    // noindex-страницы — без canonical и hreflang: не сигналим Google противоречиво.
    ...(canonical.path
      ? { alternates: alternatesFor(canonical.path, locale) }
      : { robots: { index: false, follow: true } }),
  };
}

/**
 * Город рядом с районом в H1 и <title>: «Юнусабад, Ташкент» — так и ищут
 * («ташкент чиланзар квартира купить»). Только для районов города Ташкента:
 * в других регионах имя района обычно и есть город.
 */
function districtCityName(
  districtId: string | undefined,
  districts: { id: string; regionId?: string | null }[],
  regions: { id: string; code?: string }[],
  t: (key: string) => string,
): string | undefined {
  if (!districtId) return undefined;
  const tashkentId = regions.find((r) => r.code === TASHKENT_REGION_CODE)?.id;
  const regionId = districts.find((d) => d.id === districtId)?.regionId;
  return tashkentId && regionId === tashkentId ? t('defaultLocation') : undefined;
}

/** Допустимые значения, чтобы безопасно сузить строки из URL. */
const PROPERTY_TYPES: PropertyType[] = [
  'APARTMENT',
  'HOUSE',
  'LAND',
  'COMMERCIAL',
];
const SORT_OPTIONS: SortOption[] = [
  'promotion',
  'price_asc',
  'price_desc',
  'date_desc',
  'area_asc',
  'area_desc',
];

/** Достаёт первое значение query-параметра (Next отдаёт string | string[]). */
function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Код региона «город Ташкент» в /geo/regions — дефолтная локация выдачи. */
const TASHKENT_REGION_CODE = 'toshkent-shahri';

/** searchParams в Next 15 — Promise. */
type SearchParams = Record<string, string | string[] | undefined>;

export default async function SearchPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { locale } = await params;
  const sp = await searchParams;

  // ----- Парсинг и нормализация фильтров из URL -----
  const tx: TransactionType = first(sp.tx) === 'RENT' ? 'RENT' : 'SALE';

  const rawType = first(sp.type);
  const type = PROPERTY_TYPES.includes(rawType as PropertyType)
    ? (rawType as PropertyType)
    : undefined;

  const rawSort = first(sp.sort);
  const sort: SortOption = SORT_OPTIONS.includes(rawSort as SortOption)
    ? (rawSort as SortOption)
    : 'promotion';

  // Район теперь фильтруется по UUID (`?district_id=`, GET /search) — справочник
  // отдаёт id (ADR-0068). Имя для отображения резолвится в FilterBar по списку.
  const districtId = first(sp.district_id) || undefined;
  // Регион: UUID для `?region_id=` (API принимает его напрямую) или сентинел
  // 'all' — явный выбор «Все регионы», отключающий дефолтный Ташкент (см. ниже).
  const regionIdRaw = first(sp.region_id) || undefined;
  const allRegions = regionIdRaw === 'all';
  const regionId = allRegions ? undefined : regionIdRaw;
  const query = first(sp.query) || undefined;
  // Объявления конкретного агента (`?agent_id=`, кнопка «Объявления» в /agents,
  // API.md §21): фильтр по owner_id на бэке, buildSearchParams прокидывает его
  // во все виды поиска (страница/bbox/радиус/дозагрузка).
  const agentId = first(sp.agent_id) || undefined;
  const view: 'list' | 'map' = first(sp.view) === 'map' ? 'map' : 'list';
  // Номерная страница (?page=N) — для краулеров; мусорное значение → 404.
  const pageParam = parsePageParam(sp.page);
  if (pageParam === null) notFound();

  /** Парсит строку в число; undefined если нет или NaN. */
  function toNum(s: string | undefined): number | undefined {
    if (!s) return undefined;
    const n = Number(s);
    return Number.isFinite(n) ? n : undefined;
  }

  const roomsRaw = Number(first(sp.rooms));
  const rooms = Number.isFinite(roomsRaw) && roomsRaw > 0 ? roomsRaw : undefined;

  const roomsMinParsed = toNum(first(sp.rooms_min));
  const roomsMin = roomsMinParsed !== undefined && roomsMinParsed > 0 ? roomsMinParsed : undefined;

  // Зеркалит кнопки BathroomsControl и валидацию API (@IsIn); старые URL с 3.5 молча сбрасываются.
  const BATHROOMS_MIN_VALUES = [1, 1.5, 2, 2.5, 3, 4];
  const bathroomsMinParsed = toNum(first(sp.bathrooms_min));
  const bathroomsMin =
    bathroomsMinParsed !== undefined && BATHROOMS_MIN_VALUES.includes(bathroomsMinParsed)
      ? bathroomsMinParsed
      : undefined;

  const priceMinRaw = first(sp.priceMin);
  const priceMaxRaw = first(sp.priceMax);
  const priceMin = priceMinRaw && Number.isFinite(Number(priceMinRaw)) ? Number(priceMinRaw) : undefined;
  const priceMax = priceMaxRaw && Number.isFinite(Number(priceMaxRaw)) ? Number(priceMaxRaw) : undefined;
  const currencyRaw = first(sp.currency);
  const currency: 'UZS' | 'USD' | undefined =
    currencyRaw === 'USD' || currencyRaw === 'UZS' ? currencyRaw : undefined;

  // Мультивыбор типов жилья (?type= может повторяться).
  const rawTypes = Array.isArray(sp.type) ? sp.type : sp.type ? [sp.type] : [];
  const types = rawTypes.filter((t): t is PropertyType =>
    PROPERTY_TYPES.includes(t as PropertyType),
  );

  // «Новостройка» — вычисляемая категория (?new_construction=true). Legacy-ссылки
  // ?type=NEW_BUILDING (тип удалён из PropertyType) маппим на неё же.
  const newConstruction =
    first(sp.new_construction) === 'true' || rawTypes.includes('NEW_BUILDING')
      ? true
      : undefined;

  const rawParking = Array.isArray(sp.parking_type)
    ? sp.parking_type
    : sp.parking_type ? [sp.parking_type] : [];
  const parkingTypes = rawParking.filter((p): p is ParkingType =>
    PARKING_TYPES.includes(p as ParkingType),
  );

  // Справочник удобств динамический (Task 5, GET /amenities) — отфильтровать
  // коды по статичному списку больше нельзя, передаём как есть. Неизвестный код
  // /search не отвергает (DTO принимает любые строки), но и не матчит — выдача
  // будет пустой.
  const amenities: Amenity[] = Array.isArray(sp.amenities)
    ? sp.amenities
    : sp.amenities ? [sp.amenities] : [];

  // Строковые диапазоны (в FilterValues остаются строками, в ListingFilter → числа).
  const areaMinRaw = first(sp.area_min);
  const areaMaxRaw = first(sp.area_max);
  const lotAreaMinRaw = first(sp.lot_area_min);
  const lotAreaMaxRaw = first(sp.lot_area_max);
  const floorMinRaw = first(sp.floor_min);
  const floorMaxRaw = first(sp.floor_max);
  const totalFloorsMinRaw = first(sp.total_floors_min);
  const totalFloorsMaxRaw = first(sp.total_floors_max);
  const yearMinRaw = first(sp.year_min);
  const yearMaxRaw = first(sp.year_max);

  // Булевые флаги.
  const notFirstFloor = first(sp.not_first_floor) === 'true' ? true : undefined;
  const notLastFloor = first(sp.not_last_floor) === 'true' ? true : undefined;
  const toursEnabled = first(sp.tours_enabled) === 'true' ? true : undefined;
  const isBasement = first(sp.is_basement) === 'true' ? true : undefined;
  const priceReduced = first(sp.price_reduced) === 'true' ? true : undefined;
  // Показать также закрытые (SOLD/RENTED) — опция просмотра, не критерий подписки (спека 2026-10-01).
  const includeClosed = first(sp.include_closed) === 'true' ? true : undefined;

  // Источник объявления (мультивыбор: повторяющийся ?listing_source=).
  const rawSource = Array.isArray(sp.listing_source)
    ? sp.listing_source
    : sp.listing_source ? [sp.listing_source] : [];
  const listingSourceArr = rawSource.filter(
    (s): s is 'OWNER' | 'AGENCY' => s === 'OWNER' || s === 'AGENCY',
  );
  const listingSource = listingSourceArr.length > 0 ? listingSourceArr : undefined;

  // Viewport-режим (Zillow): bbox из URL восстанавливает область карты и выдачу.
  // Явный гео-фильтр главнее bbox (bbox игнорируется — как boundary у Zillow).
  const initialBounds =
    !districtId && !regionId
      ? parseBoundsParams(
          first(sp.sw_lat),
          first(sp.sw_lng),
          first(sp.ne_lat),
          first(sp.ne_lng),
        )
      : null;

  // Saved-search: нарисованная территория восстанавливается из ?points=.
  const initialPolygon = deserializePolygonRing(first(sp.points)) ?? undefined;

  // Справочники грузим ДО поиска: дефолтная локация резолвится по code региона.
  // Агент нужен только для заголовка выдачи, поэтому любая ошибка (404 на
  // несуществующем id, 400 на кривом uuid) деградирует в общий заголовок.
  const [districts, regions, agent] = await Promise.all([
    getDistricts(locale),
    getRegions(locale),
    agentId ? getAgentById(agentId).catch(() => null) : Promise.resolve(null),
  ]);

  // Дефолтная локация по-зилловски: без явной гео-привязки (район/регион/
  // «Все регионы»/текстовый запрос/bbox/полигон) выдача ограничивается Ташкентом —
  // как и карта по умолчанию, независимо от количества результатов.
  // Явный выбор «Все регионы» приходит как ?region_id=all и дефолт отключает.
  // Фильтр по агенту тоже отключает дефолт: его объявления могут быть где угодно.
  const tashkentRegionId = regions.find((r) => r.code === TASHKENT_REGION_CODE)?.id;
  const defaultRegionId =
    !districtId && !regionId && !allRegions && !query && !initialBounds && !initialPolygon && !agentId
      ? tashkentRegionId
      : undefined;
  const effectiveRegionId = regionId ?? defaultRegionId;

  // ----- Данные из реального API -----
  // Первая страница (limit=SEARCH_PAGE_SIZE) + meta (total/next_cursor): курсор прокидываем в
  // клиентскую дозагрузку «Показать ещё» (TASK-199).
  let filter: ListingFilter = {
    tx,
    type,
    types: types.length > 0 ? types : undefined,
    districtId,
    regionId: effectiveRegionId,
    roomsExact: rooms,
    roomsMin,
    bathroomsMin,
    priceMin,
    priceMax,
    currency,
    query,
    agentId,
    sort,
    areaMin: toNum(areaMinRaw),
    areaMax: toNum(areaMaxRaw),
    lotAreaMin: toNum(lotAreaMinRaw),
    lotAreaMax: toNum(lotAreaMaxRaw),
    floorMin: toNum(floorMinRaw),
    floorMax: toNum(floorMaxRaw),
    totalFloorsMin: toNum(totalFloorsMinRaw),
    totalFloorsMax: toNum(totalFloorsMaxRaw),
    yearMin: toNum(yearMinRaw),
    yearMax: toNum(yearMaxRaw),
    newConstruction,
    notFirstFloor,
    notLastFloor,
    toursEnabled,
    listingSource,
    parkingTypes: parkingTypes.length > 0 ? parkingTypes : undefined,
    amenities: amenities.length > 0 ? amenities : undefined,
    isBasement,
    priceReduced,
    includeClosed,
  };

  // Viewport-режим (bbox) не нумеруется: номер страницы в нём игнорируем.
  const pageNum = initialBounds ? 1 : pageParam;
  let page: SearchListingsPage | null = await (initialBounds
    ? searchListingsByBounds(filter, initialBounds, locale, 100).then(
        (listings): SearchListingsPage => ({
          listings,
          total: listings.length,
          nextCursor: null,
        }),
      )
    : searchListingsPageAt(filter, locale, pageNum));

  // Кнопка «Объявления» агента ведёт на /search?agent_id= без tx, а дефолтная
  // «Продажа» у агента-арендодателя даёт пустую выдачу при бейдже «N активных».
  // Поэтому без явного ?tx= пустая продажа перепроверяется по аренде.
  let effectiveTx = tx;
  if (agentId && !first(sp.tx) && !initialBounds && (page?.total ?? 0) === 0) {
    const rentFilter: ListingFilter = { ...filter, tx: 'RENT' };
    const rentPage = await searchListingsPageAt(rentFilter, locale, pageNum);
    if (rentPage && rentPage.total > 0) {
      effectiveTx = 'RENT';
      filter = rentFilter;
      page = rentPage;
    }
  }
  // Страница за пределами выдачи (?page=99) — 404, а не пустой дубль.
  if (!page) notFound();
  const pages = initialBounds ? 1 : totalPages(page.total, SEARCH_PAGE_SIZE);

  // Значения для FilterBar (цена и диапазоны — строкой, как в инпутах).
  const filterValues: FilterValues = {
    tx: effectiveTx,
    type,
    types: types.length > 0 ? types : undefined,
    districtId,
    // Дефолтный Ташкент в UI НЕ показываем: чипы пустые, пока пользователь не
    // выбрал локацию явно; выдача при этом остаётся Ташкентом (effectiveRegionId).
    // Каскад районов работает через fallbackRegionId у FilterBar.
    regionId,
    allRegions: allRegions || undefined,
    rooms,
    roomsMin,
    bathroomsMin,
    priceMin: priceMinRaw,
    priceMax: priceMaxRaw,
    query,
    sort,
    view,
    areaMin: areaMinRaw,
    areaMax: areaMaxRaw,
    lotAreaMin: lotAreaMinRaw,
    lotAreaMax: lotAreaMaxRaw,
    floorMin: floorMinRaw,
    floorMax: floorMaxRaw,
    totalFloorsMin: totalFloorsMinRaw,
    totalFloorsMax: totalFloorsMaxRaw,
    yearMin: yearMinRaw,
    yearMax: yearMaxRaw,
    newConstruction,
    notFirstFloor,
    notLastFloor,
    toursEnabled,
    listingSource,
    parkingTypes: parkingTypes.length > 0 ? parkingTypes : undefined,
    amenities: amenities.length > 0 ? amenities : undefined,
    isBasement,
    priceReduced,
    includeClosed,
  };

  // Заголовок выдачи: «Покупка/Аренда жилья · <район|регион|запрос|Ташкент>».
  // Приоритет — самая конкретная выбранная локация (район > регион), иначе
  // текстовый запрос, иначе дефолт. Имена уже локализованы в getDistricts/getRegions.
  const t = await getTranslations({ locale, namespace: 'search' });
  const districtName = districtId
    ? districts.find((d) => d.id === districtId)?.name
    : undefined;
  const regionName = regionId
    ? regions.find((r) => r.id === regionId)?.name
    : undefined;
  // Фильтр по агенту главнее локации: «Продажа/Аренда от агента · <имя>».
  // Фолбэк имени — как в AgentRow: агентство, затем «Частный маклер».
  const tCatalog = agent ? await getTranslations({ locale, namespace: 'agentsCatalog' }) : null;
  // H1 и <title> строит одна функция (lib/seo/searchHeading): сделка + тип + локация.
  const { heading, subject, place } = buildSearchHeading({
    tx: effectiveTx,
    types,
    newConstruction,
    districtName,
    cityName: districtCityName(districtId, districts, regions, t),
    regionName: allRegions ? t('filters.allRegions') : regionName,
    query,
    agentName: agent ? agent.name?.trim() || agent.agencyName || tCatalog!('privateAgent') : undefined,
    t,
  });

  // Answer-first: 2–3 предложения над выдачей индексируемого лендинга (1-я
  // страница, не агент). Число — из API (meta.total), не захардкожено.
  const canonicalPath = buildSearchCanonical(sp).path;
  const isLanding = Boolean(canonicalPath && pageNum === 1 && !agent && subject && place);
  // Факты лендинга (AEO): разбивка по типам и районы региона — точные числа
  // из /search/facets. Сбой API → лендинг без них, а не ошибка.
  const facets =
    isLanding && (districtId || effectiveRegionId)
      ? await fetchLandingFacets(effectiveTx, { districtId, regionId: effectiveRegionId })
      : null;
  const tEnums = facets ? await getTranslations({ locale, namespace: 'enums' }) : null;
  const byType = facets
    ? typeBreakdown(facets, (type) => propertyTypeLabel(type, tEnums!), locale)
    : null;
  const intro = isLanding
    ? [
        t('landing.intro', { subject: subject!, place: place!, count: page.total }),
        byType && t('landing.byType', { list: byType }),
        facets?.price &&
          (effectiveTx === 'RENT'
            ? t('landing.priceSentenceRent', { price: formatUsd(facets.price.median, locale) })
            : t('landing.priceSentenceSale', {
                price: formatUsd(facets.price.median, locale),
                perM2: facets.price.medianPerM2 !== null ? formatUsd(facets.price.medianPerM2, locale) : 'none',
              })),
      ]
        .filter(Boolean)
        .join(' ')
    : undefined;
  // Районы региона ссылками — только на лендинге региона (не района).
  const regionDistricts =
    facets && !districtId
      ? districtLinks(facets, new Map(districts.map((d) => [d.id, d.name])), effectiveTx)
      : [];

  // JSON-LD выдачи: крошки (Главная › Купить/Аренда › локация) и ItemList —
  // только URL объявлений этой страницы.
  const tCrumb = await getTranslations({ locale, namespace: 'breadcrumb' });
  const pageUrl = `${BASE}/${locale}${canonicalPath ?? `/search?tx=${effectiveTx}`}`;
  const txUrl = `${BASE}/${locale}/search?tx=${effectiveTx}`;
  const graphNodes = [
    breadcrumbNode(pageUrl, [
      { name: tCrumb('home'), url: `${BASE}/${locale}` },
      { name: tCrumb(effectiveTx === 'RENT' ? 'rent' : 'sale'), url: txUrl },
      ...(pageUrl !== txUrl ? [{ name: heading, url: pageUrl }] : []),
    ]),
    itemListNode(
      pageUrl,
      page.listings.map((l) => `${BASE}/${locale}/listing/${l.id}`),
    ),
  ];

  // Событие `search` для GTM: город — код региона (стабилен для всех языков).
  const trackRegionId =
    effectiveRegionId ?? districts.find((d) => d.id === districtId)?.regionId;
  const trackCity = allRegions
    ? 'all'
    : (regions.find((r) => r.id === trackRegionId)?.code ?? null);

  return (
    <div className="fade-up">
      <SiteGraph
        nodes={graphNodes}
        page={{
          path: canonicalPath ?? `/search?tx=${effectiveTx}`,
          name: heading,
          type: 'CollectionPage',
          breadcrumbId: `${pageUrl}#breadcrumb`,
          mainEntityId: `${pageUrl}#itemlist`,
        }}
      />
      <SearchTracker
        dealType={effectiveTx}
        city={trackCity}
        district={districtName ?? null}
        priceMin={priceMin ?? null}
        priceMax={priceMax ?? null}
      />
      {/* Общий transition: скелетон выдачи при смене фильтров (вместо loading.tsx). */}
      <SearchTransitionProvider>
        <FilterBar
          values={filterValues}
          districts={districts}
          regions={regions}
          fallbackRegionId={tashkentRegionId}
        />
        <SearchResults
          listings={page.listings}
          total={page.total}
          initialCursor={page.nextCursor}
          view={view}
          heading={heading}
          filter={filter}
          initialBounds={initialBounds}
          initialPolygon={initialPolygon}
          regionIsDefault={defaultRegionId != null}
          intro={intro}
          pagination={
            <PageNav locale={locale} pathname="/search" searchParams={sp} page={pageNum} totalPages={pages} />
          }
          related={
            <>
              {facets && place && (
                <LandingPrices locale={locale} tx={effectiveTx} place={place} facets={facets} />
              )}
              <LandingDistricts
                locale={locale}
                title={t('landing.districtsTitle', { subject: subject ?? heading, place: place ?? '' })}
                districts={regionDistricts}
              />
            </>
          }
        />
      </SearchTransitionProvider>
    </div>
  );
}
