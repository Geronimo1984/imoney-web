import type { Category } from './category'
import { isExpense } from './category'
import type { BudgetLimit, Period, PlannedExpense, RecurringPayment, SavingsGoal, Transaction } from './types'
import { type Data, counterparty, forecast, monthStats, steadyPayments, sum } from './analytics'
import { addDays, addMonths, clock, monthsBetween, sameMonth, startOfDay, startOfMonth } from './dates'
import { normalize, uuid } from './text'
import { debtsMonthly } from './debts'

export const PERIODS: Record<Period, { title: string; perMonth: (amount: number) => number; step: (t: number) => number }> = {
  weekly: { title: 'Каждую неделю', perMonth: a => a * 52 / 12, step: t => addDays(t, 7) },
  monthly: { title: 'Каждый месяц', perMonth: a => a, step: t => addMonths(t, 1) },
  quarterly: { title: 'Раз в квартал', perMonth: a => a / 3, step: t => addMonths(t, 3) },
  yearly: { title: 'Раз в год', perMonth: a => a / 12, step: t => addMonths(t, 12) },
}
export const monthly = (p: RecurringPayment) => PERIODS[p.period].perMonth(p.amount)
/** Ближайший платёж начиная с сегодняшнего дня */
export function nextDate(p: RecurringPayment): number {
  const today = startOfDay(clock.now())
  let d = p.startDate
  for (let i = 0; d < today && i < 1000; i++) d = PERIODS[p.period].step(d)
  return d
}
/** Был ли платёж в этом месяце — операция этого получателя на похожую сумму */
export const isRecurringPaid = (p: RecurringPayment, month: number, all: Transaction[]) => !!p.match && all.some(t =>
  t.amount < 0 && sameMonth(t.date, month) && counterparty(t).includes(p.match) && Math.abs(-t.amount - p.amount) <= p.amount * 0.15)

export interface PlanSummary {
  income: number; isExpected: boolean; recurring: number; debts: number; limits: number; savings: number; planned: number
  /** Долговая нагрузка: доля дохода, которая уходит на платежи по кредитам */
  debtLoad: number
  allocated: number; free: number
}
export function planSummary(d: Data): PlanSummary {
  const actual = monthStats(d.transactions, d.month).income
  const income = d.incomePlan.expectedIncome ?? (actual > 0 ? actual : averageIncome(d))
  const recurring = sum(d.recurring, monthly), debts = debtsMonthly(d), limits = sum(d.limits, l => l.amount), savings = d.incomePlan.savings
  const planned = sum(plannedIn(d, d.month), p => p.amount), allocated = recurring + debts + limits + savings + planned
  return { income, isExpected: d.incomePlan.expectedIncome !== undefined, recurring, debts, limits, savings, planned, debtLoad: income > 0 ? debts / income : 0, allocated, free: income - allocated }
}
export const lastThreeMonths = (d: Data) => [1, 2, 3].map(n => monthStats(d.transactions, addMonths(d.month, -n)))
/** Средний доход за последние три месяца с данными */
export function averageIncome(d: Data): number {
  const incomes = lastThreeMonths(d).map(s => s.income).filter(x => x > 0)
  return incomes.length ? sum(incomes, x => x) / incomes.length : 0
}
/** Средние траты в месяц за три прошлых месяца, без отложенного в накопления */
export function averageSpending(d: Data): number {
  const months = lastThreeMonths(d).filter(s => s.expenses > 0), list = months.length ? months : [monthStats(d.transactions, d.month)]
  return sum(list, s => s.expenses - s.byGroup.savings) / list.length
}

/** Похожие на регулярные платежи из выписок, которых ещё нет в списке. Накопления и кредиты — в своих разделах плана */
export function suggestedRecurring(d: Data): RecurringPayment[] {
  const known = new Set(d.recurring.map(p => p.match)), skip: Category[] = ['groceries', 'savings', 'loans']
  return steadyPayments(d.transactions.filter(t => t.amount < 0 && isExpense(t.category) && !skip.includes(t.category)))
    .filter(p => !known.has(p.match))
    .map(({ match, latest }): RecurringPayment => ({ id: uuid(), title: latest.title, amount: -latest.amount, category: latest.category, period: 'monthly', startDate: latest.date, match }))
    .sort((a, b) => b.amount - a.amount)
}

const up = (v: number, step: number) => Math.ceil(Number((v / step).toFixed(9))) * step
export const down = (v: number, step: number) => Math.floor(Number((v / step).toFixed(9))) * step
/** 20% дохода в накопления, лимиты — по средним тратам за три месяца, без категорий, которые уже покрыты
    регулярными платежами. Если не влезает в доход — лимиты ужимаются */
export function suggestedPlan(d: Data): { limits: BudgetLimit[]; savings: number } {
  const plan = planSummary(d), savings = up(plan.income * 0.2, 1000)
  const skip = new Set<Category>([...d.recurring.map(p => p.category), 'loans', 'transfersOut', 'savings'])
  const months = lastThreeMonths(d).filter(s => s.expenses > 0)
  const averages = new Map<Category, number>()
  for (const s of months) for (const c of s.byCategory) if (!skip.has(c.category)) averages.set(c.category, (averages.get(c.category) ?? 0) + c.amount / months.length)
  let limits = [...averages].filter(([, v]) => v >= 1000).map(([category, v]) => ({ category, amount: up(v, 500) })).sort((a, b) => b.amount - a.amount)
  const room = plan.income - plan.recurring - plan.debts - savings, total = sum(limits, l => l.amount)
  if (total > room && room > 0) limits = limits.map(l => ({ ...l, amount: down(l.amount * room / total, 500) })).filter(l => l.amount > 0)
  return { limits: limits.slice(0, 8), savings }
}

/** Оплачен: отмечен вручную или рядом с датой есть трата этой категории на похожую сумму либо получателю с таким же названием */
export function isPlannedPaid(p: PlannedExpense, all: Transaction[]): boolean {
  if (p.done) return true
  const day = startOfDay(p.date), from = addDays(day, -7), to = addDays(day, 8), name = normalize(p.title)
  return all.some(t => t.amount < 0 && t.date >= from && t.date < to
    && ((t.category === p.category && Math.abs(-t.amount - p.amount) <= p.amount * 0.1) || (!!name && counterparty(t).includes(name))))
}
export const plannedIn = (d: Data, month: number) => d.planned.filter(p => sameMonth(p.date, month))
/** Разовые расходы выбранного месяца и позже */
export const upcomingPlanned = (d: Data) => d.planned.filter(p => p.date >= d.month).sort((a, b) => a.date - b.date)
/** Неоплаченные разовые расходы текущего месяца: деньги на них держим, даже если дата уже прошла */
export const plannedReserve = (d: Data) => sum(plannedIn(d, startOfMonth(clock.now())).filter(p => !isPlannedPaid(p, d.transactions)), p => p.amount)
export const monthForecast = (d: Data) => forecast(d.transactions, d.month, plannedReserve(d))

export const goalShare = (g: SavingsGoal) => g.target > 0 ? Math.min(g.saved / g.target, 1) : 0
export const goalLeft = (g: SavingsGoal) => Math.max(g.target - g.saved, 0)
export const goalReached = (g: SavingsGoal) => g.target > 0 && g.saved >= g.target
/** Сколько откладывать в месяц, чтобы успеть к сроку */
export const goalMonthly = (g: SavingsGoal) => g.deadline === undefined || goalReached(g) ? undefined
  : goalLeft(g) / Math.max(monthsBetween(clock.now(), g.deadline), 1)
export const goalsMonthly = (d: Data) => sum(d.goals, g => goalMonthly(g) ?? 0)
