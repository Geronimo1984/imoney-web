import type { Category } from './category'

export type Bank = 'tbank' | 'sber' | 'other'
export const BANKS: Record<Bank, { title: string; short: string }> = {
  tbank: { title: 'Т-Банк', short: 'Т' }, sber: { title: 'Сбер', short: 'С' }, other: { title: 'Другой банк', short: 'Б' },
}
export type CreditRole = 'purchase' | 'repayment' | 'withdrawal'

/** Поля — как в файле iOS (kaplya.json); даты в памяти — миллисекунды, в файле — секунды от 2001 года.
    Сумма со знаком: минус — списание, плюс — зачисление */
export interface Transaction {
  id: string; date: number; amount: number; currency: string; bank: Bank; card: string
  title: string; bankCategory: string; mcc: string; category: Category
  /** Категорию выбрал человек — правила и автоопределение её не трогают */
  isManual: boolean
  /** Отпечаток для поиска дублей при повторной загрузке */
  fingerprint: string
  importID?: string
  creditDebtID?: string; creditRole?: CreditRole
  /** Категория до разметки по кредитке — чтобы вернуть её, если карту удалят */
  categoryBeforeCredit?: Category
}
export interface CategoryRule { id: string; match: string; category: Category }
export interface ImportRecord { id: string; date: number; fileName: string; bank: Bank; added: number; duplicates: number; internalFound: number }
export type Period = 'weekly' | 'monthly' | 'quarterly' | 'yearly'
export interface RecurringPayment { id: string; title: string; amount: number; category: Category; period: Period; startDate: number; match: string }
export interface PlannedExpense { id: string; title: string; amount: number; category: Category; date: number; done: boolean }
export interface BudgetLimit { category: Category; amount: number }
export interface IncomePlan { expectedIncome?: number; savings: number }
export type DebtKind = 'loan' | 'mortgage' | 'carLoan' | 'installment' | 'creditCard' | 'kubyshka' | 'personal'
export interface Debt {
  id: string; kind: DebtKind; title: string; lender: string
  /** Сколько взято изначально; у кредитки — лимит */
  principal: number
  balance: number; monthlyPayment: number; rate: number; nextPayment: number; match: string
  graceEnds?: number; cardDigits?: string
}
export interface SavingsGoal { id: string; title: string; symbol: string; target: number; saved: number; deadline?: number; colorIndex: number }

export interface State {
  transactions: Transaction[]; rules: CategoryRule[]; imports: ImportRecord[]
  recurring: RecurringPayment[]; planned: PlannedExpense[]; limits: BudgetLimit[]
  incomePlan: IncomePlan; debts: Debt[]; goals: SavingsGoal[]
}
export const emptyState = (): State => ({
  transactions: [], rules: [], imports: [], recurring: [], planned: [], limits: [], incomePlan: { savings: 0 }, debts: [], goals: [],
})

/** Строка выписки до категоризации */
export interface ParsedRow { date: number; amount: number; currency: string; card: string; title: string; bankCategory: string; mcc: string }
export interface ParseResult { bank: Bank; rows: ParsedRow[]; skipped: number; owner?: string }
