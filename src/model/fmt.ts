const NBSP = '\u00A0', NNBSP = '\u202F'
const group = (s: string) => s.replace(/\B(?=(\d{3})+$)/g, NBSP)
/** Банковское округление, как у форматирования чисел в iOS; лишние знаки двоичной дроби сначала убираем */
function round(value: number, digits: number): number {
  const k = 10 ** digits, v = Number((Math.abs(value) * k).toFixed(6)), floor = Math.floor(v), rest = v - floor
  const n = rest > 0.5 || (rest === 0.5 && floor % 2 === 1) ? floor + 1 : floor
  return n === 0 ? 0 : Math.sign(value) * n / k
}

export function money(value: number): string {
  const n = round(value, 0)
  return `${n < 0 ? '-' : ''}${group(String(Math.abs(n)))}${NBSP}₽`
}
export function decimal(value: number, max = 2): string {
  const n = round(value, max), [whole, rest] = Math.abs(n).toString().split('.')
  return (n < 0 ? '-' : '') + group(whole!) + (rest ? ',' + rest : '')
}
export const exact = (value: number, sign = false) => (sign ? value < 0 ? '−' : '+' : '') + decimal(Math.abs(value)) + NBSP + '₽'
const awayFromZero = (v: number) => Math.sign(v) * Math.round(Math.abs(v))
export function compact(v: number): string {
  if (Math.abs(v) >= 1e6) return (round(v / 1e6, 1)).toFixed(1).replace('.', ',') + ' млн'
  if (Math.abs(v) >= 1e4) return `${awayFromZero(v / 1000)} тыс`
  return money(v)
}
export const percentOf = (part: number, total: number) => total > 0 ? `${awayFromZero(part / total * 100)}%` : '0%'
/** Доля → целые проценты без округления вверх, как в подсказках iOS */
export const compactPercent = (share: number) => Math.trunc(Number((share * 100).toFixed(6)))
export const roundInt = awayFromZero

export function plural(n: number, one: string, few: string, many: string): string {
  const a = n % 10, b = n % 100
  if (a === 1 && b !== 11) return one
  return a >= 2 && a <= 4 && !(b >= 12 && b <= 14) ? few : many
}
export const count = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`

const NOM = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь']
const GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря']
const SHORT = ['янв.', 'февр.', 'март', 'апр.', 'май', 'июнь', 'июль', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.']
const SHORT_GEN = ['янв.', 'февр.', 'мар.', 'апр.', 'мая', 'июн.', 'июл.', 'авг.', 'сент.', 'окт.', 'нояб.', 'дек.']
const WEEK = ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота']
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1)
const at = (t: number) => { const d = new Date(t); return { y: d.getFullYear(), m: d.getMonth(), d: d.getDate(), w: d.getDay() } }

/** «Декабрь 2026» */
export const month = (t: number) => { const { y, m } = at(t); return `${cap(NOM[m]!)} ${y}` }
/** «декабря» — для «Итоги декабря» */
export const monthGenitive = (t: number) => GEN[at(t).m]!
/** «июня 2028» — для «до июня 2028» */
export const monthGenitiveYear = (t: number) => { const { y, m } = at(t); return `${GEN[m]} ${y}` }
/** «29 Декабря, Вторник» */
export const dayTitle = (t: number) => { const { m, d, w } = at(t); return `${d} ${cap(GEN[m]!)}, ${WEEK[w]}` }
export const time = (t: number) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }
/** «29 декабря» */
export const day = (t: number) => { const { m, d } = at(t); return `${d} ${GEN[m]}` }
/** «29 дек.» */
export const dayShort = (t: number) => { const { m, d } = at(t); return `${d} ${SHORT_GEN[m]}` }
export const dateTime = (t: number) => `${day(t)} ${at(t).y}, ${time(t)}`
/** «29 декабря 2026 г.» */
export const dayYear = (t: number) => `${day(t)} ${at(t).y}${NNBSP}г.`
/** «декабрь 2026 г.» */
export const monthYear = (t: number) => { const { y, m } = at(t); return `${NOM[m]} ${y}${NNBSP}г.` }
/** «дек. 2026 г.» */
export const monthShortYear = (t: number) => { const { y, m } = at(t); return `${SHORT[m]} ${y}${NNBSP}г.` }
