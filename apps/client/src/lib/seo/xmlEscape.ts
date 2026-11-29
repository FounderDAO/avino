/**
 * Экранирование адреса для XML карты сайта.
 *
 * Next (MetadataRoute.Sitemap) вставляет url и hreflang в XML как есть, а
 * `&` в адресе лендинга (`/search?tx=SALE&region_id=…`) делает файл
 * невалидным: поисковик отбрасывает его целиком.
 */
export function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
