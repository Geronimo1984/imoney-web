import { CATEGORY } from './category'
import { BANKS, type State, emptyState } from './types'
import { DEBT_KINDS } from './debts'
import { PERIODS } from './plan'
import { uuid } from './text'

// Файл копии — тот же, что пишет iOS (kaplya.json): даты в секундах от 1 января 2001 года, суммы числами
const EPOCH = 978_307_200_000
const DATES: Record<keyof State, string[]> = {
  transactions: ['date'], rules: [], imports: ['date'], recurring: ['startDate'], planned: ['date'], limits: [], incomePlan: [],
  debts: ['nextPayment', 'graceEnds'], goals: ['deadline'],
}
const LISTS = (Object.keys(DATES) as (keyof State)[]).filter(k => k !== 'incomePlan')

type Row = Record<string, unknown>
const convert = (rows: unknown[], fields: string[], f: (v: number) => number) => rows.map(r => {
  const row = { ...(r as Row) }
  for (const k of fields) if (typeof row[k] === 'number') row[k] = f(row[k])
  return row
})

export function encodeState(state: State): Row {
  const out: Row = { incomePlan: state.incomePlan }
  for (const k of LISTS) out[k] = convert(state[k] as unknown[], DATES[k], ms => (ms - EPOCH) / 1000)
  return out
}

export class BackupError extends Error {}
const str = (v: unknown) => typeof v === 'string', num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const known = (table: object) => (v: unknown) => str(v) && Object.hasOwn(table, v as string)
const optional = (check: (v: unknown) => boolean) => (v: unknown) => v === undefined || check(v)
/** Обязательные поля: без них расчёты сломаются */
const SHAPE: Partial<Record<keyof State, Record<string, (v: unknown) => boolean>>> = {
  transactions: { date: num, amount: num, title: str, bank: known(BANKS), category: known(CATEGORY), categoryBeforeCredit: optional(known(CATEGORY)) },
  rules: { match: str, category: known(CATEGORY) },
  imports: { date: num, fileName: str, bank: known(BANKS) },
  recurring: { title: str, amount: num, category: known(CATEGORY), startDate: num, period: known(PERIODS) },
  planned: { title: str, amount: num, category: known(CATEGORY), date: num },
  limits: { category: known(CATEGORY), amount: num },
  debts: { kind: known(DEBT_KINDS), title: str, principal: num, balance: num, monthlyPayment: num, nextPayment: num },
  goals: { title: str, target: num },
}
const DEFAULTS: Partial<Record<keyof State, () => Row>> = {
  transactions: () => ({ id: uuid(), currency: 'RUB', card: '', bankCategory: '', mcc: '', isManual: false, fingerprint: '' }),
  rules: () => ({ id: uuid() }), imports: () => ({ id: uuid(), added: 0, duplicates: 0, internalFound: 0 }),
  recurring: () => ({ id: uuid(), match: '' }), planned: () => ({ id: uuid(), done: false }),
  debts: () => ({ id: uuid(), lender: '', rate: 0, match: '' }), goals: () => ({ id: uuid(), symbol: 'star.fill', saved: 0, colorIndex: 0 }),
}

/** Читает файл копии и проверяет его: чужой или испорченный файл не должен заменить данные */
export function decodeState(json: unknown): State {
  const foreign = () => new BackupError('Это не копия iMoney. Выберите файл, который сохранило приложение.')
  if (typeof json !== 'object' || json === null || !Array.isArray((json as Row).transactions)) throw foreign()
  const source = json as Row, state = emptyState()
  for (const k of LISTS) {
    const rows = source[k] ?? []
    if (!Array.isArray(rows)) throw foreign()
    for (const r of rows) {
      if (typeof r !== 'object' || r === null) throw foreign()
      for (const [field, check] of Object.entries(SHAPE[k]!)) if (!check((r as Row)[field] ?? undefined))
        throw new BackupError(`Копия повреждена: раздел «${k}», поле «${field}». Данные в приложении не изменены.`)
    }
    const clean = rows.map(r => ({ ...DEFAULTS[k]?.(), ...Object.fromEntries(Object.entries(r as Row).filter(([, v]) => v !== null)) }))
    ;(state as unknown as Record<string, unknown>)[k] = convert(clean, DATES[k], s => Math.round(s * 1000 + EPOCH))
  }
  const plan = (source.incomePlan ?? {}) as Row
  state.incomePlan = { savings: num(plan.savings) ? plan.savings as number : 0 }
  if (num(plan.expectedIncome)) state.incomePlan.expectedIncome = plan.expectedIncome as number
  return state
}
