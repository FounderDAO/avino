import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/seo/sitemapData', () => ({
  fetchLandingPaths: vi.fn(async () => ['/search?tx=SALE&region_id=r1']),
  fetchAgentIds: vi.fn(async () => []),
  fetchListingIds: vi.fn(async () => []),
  fetchListingTotal: vi.fn(async () => 0),
}));

import sitemap from './sitemap';

describe('sitemap landings', () => {
  // Next вставляет url и hreflang в XML как есть: сырой `&` делал файл
  // невалидным, и поисковик отбрасывал его целиком (прод 2026-11-24).
  it('escapes & in loc and hreflang links', async () => {
    const entries = await sitemap({ id: 'landings' });

    expect(entries[0].url).toBe('https://avino.uz/uz/search?tx=SALE&amp;region_id=r1');
    for (const entry of entries) {
      expect(entry.url).not.toMatch(/&(?!amp;)/);
      for (const href of Object.values(entry.alternates?.languages ?? {})) {
        expect(href).toMatch(/\?tx=SALE&amp;region_id=r1$/);
      }
    }
  });
});
