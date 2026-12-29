import type { Category } from './category'
import { isInternal } from './category'
import { type Bank, type Debt, type ImportRecord, type ParseResult, type ParsedRow, type PlannedExpense, type RecurringPayment, type SavingsGoal, type State, type Transaction, emptyState } from './types'
import { type Data, counterparty } from './analytics'
import { DAY, addMonths, clock, startOfMonth } from './dates'
import { categorize, isKubyshka, isOwnTransfer, isTransfer } from './categorizer'
import { applyCreditCards, rollDebts, upcomingPayment } from './debts'
import { nextDate, suggestedPlan } from './plan'
import { normalize, uuid } from './text'
import { demoState } from './demo'

export const fingerprint = (bank: Bank, r: ParsedRow) => `${bank}|${Math.trunc(r.date / 60_000)}|${r.amount}|${normalize(r.title)}`

const BANK_NAMES: Record<Bank, string[]> = { tbank: ['тбанк', 'т банк', 'т-банк', 'тинькофф', 'tinkoff', 'tbank'], sber: ['сбер', 'sber'], other: [] }
const mentions = (bank: Bank, t: Transaction) => { const s = (t.title + ' ' + t.bankCategory).toLowerCase(); return BANK_NAMES[bank].some(n => s.includes(n)) }
const LINKABLE: Category[] = ['transfersOut', 'transfersIn', 'otherIncome', 'otherExpense']
/** Ищет пары «ушло из одного банка — пришло в другой» на ту же сумму в пределах трёх дней */
export function linkInternalTransfers(all: Transaction[]): number {
  const candidates = all.filter(t => !t.isManual && LINKABLE.includes(t.category) && (isTransfer(counterparty(t)) || isTransfer(t.bankCategory.toLowerCase())))
  const incoming = candidates.filter(t => t.amount > 0)
  let pairs = 0
  for (const out of candidates) {
    if (out.amount >= 0) continue
    const i = incoming.findIndex(inc => inc.amount === -out.amount && (inc.bank !== out.bank || inc.card !== out.card)
      && Math.abs(inc.date - out.date) <= 3 * DAY
      // Мелкие суммы без упоминания второго банка — скорее совпадение с переводом другу
      && (out.amount <= -5000 || mentions(inc.bank, out) || mentions(out.bank, inc)))
    if (i < 0) continue
    out.category = incoming[i]!.category = 'internalTransfer'
    incoming.splice(i, 1)
    pairs++
  }
  return pairs
}

/** Добавляет строки выписки: дубли отсеиваются по отпечатку */
export function addStatement(d: State, parsed: ParseResult, fileName: string): ImportRecord {
  const importID = uuid(), known = new Set(d.transactions.map(t => t.fingerprint)), seen = new Map<string, number>()
  let added = 0, duplicates = 0
  for (const row of parsed.rows) {
    // Одинаковые покупки в одну минуту различаем порядковым номером в файле
    const base = fingerprint(parsed.bank, row), n = seen.get(base) ?? 0, print = `${base}#${n}`
    seen.set(base, n + 1)
    if (known.has(print)) { duplicates++; continue }
    known.add(print)
    const category = isOwnTransfer(row.title, parsed.owner) ? 'internalTransfer' : categorize(row.title, row.bankCategory, row.mcc, row.amount, d.rules)
    d.transactions.push({ id: uuid(), ...row, bank: parsed.bank, category, isManual: false, fingerprint: print, importID })
    added++
  }
  const internalFound = linkInternalTransfers(d.transactions)
  applyCreditCards(d)
  d.transactions.sort((a, b) => b.date - a.date)
  const record: ImportRecord = { id: importID, date: clock.now(), fileName, bank: parsed.bank, added, duplicates, internalFound }
  d.imports.unshift(record)
  return record
}

/** Раньше Кубышка попадала в «Накопления» — исправляем в старых данных, кроме выбранного вручную или правилом */
export function fixKubyshka(d: State): boolean {
  let changed = false
  for (const t of d.transactions) {
    const name = counterparty(t)
    if (t.isManual || isInternal(t.category) || !isKubyshka(name, t.bankCategory.toLowerCase()) || d.rules.some(r => r.match && name.includes(r.match))) continue
    t.category = 'internalTransfer'
    changed = true
  }
  return changed
}

const put = <T extends { id: string }>(list: T[], item: T) => { const i = list.findIndex(x => x.id === item.id); if (i < 0) list.push(item); else list[i] = item }
const without = <T extends { id: string }>(list: T[], id: string) => list.filter(x => x.id !== id)

/** Данные приложения. После каждой правки — save(): сохранение и перерисовка */
export class Store implements Data {
  transactions: Transaction[] = []; rules: State['rules'] = []; imports: ImportRecord[] = []
  recurring: RecurringPayment[] = []; planned: PlannedExpense[] = []; limits: State['limits'] = []
  incomePlan: State['incomePlan'] = { savings: 0 }; debts: Debt[] = []; goals: SavingsGoal[] = []
  month = startOfMonth(clock.now())
  /** Растёт при каждой правке — по нему кэшируются тяжёлые расчёты */
  changes = 0
  onChange: () => void = () => {}
  onSave: (state: State) => void = () => {}

  get state(): State {
    const { transactions, rules, imports, recurring, planned, limits, incomePlan, debts, goals } = this
    return { transactions, rules, imports, recurring, planned, limits, incomePlan, debts, goals }
  }
  /** Подставляет сохранённые данные; true — при этом что-то поправилось */
  open(state: State): boolean {
    Object.assign(this, state)
    const fixed = fixKubyshka(this), rolled = rollDebts(this)
    this.month = startOfMonth(clock.now())
    const last = this.transactions.reduce((m, t) => Math.max(m, t.date), 0)
    if (last && last < this.month) this.month = startOfMonth(last)
    this.changes++
    return fixed || rolled
  }
  replace(state: State) { this.open(state); this.save() }
  save() { this.changes++; this.onSave(this.state); this.onChange() }

  add(parsed: ParseResult, fileName: string): ImportRecord {
    const record = addStatement(this, parsed, fileName)
    if (record.added) this.month = startOfMonth(parsed.rows.reduce((m, r) => Math.max(m, r.date), 0))
    this.save()
    return record
  }
  setCategory(category: Category, id: string, remember: boolean) {
    const t = this.transactions.find(x => x.id === id)
    if (!t) return
    t.category = category
    t.isManual = true
    if (remember) {
      const match = counterparty(t)
      this.rules = [...this.rules.filter(r => r.match !== match), { id: uuid(), match, category }]
      for (const x of this.transactions) if (!x.isManual && counterparty(x) === match) x.category = category
    }
    this.save()
  }
  deleteRule(id: string) { this.rules = without(this.rules, id); this.save() }
  deleteImport(id: string) { this.transactions = this.transactions.filter(t => t.importID !== id); this.imports = without(this.imports, id); this.save() }
  deleteAll() { this.replace(emptyState()) }
  loadDemo() { this.replace(demoState()) }

  saveRecurring(p: RecurringPayment) { put(this.recurring, p); this.recurring.sort((a, b) => nextDate(a) - nextDate(b)); this.save() }
  deleteRecurring(id: string) { this.recurring = without(this.recurring, id); this.save() }
  setLimit(category: Category, amount?: number) {
    this.limits = this.limits.filter(l => l.category !== category)
    if (amount && amount > 0) this.limits.push({ category, amount })
    this.limits.sort((a, b) => b.amount - a.amount)
    this.save()
  }
  setSavings(amount: number) { this.incomePlan.savings = Math.max(amount, 0); this.save() }
  setExpectedIncome(amount?: number) { if (amount === undefined) delete this.incomePlan.expectedIncome; else this.incomePlan.expectedIncome = amount; this.save() }
  applySuggestedPlan() { const p = suggestedPlan(this); this.limits = p.limits; this.incomePlan.savings = p.savings; this.save() }

  savePlanned(p: PlannedExpense) { put(this.planned, p); this.planned.sort((a, b) => a.date - b.date); this.save() }
  deletePlanned(id: string) { this.planned = without(this.planned, id); this.save() }
  togglePlanned(id: string) { const p = this.planned.find(x => x.id === id); if (p) { p.done = !p.done; this.save() } }

  saveDebt(debt: Debt) { put(this.debts, debt); this.debts.sort((a, b) => upcomingPayment(a) - upcomingPayment(b)); applyCreditCards(this); this.save() }
  deleteDebt(id: string) { this.debts = without(this.debts, id); applyCreditCards(this); this.save() }

  saveGoal(goal: SavingsGoal) { put(this.goals, goal); this.save() }
  deleteGoal(id: string) { this.goals = without(this.goals, id); this.save() }
  contribute(amount: number, id: string) { const g = this.goals.find(x => x.id === id); if (g) { g.saved = Math.max(g.saved + amount, 0); this.save() } }

  get hasPreviousMonth() { return this.transactions.some(t => t.date < this.month) }
  get hasNextMonth() { return addMonths(this.month, 1) <= clock.now() }
  shiftMonth(delta: number) { this.month = addMonths(this.month, delta); this.changes++; this.onChange() }
}
