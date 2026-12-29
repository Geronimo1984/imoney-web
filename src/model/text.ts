// \b в JavaScript понимает только латиницу, а в iOS — любые буквы: собираем границу слова сами
const W = '[\\p{L}\\p{M}\\p{N}_]', B = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`
const longNumber = new RegExp(`${B}\\d{4,}${B}`, 'gu')
const cities = new RegExp(`${B}(?:rus|moscow|moskva|g\\.?|россия)${B}`, 'gu')
const cache = new Map<string, string>()

/** Получатель или магазин без мусора — ключ для правил, подписок и поиска дублей. Должно совпадать с iOS */
export function normalize(text: string): string {
  let s = cache.get(text)
  if (s === undefined) {
    s = text.normalize('NFC').toLowerCase().replaceAll('ё', 'е')
      .replace(/\*+\d{2,4}/g, ' ').replace(longNumber, ' ').replace(cities, ' ')
      .replace(/[^\p{L}\p{N} .]/gu, ' ').replace(/\s+/g, ' ').trim()
    cache.set(text, s)
  }
  return s
}

export const digits = (s: string) => s.replace(/\D/g, '')

export function uuid(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = b[6]! & 15 | 64; b[8] = b[8]! & 63 | 128
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('').toUpperCase()
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}
