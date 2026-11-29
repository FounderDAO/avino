import {
  Currency,
  ExchangeRateSource,
  Language,
  ListingStatus,
  PropertyType,
  TransactionType,
  TranslationSource,
} from '@prisma/client';
import { DistrictsService } from '../geo';
import { PrismaService } from '../prisma';
import { TranslationsService } from '../translations';
import { UploadsService } from '../uploads';
import { SearchService } from './search.service';

const uploadsStub = {
  resolveMediaUrl: async (_key: string | null | undefined, url: string) => url,
} as unknown as UploadsService;

/**
 * Цены в /search/facets (SEO AEO) на живом PostgreSQL: медиана в USD по
 * текущему курсу, за м² (квартиры с площадью), по комнатам (5 = «5+»), без
 * смешения с арендой. Изоляция — уникальный `city_id`.
 */
describe('SearchService.facets prices (integration, live PostgreSQL)', () => {
  const prisma = new PrismaService();
  const service = new SearchService(
    prisma,
    new TranslationsService(prisma),
    new DistrictsService(prisma),
    uploadsStub,
  );

  const CITY = '55555555-6666-4777-8888-0000000000ae';
  let ownerId: string;
  let rateId: string;
  let n = 0;

  async function seed(p: {
    tx?: TransactionType;
    type?: PropertyType;
    price: string;
    currency?: Currency;
    rooms?: number | null;
    area?: string | null;
  }): Promise<void> {
    n += 1;
    await prisma.listing.create({
      data: {
        ownerId,
        transactionType: p.tx ?? TransactionType.SALE,
        propertyType: p.type ?? PropertyType.APARTMENT,
        status: ListingStatus.ACTIVE,
        originalLanguage: Language.RU,
        price: p.price,
        currency: p.currency ?? Currency.USD,
        rooms: p.rooms ?? null,
        area: p.area ?? null,
        cityId: CITY,
        translations: {
          create: [{ language: Language.RU, title: `aeo-${n}`, source: TranslationSource.USER }],
        },
      },
    });
  }

  beforeAll(async () => {
    await prisma.$connect();
    await prisma.listing.deleteMany({ where: { cityId: CITY } });
    ownerId = (await prisma.user.create({ data: { phone: '+998900000901' } })).id;
    // 1 USD = 10 000 UZS; fetched_at в будущем → «текущий» курс.
    rateId = (
      await prisma.exchangeRate.create({
        data: {
          base: Currency.USD,
          quote: Currency.UZS,
          rate: '10000',
          source: ExchangeRateSource.MANUAL,
          fetchedAt: new Date('2099-06-01T00:00:00.000Z'),
        },
      })
    ).id;

    // Продажа, квартиры: 1 комн. ×2, 2 комн. ×5 (одна без площади), 6 комн. ×1.
    await seed({ price: '30000.00', rooms: 1, area: '30' });
    await seed({ price: '300000000.00', currency: Currency.UZS, rooms: 1, area: '40' }); // = 30 000 USD
    await seed({ price: '50000.00', rooms: 2, area: '50' });
    await seed({ price: '55000.00', rooms: 2, area: null });
    await seed({ price: '60000.00', rooms: 2, area: '60' });
    await seed({ price: '65000.00', rooms: 2, area: '65' });
    await seed({ price: '700000000.00', currency: Currency.UZS, rooms: 2, area: '70' }); // = 70 000 USD
    await seed({ price: '200000.00', rooms: 6, area: '200' });
    // Дом: в общей медиане, но не в «за м²» и не в комнатах квартир.
    await seed({ type: PropertyType.HOUSE, price: '100000.00', rooms: 4, area: '150' });
    // Аренда в том же городе — в цены продажи не попадает.
    await seed({ tx: TransactionType.RENT, price: '500.00', rooms: 2, area: '60' });
  });

  afterAll(async () => {
    await prisma.listing.deleteMany({ where: { cityId: CITY } });
    if (rateId) await prisma.exchangeRate.delete({ where: { id: rateId } });
    if (ownerId) await prisma.user.delete({ where: { id: ownerId } });
    await prisma.$disconnect();
  });

  it('sale: median in USD (UZS converted), per m² over apartments with an area, rooms 5 = 5+', async () => {
    const facets = await service.facets({ transaction_type: TransactionType.SALE, city_id: CITY } as never);

    expect(facets.total).toBe(9);
    // 30 000 ×2, 50 000, 55 000, 60 000, 65 000, 70 000, 100 000, 200 000 → медиана 60 000.
    expect(facets.price).toEqual({ currency: 'USD', count: 9, median: 60000, median_per_m2: 1000 });
    expect(facets.by_rooms).toEqual([
      { rooms: 1, plus: false, count: 2, median_price: null },
      { rooms: 2, plus: false, count: 5, median_price: 60000 },
      { rooms: 5, plus: true, count: 1, median_price: null },
    ]);
  });

  it('rent is counted apart and a sample below the minimum gives no price', async () => {
    const facets = await service.facets({ transaction_type: TransactionType.RENT, city_id: CITY } as never);

    expect(facets.total).toBe(1);
    expect(facets.price).toBeNull();
    expect(facets.by_rooms).toEqual([{ rooms: 2, plus: false, count: 1, median_price: null }]);
  });
});
