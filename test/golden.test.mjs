// Сверка с iOS: одни и те же данные — одни и те же числа и тексты
import test from 'node:test'
import assert from 'node:assert/strict'
import { golden, load } from './load.mjs'

const m = await load('analytics', 'plan', 'debts', 'reports', 'store', 'demo', 'backup', 'dates', 'fmt', 'text', 'categorizer', 'parser', 'types', 'ai/tools', 'ai/check')
m.clock.now = () => golden.now

/** Числа — с точностью до копейки, ключи — в любом порядке, null и отсутствие — одно и то же */
function same(actual, expected, path = '') {
  if (typeof expected === 'number') return assert.ok(typeof actual === 'number' && Math.abs(actual - expected) <= 0.006 + Math.abs(expected) * 1e-9, `${path}: ${actual} вместо ${expected}`)
  if (expected === null) return assert.ok(actual === undefined || actual === null, `${path}: ${actual} вместо пустого`)
  if (typeof expected !== 'object') return assert.equal(actual, expected, path)
  assert.equal(typeof actual, 'object', path)
  if (Array.isArray(expected)) assert.equal(actual.length, expected.length, `${path}: длина\n${JSON.stringify(actual)}\n${JSON.stringify(expected)}`)
  for (const k of new Set([...Object.keys(expected), ...Object.keys(actual)])) same(actual[k], expected[k] ?? null, `${path}.${k}`)
}
const ordered = o => o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.keys(o).sort().map(k => [k, ordered(o[k])])) : Array.isArray(o) ? o.map(ordered) : o
const byText = list => [...list].sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1)
const TONE = { warning: 'warning', tip: 'tip', good: 'good' }

function analysis(d) {
  const all = d.transactions, s = m.monthStats(all, d.month), o = { month: d.month }
  o.stats = { income: s.income, expenses: s.expenses, internalVolume: s.internalVolume, internalCount: s.internalCount, byCategory: s.byCategory.map(c => [c.category, c.amount, c.count]),
    byGroup: Object.fromEntries(Object.entries(s.byGroup).filter(([, v]) => v)), byBank: s.byBank }
  for (const k of ['week', 'month', 'year']) {
    const sp = m.span(k, d.month, all)
    o['span_' + k] = [sp.from, sp.to, sp.previous.map(r => [r.from, r.to])]
    o['insights_' + k] = m.insights(all, sp, m.plannedReserve(d)).map(i => [i.title, i.text, i.symbol, TONE[i.tone]])
    o['cashback_' + k] = m.cashbackTotal(d, sp)
  }
  const f = m.monthForecast(d)
  if (f) o.forecast = [f.spent, f.projected, f.daysLeft, f.perDay]
  o.subs = m.subscriptions(all).map(x => [x.name, x.amount, x.category, x.months])
  o.merchants = m.topMerchants(all, d.month).map(x => [x.name, x.amount, x.count])
  const p = m.planSummary(d)
  o.plan = [p.income, p.isExpected, p.recurring, p.debts, p.limits, p.savings, p.planned, p.debtLoad, p.free]
  o.avgIncome = m.averageIncome(d); o.avgSpending = m.averageSpending(d)
  const rec = r => ({ title: r.title, amount: r.amount, category: r.category, match: r.match, next: m.nextDate(r), monthly: m.monthly(r) })
  o.recurring = d.recurring.map(rec); o.suggestedRecurring = m.suggestedRecurring(d).map(rec)
  o.recurringPaid = d.recurring.map(r => m.isRecurringPaid(r, d.month, all))
  const sp = m.suggestedPlan(d); o.suggestedPlan = [sp.limits.map(l => [l.category, l.amount]), sp.savings]
  o.debts = d.debts.map(x => {
    const a = m.creditActivity(d, x, d.month)
    return { title: x.title, left: m.paymentsLeft(x) ?? -1, payoff: m.payoffDate(x), interestLeft: m.interestLeft(x), monthlyInterest: m.monthlyInterest(x), summary: m.debtSummary(x),
      ring: m.ringShare(x), upcoming: m.upcomingPayment(x), paid: m.isDebtPaid(x, d.month, all), payments: m.debtPayments(x, all).length, activity: [a.purchases, a.repayments, a.items.length],
      advice: m.isCard(x) ? [0, 5000, 60000, 500000].map(q => { const v = m.cardAdvice(d, x, q); return [v.level, v.title, v.text, v.safeAmount, v.surplus, v.interest] }) : [] }
  })
  o.suggestedDebts = m.suggestedDebts(d).map(x => [x.kind, x.title, x.lender, x.monthlyPayment, x.nextPayment, x.match])
  o.payoff = ['avalanche', 'snowball'].flatMap(st => [0, 5000, 20000].map(e => { const r = m.simulatePayoff(d.debts, e, st); return [r.months, r.interest, r.feasible, d.debts.map(x => r.closedAfter[x.id] ?? -1)] }))
  o.tax = m.taxYears(d).map(y => { const r = m.taxReport(d, y); return [y, r.eligible, r.refund, r.taxPaid, r.groups.map(g => [g.kind, g.amount, g.transactions.length])] })
  const c = m.cashbackReport(d)
  o.cashbackReport = [c.month.total, c.month.byKind.cashback, c.month.byKind.interest, c.byBank.map(b => [b.bank, b.amount]), c.history.map(h => h.total), c.yearTotal, c.transactions.length]
  const r = m.recap(d, d.month)
  o.recap = [r.income, r.expenses, r.saved, r.debtPaid, r.topCategory?.category ?? '', r.bestCut?.category ?? '', r.bestCut?.amount ?? 0, r.daysWithoutSpending, r.operations, r.balance]
  o.goals = d.goals.map(g => [g.deadline === undefined ? -1 : Math.max(m.monthsBetween(m.clock.now(), g.deadline), 1), m.goalMonthly(g) ?? -1, m.goalShare(g)]); o.goalsNeed = m.goalsMonthly(d)
  o.plannedPaid = d.planned.map(x => m.isPlannedPaid(x, all)); o.reserve = m.plannedReserve(d); o.upcoming = m.upcomingPlanned(d).map(x => x.title)
  return o
}
function compare(d, expected) {
  // iOS считала через несколько секунд после создания демо — у целей это меняет число полных месяцев
  m.clock.now = () => golden.now + 5000
  const actual = analysis(d)
  const tools = new m.FinanceTools(d)
  const top = list => list.map(x => x[1])
  actual.merchants = top(actual.merchants); expected.merchants = top(expected.merchants)
  for (const k of ['subs', 'suggestedRecurring', 'suggestedDebts']) { actual[k] = byText(actual[k]); expected[k] = byText(expected[k]) }
  for (const x of [actual, expected]) x.suggestedPlan[0] = byText(x.suggestedPlan[0])
  const { tools: calls, ...rest } = expected
  for (const k of Object.keys(rest)) same(actual[k], rest[k], k)
  for (const [name, args, json, lines, sources, numbers] of calls) {
    const r = tools.run(name, args)
    // Магазины с равной суммой в iOS встают в случайном порядке — сверяем только суммы
    if (name === 'merchants') { same(r.json.merchants.map(x => x.amount), json.merchants.map(x => x.amount), name); continue }
    if (json.subscriptions) for (const x of [json, r.json]) x.subscriptions = byText(x.subscriptions)
    same(r.json, json, `${name} ${args}`)
    same(r.lines, lines, `${name} строки`)
    assert.equal(r.sources.length, sources, `${name} источники`)
    same(r.numbers.sort((a, b) => a - b), numbers, `${name} числа`)
  }
}
const withMonth = (state, month) => ({ ...state, month })

test('расчёты на демо-данных iOS за три месяца совпадают', () => {
  const state = m.decodeState(golden.demo)
  for (const e of golden.analysis) compare(withMonth(state, e.month), structuredClone(e))
})
test('демо в вебе — те же операции и план, что в iOS', () => {
  m.clock.now = () => golden.now
  const strip = s => { const { imports, ...rest } = m.encodeState(s); return rest }
  const noId = o => JSON.parse(JSON.stringify(o, (k, v) => ['id', 'importID', 'creditDebtID'].includes(k) ? undefined : v))
  // Две подписки по 399 ₽ в iOS встают в случайном порядке, и в план попадает любая из них
  const sort = o => { const c = ordered(noId(o)); c.transactions = byText(c.transactions); c.recurring = byText(c.recurring.filter(r => r.amount !== 399)); return c }
  same(sort(strip(m.demoState())), sort(strip(m.decodeState(golden.demo))), 'демо')
})
test('выписки, загруженные по очереди, дают те же операции, дубли и расчёты', () => {
  const store = new m.Store()
  const imports = []
  for (const [name, p] of Object.entries(golden.parsed).sort(([a], [b]) => a < b ? -1 : 1)) for (let i = 0; i < 2; i++) {
    const rows = p.rows.map(([date, amount, currency, card, title, bankCategory, mcc]) => ({ date: date * 1000, amount: Math.round(amount * 100) / 100, currency, card, title, bankCategory, mcc }))
    const r = store.add({ bank: p.bank, skipped: p.skipped, owner: p.owner || undefined, rows }, name)
    imports.push([r.fileName, r.added, r.duplicates, r.internalFound])
  }
  assert.deepEqual(imports, golden.imports)
  const key = t => [t.fingerprint, t.category]
  assert.deepEqual(byText(store.transactions.map(key)), byText(m.decodeState(golden.imported).transactions.map(key)))
  compare(withMonth(m.decodeState(golden.imported), golden.importedAnalysis.month), structuredClone(golden.importedAnalysis))
})
test('получатели и категории', () => {
  for (const [text, expected] of golden.normalize) assert.equal(m.normalize(text), expected, text)
  for (const [title, bank, mcc, amount, expected] of golden.categorize) assert.equal(m.categorize(title, bank, mcc, amount, []), expected, title)
})
test('даты и суммы из выписок', () => {
  for (const [text, expected] of golden.dates) if (text !== '05.03.26') same(m.parseDate(text), expected === null ? null : expected * 1000, text)
  // В iOS год из двух цифр читается как 26-й год нашей эры — здесь исправлено
  assert.equal(m.parseDate('05.03.26'), m.parseDate('05.03.2026'))
  for (const [text, expected] of golden.amounts) same(m.parseAmount(text), expected, text)
  for (const [i, raw] of ['123.50', '-5000.00', '0.10', '100', '-1234567.89', '7.05'].entries()) assert.equal(String(m.parseAmount(raw)), golden.rawFingerprint[i])
})
test('деньги и даты на экране', () => {
  for (const [v, money, exact, compact] of golden.money) {
    assert.equal(m.exact(v, true), exact, String(v))
    // iOS пишет «-0 ₽», здесь просто «0 ₽»
    if (v === -0.4) continue
    assert.equal(m.money(v), money)
    assert.equal(m.compact(v), compact, String(v))
  }
  for (const [t, ...e] of golden.fmtDates) assert.deepEqual([m.month(t), m.monthGenitiveYear(t), m.monthGenitive(t), m.dayTitle(t), m.dateTime(t), m.day(t), m.monthYear(t), m.dayYear(t), m.monthShortYear(t), m.dayShort(t), `${m.day(t)} в ${m.time(t)}`], e)
})
test('проверка чисел в ответе помощника', () => {
  for (const [text, unknown] of golden.tokens) assert.deepEqual(m.unknownNumbers(text, [1234, 50, 45300, 2_500_000], 'за 7 дней'), unknown, text)
})
