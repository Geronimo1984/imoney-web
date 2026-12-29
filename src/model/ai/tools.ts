import { CATEGORIES, CATEGORY, type Category, isExpense, isIncome, isInternal } from '../category'
import type { Transaction } from '../types'
import { type Data, type Range, counterparty, expenseValue, forecast, groupBy, inMonth, inRange, isCurrent, isSpending, monthStats, spentOn, stats, subscriptions, sum } from '../analytics'
import { DAY, addDays, addMonths, clock, dayOfMonth, fromIsoDay, isoDay, isoMonth, startOfMonth } from '../dates'
import { count, dateTime, day, exact, money, month as monthTitle, percentOf, roundInt } from '../fmt'
import { goalsMonthly, lastThreeMonths, monthly, plannedReserve } from '../plan'

type Json = string | number | boolean | Json[] | { [key: string]: Json }
type Args = Record<string, unknown>
export interface ToolResult {
  json: Json
  /** Все числа результата — с ними сверяется ответ модели */
  numbers: number[]
  /** Те же факты по-человечески */
  lines: string[]
  sources: string[]
}
/** Предложение сменить категорию. Применяется только после подтверждения */
export interface Proposal { transactionID: string; category: Category; reason: string }

const rub = (v: number) => Math.round(v * 100) / 100
const percent = (part: number, total: number) => total > 0 ? roundInt(part / total * 100) : 0
const numbersIn = (v: Json): number[] => typeof v === 'number' ? [v] : typeof v === 'object' ? Object.values(v).flatMap(numbersIn) : []
/** Номера карт, счетов и телефонов из названий не уходят наружу */
export const mask = (s: string) => s.replace(/\d{4,}/g, '••••')
const result = (json: Json, lines: string[] = [], items: Transaction[] = []): ToolResult => ({ json, numbers: numbersIn(json), lines, sources: items.map(t => t.id) })
const signed = (n: number) => `${n > 0 ? '+' : ''}${n}`

export const categoryList = CATEGORIES.map(c => `${c} — ${CATEGORY[c].title}`).join('; ')

// Описание функций для модели
const text = (description: string, values?: string[]) => ({ type: 'string', description, ...(values && { enum: values }) })
const integer = (description: string) => ({ type: 'integer', description })
const object = (properties: object, required: string[]) => ({ type: 'object', properties, required })
const date = text('Дата в формате ГГГГ-ММ-ДД'), monthArg = text('Месяц в формате ГГГГ-ММ'), category = text('Категория (необязательно)', CATEGORIES)
const spec = (name: string, description: string, properties: object, required: string[]) => ({ type: 'function', function: { name, description, parameters: object(properties, required) } })
export const SPECS = [
  spec('spending', 'Расходы за период: итог, количество операций, разбивка по категориям с долями. Переводы между своими счетами не считаются.', { from: date, to: date, category }, ['from', 'to']),
  spec('income', 'Доходы за период по категориям.', { from: date, to: date }, ['from', 'to']),
  spec('compare', 'Сравнение расходов двух периодов (всех или одной категории): суммы, разница и изменение в процентах.',
    { first_from: date, first_to: date, second_from: date, second_to: date, category }, ['first_from', 'first_to', 'second_from', 'second_to']),
  spec('merchants', 'Магазины и получатели с наибольшими тратами за период.', { from: date, to: date, category, limit: integer('Сколько показать, до 10') }, ['from', 'to']),
  spec('transactions', 'Список операций за период, можно отфильтровать по категории или тексту в названии. Не больше 30.',
    { from: date, to: date, category, text: text('Текст в названии операции'), limit: integer('Сколько показать, до 30') }, ['from', 'to']),
  spec('month_review', 'Готовый разбор месяца: доход, расход, остаток, категории в сравнении со средним за 3 прошлых месяца, прогноз (если месяц идёт), лимиты, крупные траты.', { month: monthArg }, ['month']),
  spec('unclear_operations', 'Операции месяца без понятной категории: переводы людям и «Другое». У каждой есть id для propose_categories.', { month: monthArg }, ['month']),
  spec('propose_categories', 'Предложить категории для непонятных операций. Пользователь сам подтвердит — ничего не меняется сразу.', {
    items: { type: 'array', description: 'Предложения', items: object({ id: text('id операции из unclear_operations'), category: text('Категория', CATEGORIES), reason: text('Коротко, почему — без чисел') }, ['id', 'category', 'reason']) },
  }, ['items']),
  spec('savings_facts', 'Факты для советов по экономии: средний доход и расход за 3 прошлых месяца, траты на желания по категориям, регулярные платежи и подписки, превышения лимитов, мелкие покупки, цели и план накоплений.', {}, []),
]

/** Все числа считает приложение — тем же кодом, что сводка и план. Модель только выбирает расчёт и пересказывает результат */
export class FinanceTools {
  proposals: Proposal[] = []
  /** Короткие номера операций вместо длинных: op1, op2… */
  private refs: string[] = []
  constructor(private data: Data) {}

  run(name: string, argumentsJson: string): ToolResult {
    let args: Args = {}
    try { const v: unknown = JSON.parse(argumentsJson); if (v && typeof v === 'object') args = v as Args } catch { /* модель прислала не JSON */ }
    const month = this.month(args.month)
    switch (name) {
      case 'spending': return this.spending(args)
      case 'income': return this.income(args)
      case 'compare': return this.compare(args)
      case 'merchants': return this.merchants(args)
      case 'transactions': return this.list(args)
      case 'month_review': return this.review(month)
      case 'unclear_operations': return this.unclear(month)
      case 'propose_categories': return this.propose(args)
      case 'savings_facts': return this.savings()
      default: return result({ error: `Нет такой функции: ${name}` })
    }
  }

  private spending(args: Args): ToolResult {
    const r = range(args.from, args.to)
    if (!r) return badDates()
    const items = this.expenses(r, args.category), s = stats(items)
    return result({ period: period(r), total: rub(s.expenses), count: items.length,
      by_category: s.byCategory.map(c => ({ category: c.category, title: CATEGORY[c.category].title, amount: rub(c.amount), count: c.count, share_percent: percent(c.amount, s.expenses) })) },
    [`Расходы ${human(r)}: ${money(s.expenses)}, ${operations(items.length)}`,
      ...s.byCategory.slice(0, 6).map(c => `${CATEGORY[c.category].title}: ${money(c.amount)} (${percentOf(c.amount, s.expenses)})`)], items)
  }

  private income(args: Args): ToolResult {
    const r = range(args.from, args.to)
    if (!r) return badDates()
    const items = this.data.transactions.filter(t => inRange(t.date, r) && isIncome(t.category))
    const rows = [...groupBy(items, t => t.category)].map(([c, list]) => ({ title: CATEGORY[c].title, category: c, amount: sum(list, t => t.amount) })).sort((a, b) => b.amount - a.amount)
    const total = sum(rows, x => x.amount)
    return result({ period: period(r), total: rub(total), count: items.length, by_category: rows.map(x => ({ category: x.category, title: x.title, amount: rub(x.amount) })) },
      [`Доходы ${human(r)}: ${money(total)}`, ...rows.map(x => `${x.title}: ${money(x.amount)}`)], items)
  }

  private compare(args: Args): ToolResult {
    const a = range(args.first_from, args.first_to), b = range(args.second_from, args.second_to)
    if (!a || !b) return badDates()
    const c = findCategory(args.category), title = c ? CATEGORY[c].title : 'Расходы'
    const one = this.expenses(a, args.category), two = this.expenses(b, args.category), first = sum(one, expenseValue), second = sum(two, expenseValue), diff = second - first
    const facts: Json = { first_period: period(a), first_total: rub(first), second_period: period(b), second_total: rub(second),
      difference: rub(Math.abs(diff)), direction: diff > 0 ? 'больше' : diff < 0 ? 'меньше' : 'без изменений', ...(c && { category: title }) }
    const lines = [`${title} ${human(a)}: ${money(first)}`, `${title} ${human(b)}: ${money(second)}`]
    if (first > 0) {
      const change = roundInt(diff / first * 100)
      facts.change_percent = Math.abs(change)
      lines.push(`Разница: ${money(Math.abs(diff))} (${signed(change)}%)`)
    }
    return result(facts, lines, [...one, ...two])
  }

  private merchants(args: Args): ToolResult {
    const r = range(args.from, args.to)
    if (!r) return badDates()
    const rows = [...groupBy(this.expenses(r, args.category).filter(isSpending), counterparty).values()]
      .map(items => ({ name: mask(items[0]!.title), amount: -sum(items, t => t.amount), items })).sort((a, b) => b.amount - a.amount).slice(0, limit(args.limit, 5, 10))
    return result({ period: period(r), merchants: rows.map(x => ({ name: x.name, amount: rub(x.amount), count: x.items.length })) },
      rows.map(x => `${x.name}: ${money(x.amount)}, ${operations(x.items.length)}`), rows.flatMap(x => x.items))
  }

  private list(args: Args): ToolResult {
    const r = range(args.from, args.to)
    if (!r) return badDates()
    const c = findCategory(args.category), query = String(args.text ?? '').toLowerCase()
    const all = this.data.transactions.filter(t => inRange(t.date, r) && !isInternal(t.category) && (!c || t.category === c) && t.title.toLowerCase().includes(query)).sort((a, b) => b.date - a.date)
    const items = all.slice(0, limit(args.limit, 15, 30))
    return result({ period: period(r), found: all.length, shown: items.length, operations: items.map(t => this.describe(t)) },
      items.map(t => `${dateTime(t.date)} · ${mask(t.title)} · ${exact(t.amount, true)}`), all)
  }

  private review(month: number): ToolResult {
    const all = this.data.transactions, s = monthStats(all, month), current = isCurrent(month)
    // Месяц ещё идёт — прошлые берём за те же дни, иначе сравнение нечестное
    const before = [1, 2, 3].map(n => monthStats(all, addMonths(month, -n), current ? dayOfMonth(clock.now()) : undefined)).filter(x => x.expenses > 0)
    const lines = [`${monthTitle(month)}: доход ${money(s.income)}, расход ${money(s.expenses)}, остаток ${money(s.balance)}`]
    const categories = s.byCategory.slice(0, 10).map(c => {
      const title = CATEGORY[c.category].title, row: Record<string, Json> = { category: c.category, title, amount: rub(c.amount), count: c.count }
      if (!before.length) return row
      const avg = sum(before, p => spentOn(p, c.category)) / before.length
      row.average_before = rub(avg)
      if (avg > 0) {
        const change = roundInt((c.amount - avg) / avg * 100)
        row.change_percent = Math.abs(change)
        row.direction = change > 0 ? 'больше обычного' : change < 0 ? 'меньше обычного' : 'как обычно'
        if (Math.abs(change) >= 20) lines.push(`${title}: ${money(c.amount)} — ${signed(change)}% к обычному`)
      }
      return row
    })
    const facts: Record<string, Json> = { month: monthTitle(month), month_is_current: current, income: rub(s.income), expenses: rub(s.expenses),
      balance: rub(Math.abs(s.balance)), balance_sign: s.balance >= 0 ? 'в плюсе' : 'в минусе', compared_with_months: before.length, categories, own_transfers_excluded: rub(s.internalVolume) }
    const reserve = plannedReserve(this.data), f = forecast(all, month, reserve)
    if (f) {
      facts.forecast = { projected_expenses: rub(f.projected), per_day_left: rub(f.perDay), days_left: f.daysLeft, planned_reserved: rub(reserve) }
      lines.push(`Прогноз расходов: ${money(f.projected)}, можно тратить ${money(f.perDay)} в день`)
    }
    if (this.data.limits.length) facts.limits = this.data.limits.map(l => {
      const spent = spentOn(s, l.category)
      return { category: CATEGORY[l.category].title, limit: rub(l.amount), spent: rub(spent), used_percent: percent(spent, l.amount) }
    })
    const items = inMonth(all, month)
    facts.biggest_expenses = items.filter(isSpending).sort((a, b) => a.amount - b.amount).slice(0, 3).map(t => this.describe(t))
    return result(facts, lines, items)
  }

  private unclear(month: number): ToolResult {
    const items = inMonth(this.data.transactions, month).filter(t => !t.isManual && ['transfersOut', 'otherExpense', 'otherIncome'].includes(t.category))
      .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount)).slice(0, 40)
    return result({ month: monthTitle(month), count: items.length, operations: items.map(t => this.describe(t)) }, [`Непонятных операций в ${monthTitle(month).toLowerCase()}: ${items.length}`], items)
  }

  private propose(args: Args): ToolResult {
    let accepted = 0
    for (const item of Array.isArray(args.items) ? args.items as Args[] : []) {
      const id = this.refs[Number(/^op(\d+)$/.exec(String(item?.id))?.[1]) - 1], t = id && this.data.transactions.find(x => x.id === id), c = findCategory(item?.category)
      // Расход нельзя отнести к доходной категории и наоборот
      if (!t || !c || c === t.category || isInternal(c) || (t.amount < 0) !== isExpense(c)) continue
      this.proposals = [...this.proposals.filter(p => p.transactionID !== t.id), { transactionID: t.id, category: c, reason: String(item.reason ?? '').trim() }]
      accepted++
    }
    return result({ accepted, note: 'Предложения показаны пользователю, он подтвердит сам.' })
  }

  private savings(): ToolResult {
    const all = this.data.transactions, months = lastThreeMonths({ ...this.data, month: startOfMonth(clock.now()) }).filter(s => s.expenses > 0), n = Math.max(months.length, 1)
    const income = sum(months, s => s.income) / n, expenses = sum(months, s => s.expenses) / n
    const wants = [...groupBy(months.flatMap(s => s.byCategory).filter(c => CATEGORY[c.category].group === 'wants'), c => c.category)]
      .map(([c, list]) => ({ title: CATEGORY[c].title, amount: sum(list, x => x.amount) / n })).sort((a, b) => b.amount - a.amount)
    const subs = subscriptions(all), subsTotal = sum(subs, s => s.amount)
    const small = all.filter(t => clock.now() - t.date < 90 * DAY && isSpending(t) && t.amount >= -500), smallSum = -sum(small, t => t.amount)
    return result({ months_counted: months.length, average_income: rub(income), average_expenses: rub(expenses),
      wants_categories: wants.slice(0, 6).map(w => ({ category: w.title, average_per_month: rub(w.amount) })),
      subscriptions: subs.map(s => ({ name: mask(s.name), per_month: rub(s.amount) })), subscriptions_total_per_month: rub(subsTotal), subscriptions_total_per_year: rub(subsTotal * 12),
      recurring_payments: this.data.recurring.map(p => ({ title: mask(p.title), per_month: rub(monthly(p)) })),
      small_purchases_90_days: { count: small.length, total: rub(smallSum) },
      savings_plan_per_month: rub(this.data.incomePlan.savings), goals_need_per_month: rub(goalsMonthly(this.data)), rule_50_30_20_percent: [50, 30, 20] },
    [`Средний доход за ${months.length} мес.: ${money(income)}, расход: ${money(expenses)}`,
      `${count(subs.length, 'подписка или регулярное списание', 'подписки или регулярных списания', 'подписок и регулярных списаний')} — ${money(subsTotal)} в месяц`,
      `Мелкие покупки до 500 ₽ за 3 месяца: ${small.length} на ${money(smallSum)}`,
      ...wants.slice(0, 3).map(w => `${w.title}: в среднем ${money(w.amount)} в месяц`)])
  }

  private expenses(r: Range, category: unknown) {
    const c = findCategory(category)
    return this.data.transactions.filter(t => inRange(t.date, r) && isExpense(t.category) && (!c || t.category === c))
  }
  private month(v: unknown) { const t = typeof v === 'string' ? fromIsoDay(v + '-01') : undefined; return t ?? this.data.month }
  private describe(t: Transaction): Record<string, Json> {
    let n = this.refs.indexOf(t.id)
    if (n < 0) n = this.refs.push(t.id) - 1
    return { id: `op${n + 1}`, date: isoDay(t.date), title: mask(t.title), amount: rub(t.amount), category: t.category, ...(t.bankCategory && { bank_category: t.bankCategory }) }
  }
}

const badDates = () => result({ error: 'Неверные даты. Нужен формат ГГГГ-ММ-ДД.' })
const operations = (n: number) => count(n, 'операция', 'операции', 'операций')
const limit = (v: unknown, fallback: number, max: number) => Math.min(Math.max(typeof v === 'number' ? Math.trunc(v) : fallback, 1), max)
function findCategory(v: unknown): Category | undefined {
  if (typeof v !== 'string' || !v) return undefined
  return CATEGORIES.find(c => c === v || CATEGORY[c].title.toLowerCase() === v.toLowerCase())
}
/** Даты включительно: «по 31 октября» — это до начала 1 ноября */
function range(from: unknown, to: unknown): Range | undefined {
  const a = typeof from === 'string' ? fromIsoDay(from) : undefined, b = typeof to === 'string' ? fromIsoDay(to) : undefined
  return a !== undefined && b !== undefined && a <= b ? { from: a, to: addDays(b, 1) } : undefined
}
const period = (r: Range) => `${isoDay(r.from)} — ${isoDay(addDays(r.to, -1))}`
/** «за 1–5 ноября 2026 г.», «за 28 октября — 3 ноября 2026 г.» */
function human(r: Range): string {
  const last = addDays(r.to, -1), end = `${day(last)} ${new Date(last).getFullYear()}\u202Fг.`
  if (last === r.from) return `за ${end}`
  return isoMonth(r.from) === isoMonth(last) ? `за ${dayOfMonth(r.from)}–${end}` : `за ${day(r.from)} — ${end}`
}
