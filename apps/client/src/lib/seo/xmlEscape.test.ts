import { describe, expect, it } from 'vitest';
import { xmlEscape } from './xmlEscape';

describe('xmlEscape', () => {
  it('escapes the five XML special characters', () => {
    expect(xmlEscape(`a&b<c>d"e'f`)).toBe('a&amp;b&lt;c&gt;d&quot;e&apos;f');
  });

  it('leaves a plain URL untouched', () => {
    expect(xmlEscape('https://avino.uz/ru/listing/abc')).toBe('https://avino.uz/ru/listing/abc');
  });
});
