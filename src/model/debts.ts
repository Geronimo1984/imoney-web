import { type Category, type Hue, isExpense } from './category'
import { BANKS, type CreditRole, type Debt, type DebtKind, type Transaction } from './types'
import { type Data, counterparty, groupBy, latestOf, sum } from './analytics'
import { addMonths, clock, daysBetween, monthKey, sameMonth, startOfDay, startOfMonth } from './dates'
import { isKubyshka } from './categorizer'
import { averageIncome, averageSpending, down, planSummary } from './plan'
import { day, monthGenitiveYear, money, roundInt } from './fmt'
import { digits, uuid } from './text'

export const DEBT_KINDS: Record<DebtKind, { title: string; symbol: string; color: Hue }> = {
  loan: { title: 'Кредит', symbol: 'banknote.fill', color: 'red' },
  mortgage: { title: 'Ипотека', symbol: 'house.fill', color: 'teal' },
  carLoan: { title: 'Автокредит', symbol: 'car.fill', color: 'indigo' },
  installment: { title: 'Рассрочка', symbol: 'calendar.badge.clock', color: 'purple' },
  creditCard: { title: 'Кредитная карта', symbol: 'creditcard.fill', color: 'orange' },
  kubyshka: { title: 'Кубышка', symbol: 'rublesign.circle.fill', color: 'yellow' },
  personal: { title: 'Долг человеку', symbol: 'person.2.fill', color: 'gray' },
}
export function creditRoleTitle(role: CreditRole, kubyshka: boolean): string {
  return kubyshka ? { purchase: 'Покупка', repayment: 'Погашение Кубышки', withdrawal: 'Взято из Кубышки' }[role]
    : { purchase: 'Покупка по кредитке', repayment: 'Погашение кредитки', withdrawal: 'Снятие с кредитки' }[role]
}

export const newDebt = (d: Partial<Debt> & Pick<Debt, 'kind' | 'title'>): Debt =>
  ({ id: uuid(), lender: '', principal: 0, balance: 0, monthlyPayment: 0, rate: 0, nextPayment: clock.now(), match: '', ...d })
/** Кредитный лимит: кредитка или Кубышка Т-Банка — лимит, долг и срок без процентов */
export const isCard = (d: Debt) => d.kind === 'creditCard' || d.kind === 'kubyshka'
export const cardKey = (d: Debt) => { const s = digits(d.cardDigits ?? ''); return s.length >= 4 ? s : undefined }
export const available = (d: Debt) => Math.max(d.principal - d.balance, 0)
/** Доля кольца: у кредита — сколько выплачено, у карты — сколько лимита использовано */
export function ringShare(d: Debt): number {
  if (d.principal <= 0) return 0
  const used = Math.min(Math.max(d.balance / d.principal, 0), 1)
  return isCard(d) ? used : 1 - used
}
/** Льготный период ещё идёт */
export const graceActive = (d: Debt) => isCard(d) && d.graceEnds !== undefined && d.balance > 0 && d.graceEnds >= startOfDay(clock.now())
export const monthlyInterest = (d: Debt) => d.rate > 0 ? d.balance * d.rate / 1200 : 0
/** Сколько ещё платежей; undefined — платёж не покрывает проценты */
export function paymentsLeft(d: Debt): number | undefined {
  if (d.balance <= 0) return 0
  if (d.monthlyPayment <= 0) return undefined
  const r = d.rate / 1200
  if (r <= 0) return Math.ceil(d.balance / d.monthlyPayment)
  const x = 1 - r * d.balance / d.monthlyPayment
  return x > 0 ? Math.ceil(-Math.log(x) / Math.log(1 + r)) : undefined
}
export function upcomingPayment(d: Debt): number {
  const today = startOfDay(clock.now())
  let t = d.nextPayment
  for (let i = 0; t < today && i < 600; i++) t = addMonths(t, 1)
  return t
}
export const payoffDate = (d: Debt) => { const n = paymentsLeft(d); return n ? addMonths(upcomingPayment(d), n - 1) : undefined }
/** Сколько ещё уйдёт на проценты сверх остатка долга */
export const interestLeft = (d: Debt) => { const n = paymentsLeft(d); return n === undefined ? 0 : Math.max(d.monthlyPayment * n - d.balance, 0) }
/** Платежи по долгу в выписках */
export function debtPayments(d: Debt, all: Transaction[]): Transaction[] {
  if (d.kind === 'kubyshka' || (isCard(d) && cardKey(d))) return all.filter(t => t.creditDebtID === d.id && t.creditRole === 'repayment')
  return d.match ? all.filter(t => t.amount < 0 && counterparty(t).includes(d.match)) : []
}
export function debtSummary(d: Debt): string {
  if (isCard(d)) return `Долг ${money(d.balance)} из ${money(d.principal)}` + (graceActive(d) ? ` · без процентов до ${day(d.graceEnds!)}` : '')
  const date = payoffDate(d)
  return `Осталось ${money(d.balance)}` + (date ? ` · до ${monthGenitiveYear(date)}` : '')
}
export const isDebtPaid = (d: Debt, month: number, all: Transaction[]) => debtPayments(d, all).some(t => sameMonth(t.date, month))
export const debtsMonthly = (d: Data) => sum(d.debts, x => x.monthlyPayment)
export const debtsTotal = (d: Data) => sum(d.debts, x => x.balance)

const cents = (v: number) => Math.round(v * 100) / 100
/** Платежи, срок которых прошёл, уменьшают остаток. У кредитки долг меняется от покупок — ей только переносим дату */
export function rollDebts(d: Data): boolean {
  const today = startOfDay(clock.now())
  let changed = false
  for (const debt of d.debts) for (let i = 0; debt.nextPayment < today && i < 600; i++) {
    if (!isCard(debt) && debt.balance > 0) debt.balance = Math.max(cents(debt.balance * (1 + debt.rate / 1200) - debt.monthlyPayment), 0)
    debt.nextPayment = addMonths(debt.nextPayment, 1)
    changed = true
  }
  return changed
}

export const isKubyshkaTxn = (t: Transaction) => isKubyshka(counterparty(t), t.bankCategory.toLowerCase())
/** Размечает операции по кредиткам: по самой карте покупки остаются тратами, пополнения и снятия — переводы;
    с других счетов — погашение долга. Если выписка кредитки загружена, покупки уже посчитаны, и погашение — перевод */
export function applyCreditCards(d: Pick<Data, 'transactions' | 'debts'>): void {
  // Сначала снимаем прежнюю разметку — цифры могли измениться или карту удалили
  for (const t of d.transactions) if (t.creditRole) {
    if (t.categoryBeforeCredit && !t.isManual) t.category = t.categoryBeforeCredit
    delete t.creditDebtID; delete t.creditRole; delete t.categoryBeforeCredit
  }
  const kubyshka = d.debts.find(x => x.kind === 'kubyshka')
  if (kubyshka) for (const t of d.transactions) if (isKubyshkaTxn(t)) {
    t.creditDebtID = kubyshka.id
    t.creditRole = t.amount < 0 ? 'repayment' : 'withdrawal'
  }
  for (const card of d.debts) {
    const key = card.kind === 'creditCard' ? cardKey(card) : undefined
    if (!key) continue
    const onCard = (t: Transaction) => key.length === 4 && digits(t.card).endsWith(key)
    // Цифры карты или договора отдельным числом в описании: «на договор 0123456789», «на карту *1234»
    const inText = new RegExp(`(?<!\\d)${key}(?!\\d)`)
    const hasStatement = d.transactions.some(onCard)
    for (const t of d.transactions) {
      if (t.creditRole) continue
      let role: CreditRole, category: Category | undefined
      if (onCard(t)) {
        if (t.amount < 0 && isExpense(t.category) && t.category !== 'transfersOut') role = 'purchase'
        else { role = t.amount > 0 ? 'repayment' : 'withdrawal'; category = 'internalTransfer' }
      } else if (inText.test(t.title + ' ' + t.bankCategory)) {
        // Снятие с кредитки без её выписки уменьшает «Кредиты»: иначе потраченное посчиталось бы ещё раз в погашении
        role = t.amount < 0 ? 'repayment' : 'withdrawal'
        category = hasStatement ? 'internalTransfer' : 'loans'
      } else continue
      t.creditDebtID = card.id
      t.creditRole = role
      if (category && !t.isManual && category !== t.category) { t.categoryBeforeCredit = t.category; t.category = category }
    }
  }
}

/** Операции по карте за месяц. Пополнение видно с двух сторон — если есть зачисления на кредитку, списания с дебетовой не считаем */
export function creditActivity(d: Data, card: Debt, month: number) {
  let items = d.transactions.filter(t => t.creditDebtID === card.id && sameMonth(t.date, month))
  if (items.some(t => t.creditRole === 'repayment' && t.amount > 0)) items = items.filter(t => !(t.creditRole === 'repayment' && t.amount < 0))
  const total = (role: CreditRole) => sum(items.filter(t => t.creditRole === role), t => Math.abs(t.amount))
  return { purchases: total('purchase'), repayments: total('repayment'), items: items.sort((a, b) => b.date - a.date) }
}

/** Похожие на платежи по кредитам операции, которых ещё нет в долгах */
export function suggestedDebts(d: Data): Debt[] {
  const known = new Set(d.debts.map(x => x.match)), result: Debt[] = []
  if (!d.debts.some(x => x.kind === 'kubyshka')) {
    const items = d.transactions.filter(isKubyshkaTxn)
    // Лимит и долг человек укажет сам
    if (items.length) result.push(newDebt({ kind: 'kubyshka', title: 'Кубышка', lender: BANKS[latestOf(items).bank].title, nextPayment: addMonths(startOfMonth(clock.now()), 1) }))
  }
  for (const [name, items] of groupBy(d.transactions.filter(t => t.amount < 0 && t.category === 'loans'), counterparty)) {
    if (!name || known.has(name) || new Set(items.map(t => monthKey(t.date))).size < 2) continue
    const latest = latestOf(items)
    result.push(newDebt({ kind: ['рассрочк', 'долями', 'сплит', 'split'].some(w => name.includes(w)) ? 'installment' : 'loan', title: latest.title,
      lender: BANKS[latest.bank].title, monthlyPayment: -latest.amount, nextPayment: addMonths(latest.date, 1), match: name }))
  }
  return result.sort((a, b) => b.monthlyPayment - a.monthlyPayment)
}

export interface CardAdvice {
  level: 'ok' | 'caution' | 'no'; title: string; text: string
  /** Сколько можно потратить и успеть вернуть до конца льготного периода */
  safeAmount: number
  /** Доход минус средние траты */
  surplus: number
  interest: number
}
/** Можно ли сейчас пользоваться картой. purchase — сумма покупки, 0 — общий совет */
export function cardAdvice(d: Data, card: Debt, purchase = 0): CardAdvice {
  const plan = planSummary(d), avg = averageIncome(d), income = d.incomePlan.expectedIncome ?? (avg > 0 ? avg : plan.income)
  const surplus = income - averageSpending(d)
  const days = card.graceEnds === undefined ? 0 : Math.max(daysBetween(startOfDay(clock.now()), card.graceEnds), 0)
  // Сколько свободных денег накопится до конца льготного периода
  const capacity = Math.max(surplus, 0) * days / 30, need = card.balance + purchase, interest = need * card.rate / 1200
  const active = graceActive(card), until = card.graceEnds === undefined ? '' : day(card.graceEnds)
  const debtName = card.kind === 'kubyshka' ? 'Кубышке' : 'карте'
  const interestText = interest > 0 ? `Начнутся проценты, около ${money(interest)} в месяц.` : 'После срока начнутся проценты — точные условия в приложении банка.'
  const advice = (level: CardAdvice['level'], title: string, text: string): CardAdvice =>
    ({ level, title, text, surplus, interest, safeAmount: active ? down(Math.min(available(card), Math.max(capacity - card.balance, 0)), 500) : 0 })

  if (need <= 0) return advice('ok', `Долга по ${debtName} нет`, 'Пользоваться можно. Чтобы не платить проценты, возвращайте всю сумму до конца срока без процентов.')
  if (purchase > available(card)) return advice('no', 'Не хватит лимита', `Доступно ${money(available(card))} из ${money(card.principal)}.`)
  if (surplus <= 0) return advice('no', 'Сейчас не стоит', `В среднем траты больше дохода на ${money(-surplus)} в месяц — вернуть долг по ${debtName} будет не из чего. ${interestText}`)
  if (!active) return advice('no', 'Проценты начисляются сразу', interest > 0
    ? `Срока без процентов сейчас нет: на долг ${money(need)} набежит около ${money(interest)} в месяц. Сначала погасите долг, а потом пользуйтесь заново.`
    : `Срока без процентов сейчас нет. Сначала погасите долг ${money(need)}, а потом пользуйтесь заново.`)
  if (need > capacity) return advice('no', 'Не успеете вернуть без процентов', `До ${until} свободных денег будет около ${money(capacity)}, а вернуть нужно ${money(need)}. ${interestText}`)
  if (need > capacity * 0.6 || plan.debtLoad > 0.5) return advice('caution', 'Можно, но впритык', `Вернуть ${money(need)} до ${until} получится. ` + (plan.debtLoad > 0.5
    ? `Долговая нагрузка уже ${roundInt(plan.debtLoad * 100)}% дохода.`
    : `На погашение до ${until} уйдёт почти весь свободный остаток — на непредвиденные траты почти ничего не останется.`))
  return advice('ok', 'Можно пользоваться', `Погасите ${money(need)} до ${until} — и проценты не начислятся. Свободных денег до этой даты хватает с запасом.`)
}

export type Strategy = 'avalanche' | 'snowball'
export const STRATEGIES: Record<Strategy, { title: string; explanation: string }> = {
  avalanche: { title: 'Лавина', explanation: 'Сначала долг с самой высокой ставкой. Меньше всего переплата по процентам.' },
  snowball: { title: 'Снежный ком', explanation: 'Сначала самый маленький долг. Долги закрываются быстрее по одному — проще не бросить.' },
}
/** closedAfter — через сколько месяцев закроется каждый долг; feasible = false — платежи не покрывают проценты */
export interface PayoffPlan { months: number; interest: number; closedAfter: Record<string, number>; feasible: boolean }
/** Помесячно: проценты, обязательные платежи, а доплата и платежи закрытых долгов идут в выбранный долг */
export function simulatePayoff(debts: Debt[], extra: number, strategy: Strategy): PayoffPlan {
  const items = debts.filter(d => d.balance > 0).map(d => ({ id: d.id, balance: d.balance, rate: d.rate / 1200, payment: d.monthlyPayment }))
  const budget = sum(items, i => i.payment) + extra, closedAfter: Record<string, number> = {}
  let interest = 0, months = 0
  const open = () => items.filter(i => i.balance > 0.5)
  while (open().length && months < 600) {
    months++
    let pool = budget
    for (const i of open()) {
      const charge = i.balance * i.rate, pay = Math.min(i.payment, i.balance + charge)
      interest += charge
      i.balance += charge - pay
      pool -= pay
    }
    while (pool > 0.5) {
      const list = open()
      if (!list.length) break
      const target = list.reduce((a, b) => strategy === 'avalanche' ? (b.rate > a.rate ? b : a) : (b.balance < a.balance ? b : a))
      const pay = Math.min(pool, target.balance)
      target.balance -= pay
      pool -= pay
    }
    for (const i of items) if (i.balance <= 0.5) closedAfter[i.id] ??= months
  }
  return { months, interest: Math.round(interest), closedAfter, feasible: !open().length }
}

