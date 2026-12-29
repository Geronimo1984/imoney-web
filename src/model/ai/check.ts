/** Сверка ответа модели с расчётами: каждое число в тексте должно найтись среди чисел из функций */
interface Token { text: string; value: number; scale: number; isDate: boolean; isMoney: boolean }
const MONTHS = ['январ', 'феврал', 'март', 'апрел', 'мая', 'май', 'июн', 'июл', 'август', 'сентябр', 'октябр', 'ноябр', 'декабр']
const L = '(?<![\\p{L}\\p{N}_])', R = '(?![\\p{L}\\p{N}_])'
const DATES = [new RegExp(`${L}\\d{1,2}\\.\\d{1,2}(\\.\\d{2,4})?${R}`, 'gu'), new RegExp(`${L}\\d{4}-\\d{2}(-\\d{2})?${R}`, 'gu')]
const NUMBER = /(?<![\p{L}\d])[−-]?\d{1,3}(?:[ \u00A0\u202F]\d{3})+(?:[.,]\d+)?|(?<![\p{L}\d])[−-]?\d+(?:[.,]\d+)?/gu

export function tokens(text: string): Token[] {
  // Даты вида 05.10.2026 и 2026-10-05 убираем целиком — это не суммы
  const source = DATES.reduce((s, r) => s.replace(r, ' дата '), text)
  return [...source.matchAll(NUMBER)].map(m => {
    const value = Number(m[0].replace(/[ \u00A0\u202F−-]/g, '').replace(',', '.')), after = source.slice(m.index + m[0].length).trimStart().toLowerCase()
    return { text: m[0].trim(), value, scale: after.startsWith('тыс') ? 1000 : after.startsWith('млн') ? 1e6 : 1,
      isDate: Number.isInteger(value) && value >= 1 && value <= 31 && MONTHS.some(x => after.startsWith(x)),
      isMoney: ['₽', 'руб', 'р.'].some(x => after.startsWith(x)) }
  })
}
const TOLERANCE: Record<number, number> = { 1: 0.51, 1000: 500, 1e6: 50_000 }
/** Числа из текста, которых нет в расчётах. Пусто — ответ прошёл проверку */
export function unknownNumbers(text: string, facts: number[], question: string): string[] {
  const allowed = [...facts, ...tokens(question).map(t => t.value)]
  return tokens(text).filter(t => {
    // Годы и числа перед названием месяца — даты, а не суммы
    if (t.isDate || (t.scale === 1 && t.value >= 1990 && t.value <= 2100 && Number.isInteger(t.value) && !t.isMoney)) return false
    return !allowed.some(f => Math.abs(t.value * t.scale - Math.abs(f)) <= TOLERANCE[t.scale]!)
  }).map(t => t.text)
}
