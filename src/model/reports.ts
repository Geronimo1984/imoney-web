import type { Category } from './category'
import type { Bank, Transaction } from './types'
import { type CategoryTotal, type Data, type Range, counterparty, inMonth, inRange, isCurrent, isSpending, monthStats, spentOn, sum } from './analytics'
import { addMonths, clock, dayOfMonth, daysInMonth, sameMonth, yearOf } from './dates'

// MARK: Итоги месяца
export interface Recap {
  month: number; income: number; expenses: number; saved: number; debtPaid: number; topCategory?: CategoryTotal
  /** Категория, где траты сильнее всего снизились к прошлому месяцу */
  bestCut?: { category: Category; amount: number }
  daysWithoutSpending: number; operations: number
  /** Доход минус траты; отложенное в накопления тратой не считается */
  balance: number
}
export function recap(d: Data, month: number): Recap {
  const s = monthStats(d.transactions, month), today = isCurrent(month) ? dayOfMonth(clock.now()) : undefined
  // Месяц ещё идёт — сравниваем с тем же числом дней прошлого месяца
  const prev = monthStats(d.transactions, addMonths(month, -1), today)
  let bestCut: Recap['bestCut']
  for (const c of prev.byCategory) {
    const amount = c.amount - spentOn(s, c.category)
    if (c.category !== 'transfersOut' && amount > 500 && amount > (bestCut?.amount ?? 0)) bestCut = { category: c.category, amount }
  }
  const items = inMonth(d.transactions, month), spendDays = new Set(items.filter(isSpending).map(t => dayOfMonth(t.date))).size
  const saved = spentOn(s, 'savings')
  return { month, income: s.income, expenses: s.expenses, saved, debtPaid: spentOn(s, 'loans'), topCategory: s.byCategory.find(c => c.category !== 'transfersOut'),
    bestCut, daysWithoutSpending: Math.max((today ?? daysInMonth(month)) - spendDays, 0), operations: items.length, balance: s.income - (s.expenses - saved) }
}

// MARK: Кэшбэк по факту
export type CashbackKind = 'cashback' | 'interest'
export const CASHBACK: Record<CashbackKind, { title: string; symbol: string }> = {
  cashback: { title: 'Кэшбэк и бонусы', symbol: 'arrow.uturn.backward.circle.fill' },
  interest: { title: 'Проценты на остаток', symbol: 'percent' },
}
/** Проценты по вкладу узнаём по названию, остальное — кэшбэк */
export const cashbackKind = (t: Transaction): CashbackKind =>
  ['процент', 'капитализац', 'вклад', 'накопит'].some(w => (t.title + ' ' + t.bankCategory).toLowerCase().includes(w)) ? 'interest' : 'cashback'
const isCashback = (t: Transaction) => t.category === 'cashback' && t.amount > 0
export const cashbackTotal = (d: Data, r: Range) => sum(d.transactions.filter(t => isCashback(t) && inRange(t.date, r)), t => t.amount)
export interface CashbackMonth { month: number; byKind: Record<CashbackKind, number>; total: number }
export function cashbackReport(d: Data) {
  const all = d.transactions.filter(isCashback)
  const of = (month: number): CashbackMonth & { items: Transaction[] } => {
    const items = all.filter(t => sameMonth(t.date, month)).sort((a, b) => b.date - a.date), byKind = { cashback: 0, interest: 0 }
    for (const t of items) byKind[cashbackKind(t)] += t.amount
    return { month, byKind, total: byKind.cashback + byKind.interest, items }
  }
  const history = Array.from({ length: 12 }, (_, i) => of(addMonths(d.month, -i))), month = history[0]!
  while (history.length && history[history.length - 1]!.total === 0) history.pop()
  const byBank = new Map<Bank, number>()
  for (const t of month.items) byBank.set(t.bank, (byBank.get(t.bank) ?? 0) + t.amount)
  return { month, history, yearTotal: sum(history, m => m.total), transactions: month.items,
    byBank: [...byBank].map(([bank, amount]) => ({ bank, amount })).sort((a, b) => b.amount - a.amount) }
}

// MARK: Налоговый вычет
export type TaxKind = 'treatment' | 'medicine' | 'education' | 'kidsEducation' | 'fitness' | 'mortgage'
export const TAX: Record<TaxKind, { title: string; symbol: string; document: string }> = {
  treatment: { title: 'Лечение', symbol: 'cross.case.fill', document: 'Справка об оплате медицинских услуг для налоговой — в клинике' },
  medicine: { title: 'Лекарства', symbol: 'pills.fill', document: 'Рецепт врача с отметкой «Для налоговой» и чеки аптеки' },
  education: { title: 'Своё обучение', symbol: 'graduationcap.fill', document: 'Договор с учебным заведением, копия лицензии, справка об оплате' },
  kidsEducation: { title: 'Обучение детей', symbol: 'figure.and.child.holdinghands', document: 'Договор и справка об оплате; ребёнку до 24 лет, очное обучение' },
  fitness: { title: 'Спорт и фитнес', symbol: 'figure.run', document: 'Справка об оплате спортивных услуг — организация должна быть в списке Минспорта' },
  mortgage: { title: 'Проценты по ипотеке', symbol: 'house.fill', document: 'Справка банка об уплаченных процентах и договор ипотеки' },
}
/** Лимиты НК РФ (ст. 219, 220) с 2024 года */
export const TAX_LIMITS = { social: 150_000, kids: 110_000, mortgage: 3_000_000 }
function taxKind(t: Transaction): TaxKind | undefined {
  const name = counterparty(t), has = (...words: string[]) => words.some(w => name.includes(w))
  switch (t.category) {
    case 'health': return has('аптек', 'apteka', 'ригла', 'горздрав', 'еаптека', 'здравсити', '36 6') ? 'medicine' : 'treatment'
    case 'education': return has('детск', 'школ', 'сад', 'kids') ? 'kidsEducation' : 'education'
    case 'kids': return has('школ', 'сад', 'кружок', 'секци') ? 'kidsEducation' : undefined
    default: return has('фитнес', 'fitness', 'спортклуб', 'бассейн', 'спортлайф', 'world class', 'x fit') ? 'fitness' : undefined
  }
}
export const taxYears = (d: Data) => [...new Set(d.transactions.map(t => yearOf(t.date)))].sort((a, b) => b - a)
/** Год выбранного месяца, а если за него операций нет — последний с операциями */
export const taxYear = (d: Data, month: number) => { const y = yearOf(month), years = taxYears(d); return years.includes(y) ? y : years[0] ?? y }
export interface TaxGroup { kind: TaxKind; transactions: Transaction[]; amount: number }
export function taxReport(d: Data, year: number) {
  const items = d.transactions.filter(t => yearOf(t.date) === year), now = new Date(clock.now())
  // Ипотека: проценты этого года — оценка по остатку и ставке
  const months = year === now.getFullYear() ? now.getMonth() + 1 : 12
  const groups: TaxGroup[] = (Object.keys(TAX) as TaxKind[]).flatMap((kind): TaxGroup[] => {
    if (kind === 'mortgage') return d.debts.filter(x => x.kind === 'mortgage' && x.rate > 0).map(x => ({ kind, transactions: [], amount: x.balance * x.rate / 1200 * months }))
    const transactions = items.filter(t => t.amount < 0 && taxKind(t) === kind).sort((a, b) => b.date - a.date)
    return transactions.length ? [{ kind, transactions, amount: -sum(transactions, t => t.amount) }] : []
  })
  const total = (...kinds: TaxKind[]) => sum(groups.filter(g => kinds.includes(g.kind)), g => g.amount)
  const eligible = Math.min(total('treatment', 'medicine', 'education', 'fitness'), TAX_LIMITS.social)
    + Math.min(total('kidsEducation'), TAX_LIMITS.kids) + Math.min(total('mortgage'), TAX_LIMITS.mortgage)
  // Зарплата в выписке уже без налога: налог = чистая / 0,87 × 0,13. Зарплаты нет — налог неизвестен, не ограничиваем
  const taxPaid = sum(items.filter(t => t.category === 'salary'), t => t.amount) / 0.87 * 0.13
  return { year, groups, eligible, taxPaid, refund: taxPaid > 0 ? Math.min(eligible * 0.13, taxPaid) : eligible * 0.13 }
}
