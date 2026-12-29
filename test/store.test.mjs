// Копия данных, правки и помощник
import test from 'node:test'
import assert from 'node:assert/strict'
import { golden, load } from './load.mjs'

const m = await load('store', 'demo', 'backup', 'dates', 'types', 'debts', 'plan', 'reminders', 'text', 'ai/assistant', 'ai/tools', 'category')
m.clock.now = () => golden.now
const demo = () => { const s = new m.Store(); s.open(m.demoState()); return s }

test('копия: формат файла iOS, туда и обратно без потерь', () => {
  const state = m.decodeState(golden.demo), json = JSON.parse(JSON.stringify(m.encodeState(state)))
  assert.deepEqual(m.decodeState(json), state)
  // Даты в файле — секунды от 2001 года, как пишет iOS
  assert.ok(json.transactions.every((t, i) => Math.abs(t.date - golden.demo.transactions[i].date) < 0.001))
  assert.deepEqual(Object.keys(json).sort(), Object.keys(golden.demo).sort())
  assert.match(m.uuid(), /^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/)
})
test('копия: незнакомые поля будущих версий сохраняются, старые файлы без плана читаются', () => {
  const t = { ...golden.demo.transactions[0], note: 'новое поле' }
  const s = m.decodeState({ transactions: [t] })
  assert.equal(m.encodeState(s).transactions[0].note, 'новое поле')
  assert.deepEqual(s.debts, [])
  assert.equal(s.incomePlan.savings, 0)
})
test('копия: чужой или испорченный файл отклоняется', () => {
  for (const bad of [null, 5, [], {}, { transactions: {} }, { state: 1 }]) assert.throws(() => m.decodeState(bad), /не копия iMoney/)
  assert.throws(() => m.decodeState({ transactions: [{ ...golden.demo.transactions[0], category: 'нет такой' }] }), /повреждена/)
  assert.throws(() => m.decodeState({ transactions: [{ ...golden.demo.transactions[0], amount: 'сто' }] }), /повреждена/)
  assert.throws(() => m.decodeState({ transactions: [], debts: [{ title: 'x' }] }), /повреждена/)
})
test('категория с запоминанием получателя меняет все его операции, кроме выбранных вручную', () => {
  const s = demo(), list = s.transactions.filter(t => t.title.startsWith('Перевод для Анны'))
  s.setCategory('gifts', list[1].id, false)
  s.setCategory('housing', list[0].id, true)
  assert.deepEqual(list.map(t => t.category), ['housing', 'gifts', ...list.slice(2).map(() => 'housing')])
  assert.equal(s.rules.length, 1)
  s.deleteRule(s.rules[0].id)
  assert.equal(s.rules.length, 0)
})
test('кредитка: цифры карты размечают операции, удаление карты возвращает категории', () => {
  const s = demo(), before = s.transactions.map(t => t.category), card = s.debts.find(d => d.kind === 'creditCard')
  assert.ok(s.transactions.some(t => t.creditRole === 'purchase'))
  s.deleteDebt(card.id)
  assert.ok(!s.transactions.some(t => t.creditDebtID === card.id))
  s.saveDebt(card)
  assert.deepEqual(s.transactions.map(t => t.category), before)
})
test('прошедшие платежи по кредиту уменьшают остаток, у кредитки только переносится дата', () => {
  const base = { nextPayment: m.addMonths(golden.now, -2), balance: 10_000, monthlyPayment: 1000, principal: 20_000 }
  const s = new m.Store()
  s.open({ ...m.emptyState(), debts: [m.newDebt({ kind: 'loan', title: 'a', rate: 12, ...base }), m.newDebt({ kind: 'creditCard', title: 'b', ...base })] })
  assert.equal(s.debts[0].balance, 8191) // 10000 → 9100 → 8191
  assert.equal(s.debts[1].balance, 10_000)
  assert.ok(s.debts.every(d => d.nextPayment >= m.startOfDay(golden.now)))
})
test('месяцы: 31 января + месяц = 28 февраля', () => {
  const d = new Date(2027, 0, 31, 12).getTime()
  assert.equal(m.isoDay(m.addMonths(d, 1)), '2027-02-28')
  assert.equal(m.monthsBetween(d, new Date(2027, 2, 30).getTime()), 1)
  assert.equal(m.fromIsoDay('2027-02-30'), undefined)
})
test('цели, лимиты и разовые расходы', () => {
  const s = demo(), g = s.goals[0]
  s.contribute(-1e9, g.id)
  assert.equal(s.goals[0].saved, 0)
  s.setLimit('cafe', 5000); s.setLimit('cafe', undefined)
  assert.ok(!s.limits.some(l => l.category === 'cafe'))
  s.togglePlanned(s.planned[0].id)
  assert.ok(m.isPlannedPaid(s.planned[0], s.transactions))
})
test('напоминания: платёж, льготный период и превышенный лимит', () => {
  const s = new m.Store(), day = n => m.addDays(golden.now, n)
  s.open({ ...m.emptyState(), debts: [m.newDebt({ kind: 'creditCard', title: 'Карта', principal: 9, balance: 5, monthlyPayment: 1, nextPayment: day(2), graceEnds: day(3) }), m.newDebt({ kind: 'loan', title: 'Рано', balance: 5, monthlyPayment: 1, nextPayment: day(3) })],
    planned: [{ id: 'p', title: 'Подарок', amount: 100, category: 'gifts', date: day(1), done: false }], limits: [{ category: 'cafe', amount: 10 }],
    transactions: [{ id: 't', date: golden.now, amount: -11, currency: 'RUB', bank: 'sber', card: '', title: 'Кафе', bankCategory: '', mcc: '', category: 'cafe', isManual: false, fingerprint: '' }] })
  assert.deepEqual(m.reminders(s).map(r => r.title), ['Через 2 дня платёж: Карта', 'Льготный период заканчивается', 'Завтра запланировано: Подарок', 'Лимит превышен: Кафе и рестораны'])
  assert.equal(m.digest([]), undefined)
  assert.match(m.digest(m.reminders(s)).body, /И ещё 3 напоминания/)
  assert.deepEqual(m.digest(['Кафе', 'Такси'].map(t => ({ id: t, title: `Лимит превышен: ${t}`, body: '' }))), { title: 'Превышены 2 лимита', body: 'Кафе, Такси.' })
})
test('цвета восьми категорий в списке не повторяются', () => {
  const list = ['transfersOut', 'groceries', 'marketplace', 'delivery', 'cafe', 'savings', 'housing', 'loans']
  assert.equal(new Set(Object.values(m.distinctColors(list))).size, 8)
})
test('помощник: числа проходят проверку, выдуманные — не показываются', async () => {
  const s = demo()
  const ok = await m.ask('Сколько ушло на кафе?', s, m.mockModel(false, 0))
  assert.equal(ok.check, 'verified')
  assert.match(ok.text, /На кафе и рестораны/)
  const lie = await m.ask('Сколько я потратила?', s, m.mockModel(true, 0))
  assert.deepEqual([lie.check, lie.text], ['facts', ''])
  assert.ok(lie.facts.length)
  const unclear = await m.ask(m.TASKS.unclear.prompt(s.month), s, m.mockModel(false, 0))
  assert.ok(unclear.proposals.length)
  assert.ok(m.offlineAnswer('month', s).facts.length)
})
test('помощник: номера карт и телефонов не уходят наружу, ключ не попадает в копию', () => {
  assert.equal(m.mask('Перевод на 89991234567 *1234'), 'Перевод на •••• *••••')
  const s = demo(), r = new m.FinanceTools(s).run('transactions', JSON.stringify({ from: '2026-01-01', to: '2026-12-31', limit: 30 }))
  assert.ok(!/\*7788/.test(JSON.stringify(r.json)))
  assert.ok(!JSON.stringify(m.encodeState(s.state)).includes('aiKey'))
})
