// Разбор выписок: выдуманные примеры, CSV других банков, испорченные файлы
import test from 'node:test'
import assert from 'node:assert/strict'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { example, golden, load } from './load.mjs'

const m = await load('pdf', 'parser', 'store', 'types')
const pages = async data => {
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise, list = []
  for (let n = 1; n <= doc.numPages; n++) list.push(m.joinWords((await (await doc.getPage(n)).getTextContent()).items.filter(i => 'str' in i)))
  return list
}
const rows = r => r.rows.map(x => [x.date / 1000, Math.round(x.amount * 100), x.currency, x.card, x.title, x.bankCategory, x.mcc])
for (const name of ['Пример — выписка Сбера.pdf', 'Пример — справка Т-Банка.pdf', 'Пример — операции Т-Банка.csv']) test(`${name}: те же операции, что в iOS`, async () => {
  const r = name.endsWith('.pdf') ? m.parsePages(await pages(example(name))) : m.parseCSV(m.decodeText(example(name))), e = golden.parsed[name.normalize('NFC')]
  assert.deepEqual([r.bank, r.skipped, r.owner ?? ''], [e.bank, e.skipped, e.owner])
  assert.deepEqual(rows(r), e.rows.map(x => [x[0], Math.round(x[1] * 100), ...x.slice(2)]))
})

const csv = (...lines) => m.parseCSV(lines.join('\r\n'))
test('CSV другого банка: запятые, кавычки, пустые и лишние строки', () => {
  const r = csv('Отчёт за месяц', '', 'Дата,Сумма,Описание', '01.10.2026,"-1 234,50","Кафе ""У дома"", чай"', 'итого,,', '2026-10-02,100,Возврат', '')
  assert.equal(r.bank, 'other')
  assert.equal(r.skipped, 1)
  assert.deepEqual(r.rows.map(x => [x.amount, x.title, x.currency]), [[-1234.5, 'Кафе "У дома", чай', 'RUB'], [100, 'Возврат', 'RUB']])
})
test('CSV: отклонённые банком операции не считаются', () => {
  const r = csv('Дата операции;Дата платежа;Статус;Сумма платежа;Категория;MCC;Описание;Кэшбэк', '01.10.2026 10:00:00;01.10.2026;FAILED;-100,00;Кафе;5812;Кафе;', '01.10.2026 11:00:00;01.10.2026;OK;-200,00;Кафе;5812;Кафе;')
  assert.equal(r.bank, 'tbank')
  assert.deepEqual(r.rows.map(x => x.amount), [-200])
})
test('чужие файлы — понятная ошибка, а не поломка', async () => {
  assert.throws(() => csv('просто текст'), /Формат выписки не распознан/)
  assert.throws(() => m.parsePages([[{ text: 'Меню ресторана', x: 0, y: 700 }]]), /Формат выписки не распознан/)
  await assert.rejects(m.parseStatement('пусто.csv', new TextEncoder().encode('Дата;Сумма\n')), /не найдено ни одной операции/)
})
test('время в выписке — московское, даже если часы в другом поясе; до 2014 года — UTC+4', () => {
  assert.equal(new Date(m.parseDate('26.10.2026 18:47')).toISOString(), '2026-10-26T15:47:00.000Z')
  assert.equal(new Date(m.parseDate('12.06.2013 10:00')).toISOString(), '2013-06-12T06:00:00.000Z')
  assert.equal(m.parseDate('31.02.2026'), undefined)
})
test('повторная загрузка не удваивает, одинаковые покупки в одну минуту различаются', () => {
  const s = new m.Store(), row = { date: m.parseDate('01.10.2026 10:00'), amount: -100, currency: 'RUB', card: '', title: 'Метро', bankCategory: '', mcc: '4111' }
  const file = { bank: 'tbank', rows: [row, { ...row }], skipped: 0 }
  assert.equal(s.add(file, 'a.csv').added, 2)
  const again = s.add(file, 'a.csv')
  assert.deepEqual([again.added, again.duplicates, s.transactions.length], [0, 2, 2])
})
