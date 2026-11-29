/**
 * Доменные типы публичного портала Avino (визуальная оболочка на моках).
 *
 * Базовые union-типы соответствуют docs/SPEC.md §7. Тип `Listing` — это
 * прагматичная «UI-модель», покрывающая поля мок-данных из
 * apps/claudeDesign/scripts/data.js плюс поля, нужные для детальной страницы.
 * Когда подключим реальный API (цикл 3) — мапперы приведут ответ к этой модели.
 */

export type Language = 'UZ' | 'RU' | 'EN';

export type Currency = 'UZS' | 'USD';

export type TransactionType = 'SALE' | 'RENT';

export type PropertyType =
  | 'APARTMENT'
  | 'HOUSE'
  | 'LAND'
  | 'COMMERCIAL';

/** Все типы недвижимости (порядок — как в выпадающих списках UI).
 * «Новостройка» — НЕ тип, а вычисляемая категория (`?new_construction=true`). */
export const PROPERTY_TYPES: PropertyType[] = [
  'APARTMENT',
  'HOUSE',
  'LAND',
  'COMMERCIAL',
];

export type ParkingType = 'YARD' | 'COVERED' | 'GARAGE' | 'UNDERGROUND';

/** Все типы парковки (порядок — как в выпадающих списках UI). */
export const PARKING_TYPES: ParkingType[] = ['YARD', 'COVERED', 'GARAGE', 'UNDERGROUND'];

/**
 * Код удобства — доменный алиас, а НЕ union: справочник динамический и живёт в
 * БД (Task 5, GET /amenities), поэтому набор значений компилятору неизвестен.
 * Валидность кода проверяет только бэкенд (422 на create/update листинга).
 */
export type Amenity = string;

export type ListingStatus =
  | 'NEW'
  | 'ACTIVE'
  | 'DRAFT'
  | 'REJECTED'
  | 'DELETED'
  | 'ARCHIVED'
  | 'SOLD'
  | 'RENTED';

/** Тип продвижения. NORMAL — без бейджа, TOP — красный, VIP — золотой. */
export type PromotionType = 'NORMAL' | 'TOP' | 'VIP';

/** Фото объявления (плейсхолдер picsum/unsplash в моках). */
export interface ListingPhoto {
  /** Оригинал загрузки (может быть 4096 px — только как запасной вариант). */
  url: string;
  /** Уменьшенная версия (для карточки/превью). */
  thumb: string;
  /** Самый крупный WebP-вариант (1280 px): галерея, лайтбокс, og:image. */
  large?: string;
  /** srcset из WebP-вариантов: «url 320w, url 640w, url 1280w». */
  srcSet?: string;
}

/** Контакт/автор объявления (в моках — упрощённо). */
export interface ListingAgent {
  name: string;
  /** true — Avino Pro (профессионал), false — частный собственник. */
  pro: boolean;
  /** Название агентства или «Частный собственник». */
  agency: string;
  /** Телефон для связи (опционально, для detail). */
  phone?: string;
  /** Тип контакта (TASK-210/ADR-0069); у краткой карточки — 'owner' по умолчанию. */
  kind: 'owner' | 'agent' | 'agency';
}

/** Окно для экскурсии (время начала и конца). */
export interface TourWindow {
  start: string; // "07:00"
  end: string; // "10:00"
}

/** Событие истории цены (detail-only, ADR-0121). */
export interface PriceHistoryEntry {
  /** Цена — строка (деньги НЕ number). */
  price: string;
  currency: Currency;
  /** ISO-дата события. */
  createdAt: string;
}

/**
 * Объявление о недвижимости (UI-модель).
 *
 * Поля без `?` присутствуют во всех мок-листингах; опциональные могут
 * отсутствовать (например `rooms`/`floor` у участка или коммерции).
 */
export interface Listing {
  id: string;
  /** Публичный человекочитаемый номер объявления (detail-only, ADR-0137). */
  reference?: number;
  /** Тип сделки. */
  tx: TransactionType;
  /** Тип недвижимости. */
  type: PropertyType;
  /** Тип продвижения (иерархия VIP > TOP > NORMAL). */
  promo: PromotionType;

  /** Цена — строка (деньги НЕ number, см. SPEC.md §7). */
  price: string;
  currency: Currency;

  /** Площадь, м² (строка для совместимости с API Decimal). */
  area?: string;
  /** Площадь участка, соток (только HOUSE+LAND). */
  lotArea?: string;
  /** Кол-во комнат (нет у участка/коммерции). */
  rooms?: number;
  /** Кол-во санузлов (нет у участка/коммерции). */
  bathrooms?: number;
  /** Тип парковки/гаража. */
  parkingType?: ParkingType;
  /** Удобства (структурированный список, ADR-0111). */
  amenities?: Amenity[];
  /** Этаж объекта. */
  floor?: number;
  /** Этажность здания. */
  totalFloors?: number;
  /** Год постройки/сдачи. */
  year?: number;
  /** Цокольный этаж (LAST_CHANGED_API.md §1); при true floor не задаётся. */
  isBasement?: boolean;
  /** Жилая площадь, м² (Decimal-строка). */
  livingArea?: string | null;
  /** Нежилая площадь, м² (Decimal-строка). */
  nonLivingArea?: string | null;
  /** Кол-во просмотров (только в ответах API). */
  viewsCount?: number;
  /** Кол-во намерений позвонить (только в ответах API). */
  callsCount?: number;
  /** Кол-во добавлений в избранное (только в ответах API). */
  likesCount?: number;

  /** История цены (detail-only, ADR-0121): от старых к новым. */
  priceHistory?: PriceHistoryEntry[];

  /** Заголовок объявления. */
  title: string;
  /** Подробное описание (для detail). */
  desc?: string;
  /** Удобства/особенности. */
  features?: string[];

  /** Район Ташкента. */
  district: string;
  /** UUID района (для ссылки «район» в хлебных крошках). */
  districtId?: string;
  /** UUID региона (API `city_id`); нужен аналитике, чтобы назвать город. */
  regionId?: string;
  /** Точный адрес/массив. */
  address: string;
  /** Координаты для карты. */
  lat?: number;
  lng?: number;

  /** Набор фото (минимум одно). */
  photos: ListingPhoto[];

  /** Автор/контакт. */
  agent: ListingAgent;

  /** UUID владельца объявления (только в detail-ответе; для пометки «моё объявление»). */
  ownerId?: string;

  /** Дата публикации (ISO-строка; рендер — locale-aware relativeTime). */
  createdAt: string;
  /** Дата изменения содержимого (ISO): lastmod и dateModified; нет у старого API. */
  updatedAt?: string;

  /** Язык оригинала (на будущее, дефолт RU в моках). */
  originalLanguage?: Language;
  /** Языки с настоящим текстом (оригинал/ручной/перевод ≠ копии); нет у старого API. */
  translationsAvailable?: Language[];
  /** Статус (в публичной выдаче — всегда ACTIVE). */
  status?: ListingStatus;
  /** Доступны ли экскурсии для этого объявления. */
  toursEnabled?: boolean;
  /** Окна доступности для экскурсий. */
  tourWindows?: TourWindow[];
}

/** Регион — справочник `GET /api/v1/geo/regions` (динамические районы). */
export interface Region {
  /** UUID региона. */
  id: string;
  /** Человекочитаемое название на языке интерфейса. */
  name: string;
  /** Машинный код региона — slug справочника (напр. «toshkent-shahri»). */
  code: string;
  /** Имена на других языках — для сопоставления с геокодером (карта → регион). */
  aliases?: string[];
}

/** Район — справочник `GET /api/v1/geo/districts` (ADR-0068). */
export interface District {
  /** UUID района (для фильтра `?district_id=` и /search). */
  id: string;
  /** Человекочитаемое название на языке интерфейса. */
  name: string;
  /** Имена на других языках для матчинга подсказок (поиск на латинице). */
  aliases?: string[];
  /** UUID родительского региона (для каскадного фильтра). */
  regionId?: string;
}

/** Фильтр выдачи поиска. */
export interface ListingFilter {
  tx?: TransactionType;
  type?: PropertyType;
  /** Имя района (мок-фильтр `getListings`; реальный поиск использует `districtId`). */
  district?: string;
  /** UUID района для реального поиска (`?district_id=`, GET /search). */
  districtId?: string;
  /** UUID региона для фильтрации (`?region_id=`, GET /search). */
  regionId?: string;
  /** UUID агента (users.id) — только его объявления (`?agent_id=`, страница /agents/:id, API.md §21). */
  agentId?: string;
  /** Точное число комнат (4 = «4+»). */
  rooms?: number;
  /** Диапазон цены (в единицах валюты объявления; грубый фильтр для моков). */
  priceMin?: number;
  priceMax?: number;
  /** Поиск по тексту (заголовок/адрес/район). */
  query?: string;
  /** Сортировка выдачи. */
  sort?: SortOption;
  /**
   * Валюта, в которой заданы priceMin/priceMax (Task 14, TASK-currency-display).
   * Передаётся бэкенду только когда задан хотя бы один ценовой рубеж.
   */
  currency?: Currency;
  /** Мультивыбор типов жилья (Zillow Home Type). Пусто → все типы. */
  types?: PropertyType[];
  /** Мультивыбор типов парковки (parking_type IN). */
  parkingTypes?: ParkingType[];
  /** Мультивыбор удобств (AND-containment, ADR-0111). */
  amenities?: Amenity[];
  /** «N+ комнат» (rooms_min). */
  roomsMin?: number;
  /** «N+ санузлов» (bathrooms_min). */
  bathroomsMin?: number;
  /** Точное число комнат (режим «Точное совпадение»). */
  roomsExact?: number;
  areaMin?: number;
  areaMax?: number;
  lotAreaMin?: number;
  lotAreaMax?: number;
  floorMin?: number;
  floorMax?: number;
  notFirstFloor?: boolean;
  notLastFloor?: boolean;
  /** «Цена снижена» (`?price_reduced=true`) — последнее изменение цены было снижением. */
  priceReduced?: boolean;
  totalFloorsMin?: number;
  totalFloorsMax?: number;
  yearMin?: number;
  yearMax?: number;
  /** «Новостройка» — год постройки за последние 3 года или в будущем (недострой). */
  newConstruction?: boolean;
  /** Источник объявления (мультивыбор: оба → без фильтра). */
  listingSource?: ('OWNER' | 'AGENCY')[];
  toursEnabled?: boolean;
  /** Только цокольные этажи (`?is_basement=true`, LAST_CHANGED_API.md §1). */
  isBasement?: boolean;
  /** Показать также закрытые (`?include_closed=true`, SOLD/RENTED), спека 2026-10-01. */
  includeClosed?: boolean;
}

/**
 * Гео-круг радиусного поиска (рисуется на карте, живёт в URL `?clat=&clng=&radius=`).
 * Бэкенд: GET /search/radius (API.md §10), radiusM — метры (1..50000).
 */
export interface RadiusCircle {
  lat: number;
  lng: number;
  radiusM: number;
}

/** Варианты сортировки выдачи (соответствуют SPEC.md §6.2). */
export type SortOption =
  | 'promotion'
  | 'price_asc'
  | 'price_desc'
  | 'date_desc'
  | 'area_asc'
  | 'area_desc';
