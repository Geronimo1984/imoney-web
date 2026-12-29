import { type Category, type SpendGroup, CATEGORY, isExpense, isIncome, isInternal } from './category'
import type { Bank, State, Transaction } from './types'
import { DAY, addDays, addMonths, clock, dayOfMonth, daysBetween, daysInMonth, monthKey, sameMonth, startOfDay } from './dates'
import { compactPercent, money, plural } from './fmt'
import { normalize } from './text'

/** Данные приложения и выбранный месяц — на них считаются все экраны */
export interface Data extends State { month: number }

export interface CategoryTotal { category: Category; amount: number; count: number }
export interface MonthStats {
  income: number; expenses: number; balance: number
  byCategory: CategoryTotal[]; byGroup: Record<SpendGroup, number>; byBank: Partial<Record<Bank, number>>
  /** Переводы между своими счетами, которые банк посчитал бы расходом */
  internalVolume: number; internalCount: number
}
export interface Forecast { spent: number; projected: number; daysLeft: number; perDay: number }
export interface Subscription { name: string; amount: number; category: Category; months: number; last: number }
export interface Merchant { name: string; amount: number; count: number; category: Category }
export type Tone = 'warning' | 'tip' | 'good'
export interface Insight { tone: Tone; symbol: string; title: string; text: string }
export type SpanKind = 'week' | 'month' | 'year'
export interface Range { from: number; to: number }
/** Период сводки и такие же прошлые периоды для сравнения — новые первыми */
export interface Span extends Range { kind: SpanKind; previous: Range[] }

export const SPANS: Record<SpanKind, { title: string; forTitle: string }> = {
  week: { title: 'Неделя', forTitle: 'за неделю' }, month: { title: 'Месяц', forTitle: 'за месяц' }, year: { title: 'Год', forTitle: 'за год' },
}
export const spanDays = (s: Range) => Math.max(daysBetween(s.from, s.to), 1)
export const inRange = (t: number, r: Range) => t >= r.from && t < r.to
export const counterparty = (t: Transaction) => normalize(t.title)
export const sum = <T>(items: T[], value: (item: T) => number) => items.reduce((total, item) => total + value(item), 0)
export function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const map = new Map<K, T[]>()
  for (const item of items) {
    const k = key(item), list = map.get(k)
    if (list) list.push(item); else map.set(k, [item])
  }
  return map
}
/** Сколько операция добавляет к расходам: возврат по расходной категории уменьшает их */
export const expenseValue = (t: Transaction) => isExpense(t.category) ? -t.amount : 0
export const incomeValue = (t: Transaction) => isIncome(t.category) ? t.amount : 0
export const isSpending = (t: Transaction) => t.amount < 0 && isExpense(t.category)

/** Неделя — последние 7 дней с операциями в выбранном месяце, год — 12 месяцев, заканчивая выбранным */
export function span(kind: SpanKind, month: number, all: Transaction[]): Span {
  const next = addMonths(month, 1)
  if (kind === 'week') {
    let last = month
    for (const t of all) if (t.date >= month && t.date < next && t.date > last) last = t.date
    const to = addDays(startOfDay(last), 1), from = addDays(to, -7)
    return { kind, from, to, previous: [1, 2, 3].map(n => ({ from: addDays(from, -7 * n), to: addDays(from, -7 * (n - 1)) })) }
  }
  if (kind === 'month') return { kind, from: month, to: next, previous: [1, 2, 3].map(n => ({ from: addMonths(month, -n), to: addMonths(month, 1 - n) })) }
  const from = addMonths(month, -11)
  return { kind, from, to: next, previous: [{ from: addMonths(from, -12), to: from }] }
}

export const inMonth = (all: Transaction[], month: number, upToDay?: number) => {
  const to = upToDay === undefined ? addMonths(month, 1) : Math.min(addDays(month, upToDay), addMonths(month, 1))
  return all.filter(t => t.date >= month && t.date < to)
}
export const monthStats = (all: Transaction[], month: number, upToDay?: number) => stats(inMonth(all, month, upToDay))
export const rangeStats = (all: Transaction[], r: Range) => stats(all.filter(t => inRange(t.date, r)))

export function stats(items: Transaction[]): MonthStats {
  const s: MonthStats = { income: 0, expenses: 0, balance: 0, byCategory: [], byGroup: { needs: 0, wants: 0, savings: 0, none: 0 }, byBank: {}, internalVolume: 0, internalCount: 0 }
  const cats = new Map<Category, CategoryTotal>()
  for (const t of items) {
    if (isInternal(t.category)) {
      if (t.amount < 0) { s.internalVolume -= t.amount; s.internalCount++ }
      continue
    }
    if (isIncome(t.category)) { s.income += t.amount; continue }
    const value = -t.amount
    s.expenses += value
    let c = cats.get(t.category)
    if (!c) cats.set(t.category, c = { category: t.category, amount: 0, count: 0 })
    c.amount += value; c.count++
    s.byGroup[CATEGORY[t.category].group] += value
    s.byBank[t.bank] = (s.byBank[t.bank] ?? 0) + value
  }
  s.byCategory = [...cats.values()].filter(c => c.amount > 0.005).sort((a, b) => b.amount - a.amount)
  s.balance = s.income - s.expenses
  return s
}
export const spentOn = (s: MonthStats, category: Category) => s.byCategory.find(c => c.category === category)?.amount ?? 0

export const isCurrent = (month: number) => sameMonth(month, clock.now())

const FIXED: Category[] = ['housing', 'loans', 'savings', 'telecom', 'subscriptions', 'taxes']
/** reserved — разовые расходы, которые ещё впереди в этом месяце: их откладываем из остатка */
export function forecast(all: Transaction[], month: number, reserved = 0): Forecast | undefined {
  if (!isCurrent(month)) return undefined
  const today = dayOfMonth(clock.now()), s = monthStats(all, month)
  // Крупные регулярные платежи (аренда, ЖКХ) уже прошли — продолжаем в будущее только ежедневные траты
  const fixed = sum(s.byCategory.filter(c => FIXED.includes(c.category) || c.amount > s.income * 0.2), c => c.amount)
  const daily = (s.expenses - fixed) / today
  const daysLeft = Math.max(daysInMonth(month) - today, 0)
  // Сегодня тоже можно тратить — иначе в последний день месяца выходило бы 0
  const perDay = Math.max(s.income - s.expenses - reserved, 0) / (daysLeft + 1)
  return { spent: s.expenses, projected: s.expenses + daily * daysLeft + reserved, daysLeft, perDay }
}

/** Последние месяцы для графика; пустые в начале истории пропущены */
export function monthlyTotals(all: Transaction[], endingAt: number, count = 6) {
  const months = Array.from({ length: count }, (_, i) => {
    const month = addMonths(endingAt, i - count + 1), s = monthStats(all, month)
    return { month, income: s.income, expenses: s.expenses }
  })
  const first = months.findIndex(m => m.income !== 0 || m.expenses !== 0)
  return first < 0 ? [] : months.slice(first)
}

export const latestOf = (items: Transaction[]) => items.reduce((a, b) => b.date > a.date ? b : a)
/** Один получатель, раз в месяц хотя бы два месяца, сумма почти не меняется, последний раз — не позже 45 дней назад */
export function steadyPayments(items: Transaction[]) {
  const result: { match: string; latest: Transaction; months: number; max: number }[] = []
  for (const [match, list] of groupBy(items, counterparty)) {
    const months = new Set(list.map(t => monthKey(t.date))).size
    if (!match || months < 2 || months !== list.length) continue
    const amounts = list.map(t => Math.abs(t.amount))
    if (Math.max(...amounts) > Math.min(...amounts) * 1.15) continue
    const latest = latestOf(list)
    if (clock.now() - latest.date < 45 * DAY) result.push({ match, latest, months, max: Math.max(...amounts) })
  }
  return result
}
/** Повторяющиеся списания у одного получателя с похожей суммой в разные месяцы */
export function subscriptions(all: Transaction[]): Subscription[] {
  return steadyPayments(all.filter(t => isSpending(t) && t.category !== 'transfersOut' && t.category !== 'groceries'))
    .filter(p => p.max < 5000)
    .map(({ latest, months }) => ({ name: latest.title, amount: -latest.amount, category: latest.category, months, last: latest.date }))
    .sort((a, b) => b.amount - a.amount)
}

export function topMerchants(all: Transaction[], month: number, limit = 5): Merchant[] {
  return [...groupBy(inMonth(all, month).filter(isSpending), counterparty).values()]
    .map(list => ({ name: list[0]!.title, amount: -sum(list, t => t.amount), count: list.length, category: list[0]!.category }))
    .sort((a, b) => b.amount - a.amount).slice(0, limit)
}

export function insights(all: Transaction[], sp: Span, reserved = 0): Insight[] {
  const result: Insight[] = [], now = clock.now(), s = rangeStats(all, sp)
  // Период ещё идёт — прошлые сравниваем за тот же отрезок от начала
  const current = inRange(now, sp), elapsed = now - sp.from
  if (s.expenses <= 0 && s.income <= 0) return []

  // 1. Прогноз до конца месяца
  const f = sp.kind === 'month' && s.income > 0 ? forecast(all, sp.from, reserved) : undefined
  if (f) {
    if (s.expenses >= s.income) result.push({ tone: 'warning', symbol: 'exclamationmark.triangle.fill', title: 'Доход месяца уже потрачен',
      text: `Расходы — ${money(s.expenses)} при доходе ${money(s.income)}. До конца месяца ${f.daysLeft} ${plural(f.daysLeft, 'день', 'дня', 'дней')}: дальше траты идут из накоплений или в долг.` })
    else if (f.projected > s.income) result.push({ tone: 'warning', symbol: 'exclamationmark.triangle.fill',
      title: `К концу месяца не хватит ~${money(f.projected - s.income)}`,
      text: `При нынешнем темпе расходы составят около ${money(f.projected)} при доходе ${money(s.income)}. Чтобы уложиться, тратьте не больше ${money(f.perDay)} в день.` })
    else result.push({ tone: 'good', symbol: 'checkmark.seal.fill', title: 'В бюджет укладываетесь',
      text: `Прогноз расходов — ${money(f.projected)}. Свободно ${money(f.perDay)} в день до конца месяца.` })
  }

  // 2. Рост категорий к среднему за прошлые периоды
  const previous = sp.previous.map(r => rangeStats(all, current ? { from: r.from, to: Math.min(r.to, r.from + elapsed) } : r)).filter(p => p.expenses > 0)
  // Заметная разница в рублях: за неделю меньше, за год больше
  const minGrowth = { week: 1000, month: 2000, year: 10_000 }[sp.kind]
  if (previous.length) {
    const growth = s.byCategory.filter(c => c.category !== 'transfersOut')
      .map(item => ({ item, avg: sum(previous, p => spentOn(p, item.category)) / previous.length }))
      .filter(({ item, avg }) => avg > 0 && item.amount - avg >= minGrowth && item.amount >= avg * 1.3)
      .sort((a, b) => b.item.amount - b.avg - (a.item.amount - a.avg)).slice(0, 2)
    for (const { item, avg } of growth) {
      const { title, symbol } = CATEGORY[item.category]
      result.push({ tone: 'warning', symbol, title: `${title}: +${Math.round((item.amount / avg - 1) * 100)}% к обычному`,
        text: `${money(item.amount)} против ${money(avg)} ${comparison(sp.kind, current)}. Разница — ${money(item.amount - avg)}.` })
    }
  }

  // 3. Переводы людям без категории
  const transfers = spentOn(s, 'transfersOut')
  if (transfers > 0 && s.expenses > 0 && transfers / s.expenses >= 0.1) result.push({ tone: 'tip', symbol: 'questionmark.circle.fill',
    title: `${compactPercent(transfers / s.expenses)}% расходов — «переводы людям»`,
    text: `Это ${money(transfers)}, и банк не знает, на что они. Откройте операцию и выберите категорию — например, «Жильё» для аренды. Приложение запомнит получателя.` })

  // 4. Правило 50/30/20
  if (s.income > 0) {
    const wants = s.byGroup.wants / s.income, savings = (s.byGroup.savings + Math.max(s.balance, 0)) / s.income
    if (wants > 0.35) result.push({ tone: 'tip', symbol: 'chart.pie.fill', title: `На желания уходит ${compactPercent(wants)}% дохода`,
      text: 'По правилу 50/30/20 на кафе, покупки и развлечения стоит тратить до 30%, а 20% — откладывать или гасить долги.' })
    else if (savings >= 0.2) result.push({ tone: 'good', symbol: 'leaf.fill', title: `Откладываете ${compactPercent(savings)}% дохода`,
      text: 'Это выше рекомендуемых 20%. Если подушки безопасности на 3–6 месяцев ещё нет — направляйте свободные деньги туда.' })
  }

  // 5. Подписки
  const subs = subscriptions(all)
  if (subs.length >= 2) {
    const monthly = sum(subs, x => x.amount)
    result.push({ tone: 'tip', symbol: 'repeat.circle.fill',
      title: `${subs.length} ${plural(subs.length, 'регулярный платёж', 'регулярных платежа', 'регулярных платежей')} — ${money(monthly)} в месяц`,
      text: `За год это ${money(monthly * 12)}. Проверьте, всеми ли вы пользуетесь.` })
  }

  // 6. Мелкие покупки: 15 в месяц — порог, для недели и года пропорционально
  const small = all.filter(t => inRange(t.date, sp) && isSpending(t) && t.amount >= -500), smallSum = -sum(small, t => t.amount), days = spanDays(sp)
  if (small.length >= Math.max(Math.floor(15 * days / 30), 4)) result.push({ tone: 'tip', symbol: 'cup.and.saucer.fill',
    title: `${small.length} ${plural(small.length, 'мелкая покупка', 'мелкие покупки', 'мелких покупок')} на ${money(smallSum)}`,
    text: `Покупки до 500 ₽ незаметны по отдельности, ${sp.kind === 'year' ? `но за год набежало ${money(smallSum)}` : `но за год это около ${money(smallSum * 365 / days)}`}.` })

  // 7. Что исключено по сравнению с банковской статистикой
  if (s.internalVolume > 0) result.push({ tone: 'good', symbol: 'arrow.left.arrow.right.circle.fill',
    title: `Не учтено ${money(s.internalVolume)} переводов себе`,
    text: `${s.internalCount} ${plural(s.internalCount, 'перевод', 'перевода', 'переводов')} между вашими счетами. В статистике банка они выглядят как расходы и доходы и искажают картину.` })
  return result
}
function comparison(kind: SpanKind, partial: boolean) {
  const same = partial ? 'тот же период ' : ''
  return { week: same ? `в среднем за ${same}прошлых недель` : 'в среднем за прошлые недели', month: same ? `в среднем за ${same}прошлых месяцев` : 'в среднем за прошлые месяцы', year: `за ${same}предыдущие 12 месяцев` }[kind]
}
