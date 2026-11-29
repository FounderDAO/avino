import { describe, expect, it } from 'vitest';
import { cardLocation } from './format';

describe('cardLocation', () => {
  it('puts the district (page language) before the address', () => {
    expect(cardLocation('Chilonzor', 'ул. Катартал, 12')).toBe('Chilonzor · ул. Катартал, 12');
  });

  it('does not repeat a district the address already names', () => {
    expect(cardLocation('Чиланзар', 'Чиланзар-9, дом 4')).toBe('Чиланзар-9, дом 4');
  });

  it('falls back to whichever is present', () => {
    expect(cardLocation('', 'ул. Навои, 5')).toBe('ул. Навои, 5');
    expect(cardLocation('Yunusobod', '  ')).toBe('Yunusobod');
    expect(cardLocation(undefined, undefined)).toBe('');
  });
});
