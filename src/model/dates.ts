export const DAY = 86_400_000
/** Часы приложения; в тестах подменяются */
export const clock = { now: () => Date.now() }

export const startOfDay = (t: number) => new Date(t).setHours(0, 0, 0, 0)
export const startOfMonth = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), 1).getTime() }
export const addDays = (t: number, n: number) => { const d = new Date(t); return d.setDate(d.getDate() + n) }
export const daysInMonth = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() }
/** Как в календаре iOS: 31 января + месяц = 28 февраля */
export function addMonths(t: number, n: number): number {
  const d = new Date(t), day = d.getDate()
  d.setDate(1)
  d.setMonth(d.getMonth() + n)
  return d.setDate(Math.min(day, daysInMonth(d.getTime())))
}
export const dayOfMonth = (t: number) => new Date(t).getDate()
export const yearOf = (t: number) => new Date(t).getFullYear()
export const monthKey = (t: number) => { const d = new Date(t); return d.getFullYear() * 12 + d.getMonth() }
export const sameMonth = (a: number, b: number) => monthKey(a) === monthKey(b)
/** Полных месяцев между датами */
export function monthsBetween(from: number, to: number): number {
  let n = monthKey(to) - monthKey(from)
  if (n > 0 && addMonths(from, n) > to) n--
  if (n < 0 && addMonths(from, n) < to) n++
  return n
}
/** Полных дней между датами; полдня запаса — на перевод часов */
export const daysBetween = (from: number, to: number) => {
  const n = Math.round((startOfDay(to) - startOfDay(from)) / DAY)
  return n > 0 && addDays(from, n) > to ? n - 1 : n
}
export const isoDay = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export const isoMonth = (t: number) => isoDay(t).slice(0, 7)
/** «2026-10-05» → начало дня; несуществующая дата — undefined */
export function fromIsoDay(s: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return undefined
  const t = new Date(+m[1]!, +m[2]! - 1, +m[3]!).getTime()
  return isoDay(t) === s ? t : undefined
}
