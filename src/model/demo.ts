import type { Bank, ParsedRow, State, Transaction } from './types'
import { emptyState } from './types'
import { addDays, addMonths, clock, daysInMonth, startOfMonth } from './dates'
import { categorize } from './categorizer'
import { fingerprint, linkInternalTransfers } from './store'
import { applyCreditCards, newDebt, suggestedDebts, upcomingPayment } from './debts'
import { nextDate, suggestedPlan, suggestedRecurring } from './plan'
import { uuid } from './text'

// Выдуманные операции за четыре месяца. Генератор тот же, что в iOS, — демо в обеих версиях одинаковое
const TBANK = '00000000-0000-0000-0000-00000000000A', SBER = '00000000-0000-0000-0000-00000000000B'

function demoTransactions(): Transaction[] {
  const now = clock.now(), rows: [Bank, ParsedRow][] = []
  let seed = 42n
  const next = () => { seed = BigInt.asUintN(64, seed * 6364136223846793005n + 1442695040888963407n); return Number(seed >> 33n) / 2 ** 31 }
  const int = (a: number, b: number) => { const n = b - a + 1; return a + Math.trunc(next() * n) % n }
  const pick = (...items: string[]) => items[int(0, items.length - 1)]!
  const add = (bank: Bank, month: number, day: number, amount: number, title: string, bankCategory = '', mcc = '', o: { hour?: number; card?: string } = {}) => {
    const hour = o.hour ?? int(8, 22), minute = int(0, 59), m = new Date(month)
    const date = new Date(m.getFullYear(), m.getMonth(), day, hour, minute).getTime()
    if (date <= now) rows.push([bank, { date, amount, currency: 'RUB', card: o.card ?? (bank === 'tbank' ? '*4417' : '****2058'), title, bankCategory, mcc }])
  }
  const times = (n: number, f: () => void) => { while (n--) f() }

  for (let offset = 3; offset >= 0; offset--) {
    const m = addMonths(startOfMonth(now), -offset), days = daysInMonth(m), current = offset === 0
    const day = () => int(1, days)
    // Доходы — на Сбер
    add('sber', m, 5, 78_000, 'Зачисление заработной платы ООО Ромашка', 'Зарплата', '', { hour: 10 })
    add('sber', m, 20, 57_000, 'Зачисление заработной платы (аванс) ООО Ромашка', 'Зарплата', '', { hour: 10 })
    add('tbank', m, 3, int(900, 1600), 'Кэшбэк за покупки', 'Бонусы')
    add('sber', m, 1, int(250, 450), 'Выплата процентов по накопительному счёту', 'Проценты')
    // Перевод себе со Сбера на Т-Банк — банки видят его как расход и доход
    add('sber', m, 5, -40_000, 'Перевод с карты на карту ТБАНК', 'Перевод с карты', '', { hour: 12 })
    add('tbank', m, 5, 40_000, 'Пополнение. Сбербанк', 'Пополнения', '', { hour: 12 })
    add('sber', m, 20, -25_000, 'Перевод СБП в Т-Банк', 'Перевод СБП', '', { hour: 13 })
    add('tbank', m, 20, 25_000, 'Пополнение через СБП. Сбербанк', 'Пополнения', '', { hour: 13 })
    // Аренда — перевод человеку, банк не знает, что это
    add('sber', m, 1, -35_000, 'Перевод для Ивана П.', 'Перевод с карты', '', { hour: 9 })
    add('sber', m, 12, -6480, 'ЖКУ Москва ЕПД', 'Коммунальные платежи, связь, интернет', '4900')
    add('tbank', m, 7, -650, 'МТС', 'Мобильная связь', '4814')
    add('tbank', m, 15, -890, 'Ростелеком интернет', 'Связь', '4814')
    add('tbank', m, 9, -399, 'YANDEX PLUS', 'Цифровые товары', '5815')
    add('tbank', m, 14, -299, 'APPLE.COM/BILL', 'Цифровые товары', '5818')
    add('tbank', m, 22, -399, 'OKKO', 'Цифровые товары', '5815')
    add('sber', m, 18, -1990, 'Фитнес Спортлайф абонемент', 'Отдых и развлечения', '7997')
    // Ежедневные траты
    times(11, () => add('tbank', m, day(), -int(380, 3200), pick('ПЯТЕРОЧКА', 'ПЕРЕКРЕСТОК', 'ВКУСВИЛЛ', 'MAGNIT MM'), 'Супермаркеты', '5411'))
    times(2, () => add('sber', m, day(), -int(1500, 5200), 'AUCHAN', 'Супермаркеты', '5411'))
    times(current ? 16 : 11, () => add('tbank', m, day(), -int(190, 420), pick('COFIX', 'STARS COFFEE', 'SURF COFFEE'), 'Фастфуд', '5814', { hour: int(8, 11) }))
    times(3, () => add('tbank', m, day(), -int(1800, 4600), pick('Ресторан Хачапури и вино', 'Теремок', 'Суши Make'), 'Рестораны', '5812'))
    // Доставка растёт в текущем месяце — повод для подсказки
    times(current ? 11 : 5, () => add('tbank', m, day(), -int(650, 1900), pick('Яндекс Еда', 'Самокат', 'Кухня на районе'), 'Фастфуд', '5814', { hour: int(19, 23) }))
    times(6, () => add('tbank', m, day(), -int(260, 980), 'Яндекс Такси', 'Такси', '4121'))
    times(5, () => add('tbank', m, day(), -int(62, 130), 'MOSMETRO', 'Местный транспорт', '4111'))
    times(4, () => add('tbank', m, day(), -int(700, 6800), pick('OZON', 'WILDBERRIES'), 'Различные товары', '5399'))
    times(2, () => add('sber', m, day(), -int(350, 2400), 'Аптека Ригла', 'Здоровье и красота', '5912'))
    if (offset === 1) {
      add('sber', m, 11, -8990, 'ZARA', 'Одежда и аксессуары', '5651')
      add('tbank', m, 24, -2800, 'Кинотеатр Формула Кино', 'Кино', '7832')
    }
    if (offset === 2) {
      add('tbank', m, 3, -18_400, 'AEROFLOT', 'Авиабилеты', '4511')
      add('tbank', m, 4, -24_600, 'OSTROVOK.RU', 'Отели', '7011')
    }
    // Переводы людям
    add('sber', m, day(), -int(5, 15) * 100, 'Перевод для Анны С.', 'Перевод СБП')
    add('tbank', m, day(), -3000, 'Перевод Марии К.', 'Переводы')
    add('sber', m, 25, -4500, 'Перевод для Олега Р. Репетитор', 'Перевод с карты')
    add('tbank', m, day(), int(4, 12) * 100, 'Перевод от Дмитрия В.', 'Пополнения')
    if (offset === 1) add('tbank', m, 19, 2390, 'OZON возврат', 'Различные товары', '5399')
    add('sber', m, 28, -5000, 'Погашение кредита по договору', 'Прочие операции')
    add('tbank', m, 10, -10_000, 'Перевод в Копилку', 'Финансы')
    // Кубышка — кредитный лимит на карте: её погашение не трата и не накопления
    add('tbank', m, 12, -2500, 'Погашение Кубышки', 'Финансы')
    // Кредитная карта *7788: покупки по ней и погашение с дебетовой карты
    const card = '*7788'
    add('tbank', m, 6, -int(2500, 6000), 'OZON', 'Различные товары', '5399', { card })
    add('tbank', m, 14, -int(1500, 3500), 'Ресторан Хачапури и вино', 'Рестораны', '5812', { card })
    add('tbank', m, 21, -int(800, 2000), 'ПЯТЕРОЧКА', 'Супермаркеты', '5411', { card })
    add('tbank', m, 25, -8000, 'Внутренний перевод на карту *7788', 'Переводы', '', { hour: 12 })
    add('tbank', m, 25, 8000, 'Пополнение. Внутренний перевод', 'Пополнения', '', { hour: 12, card })
  }
  const seen = new Map<string, number>()
  return rows.map(([bank, row]): Transaction => {
    const base = fingerprint(bank, row), n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return { id: uuid(), ...row, bank, category: categorize(row.title, row.bankCategory, row.mcc, row.amount, []), isManual: false, fingerprint: `${base}#${n}`, importID: bank === 'tbank' ? TBANK : SBER }
  }).sort((a, b) => b.date - a.date)
}

/** Операции и план: регулярные платежи из выписок (кроме двух — их предложит подсказка), долги, лимиты, цели */
export function demoState(): State {
  const now = clock.now(), d = { ...emptyState(), month: startOfMonth(now) }
  d.transactions = demoTransactions()
  linkInternalTransfers(d.transactions)
  const count = (id: string) => d.transactions.filter(t => t.importID === id).length
  d.imports = [
    { id: TBANK, date: now, fileName: 'operations_tbank_demo.csv', bank: 'tbank', added: count(TBANK), duplicates: 0, internalFound: 0 },
    { id: SBER, date: now, fileName: 'Выписка_Сбер_демо.pdf', bank: 'sber', added: count(SBER), duplicates: 0, internalFound: 0 },
  ]
  d.recurring = suggestedRecurring(d).slice(0, -2).map(p =>
    p.match.includes('ивана') ? { ...p, title: 'Аренда квартиры', category: 'housing' as const }
      : p.match.includes('репетитор') ? { ...p, title: 'Репетитор', category: 'education' as const } : p)
    .sort((a, b) => nextDate(a) - nextDate(b))
  d.debts = [
    ...suggestedDebts(d).filter(x => x.kind !== 'kubyshka').map(x => ({ ...x, title: 'Кредит наличными', lender: 'Сбер', principal: 150_000, balance: 86_400, rate: 19.9 })),
    newDebt({ kind: 'installment', title: 'iPhone 16 Pro долями', lender: 'Т-Банк', principal: 119_880, balance: 59_940, monthlyPayment: 9990, nextPayment: addDays(now, 9) }),
    newDebt({ kind: 'carLoan', title: 'Автокредит', lender: 'Т-Банк', principal: 1_100_000, balance: 640_000, monthlyPayment: 24_500, rate: 14.5, nextPayment: addDays(now, 15) }),
    newDebt({ kind: 'creditCard', title: 'Кредитная карта', lender: 'Т-Банк', principal: 150_000, balance: 42_300, monthlyPayment: 2100, rate: 29.9, nextPayment: addDays(now, 12), graceEnds: addDays(now, 18), cardDigits: '7788' }),
    newDebt({ kind: 'kubyshka', title: 'Кубышка', lender: 'Т-Банк', principal: 15_000, balance: 4000, monthlyPayment: 4000, nextPayment: addDays(now, 20), graceEnds: addDays(now, 20) }),
  ].sort((a, b) => upcomingPayment(a) - upcomingPayment(b))
  applyCreditCards(d)
  const plan = suggestedPlan(d)
  d.limits = plan.limits
  d.incomePlan.savings = plan.savings
  d.planned = [
    { id: uuid(), title: 'Подарок маме', amount: 5000, category: 'gifts', date: addDays(now, 6), done: false },
    { id: uuid(), title: 'ОСАГО', amount: 9800, category: 'car', date: addDays(now, 20), done: false },
    { id: uuid(), title: 'Отпуск', amount: 60_000, category: 'travel', date: addDays(now, 45), done: false },
  ]
  d.goals = [
    { id: uuid(), title: 'Подушка безопасности', symbol: 'lifepreserver.fill', target: 300_000, saved: 85_000, deadline: addMonths(now, 12), colorIndex: 1 },
    { id: uuid(), title: 'Отпуск летом', symbol: 'airplane', target: 120_000, saved: 45_000, deadline: addMonths(now, 8), colorIndex: 0 },
  ]
  const { month: _, ...state } = d
  return state
}
