import type { ParseResult, ParsedRow } from './types'

export class StatementError extends Error {}
const unknownFormat = () => new StatementError('Формат выписки не распознан. Подходят справка о движении средств Т-Банка (PDF или CSV) и выписка Сбера (PDF).')
export const emptyStatement = () => new StatementError('В выписке не найдено ни одной операции.')

// MARK: Числа и даты
export function parseAmount(raw: string): number | undefined {
  const s = raw.replace(/[\u00A0\u202F ₽]/g, '').replaceAll('RUB', '').replaceAll('руб.', '').replaceAll('−', '-').replaceAll(',', '.').replace(/^\+/, '')
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : undefined
}

const moscow = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Moscow', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' })
/** Время в выписках — московское, где бы ни был человек */
function fromMoscow(y: number, mo: number, d: number, h: number, mi: number, s: number): number | undefined {
  if (mo < 1 || mo > 12 || h > 23 || mi > 59 || s > 59) return undefined
  const local = Date.UTC(y, mo - 1, d, h, mi, s)
  if (new Date(local).getUTCDate() !== d) return undefined
  const p = Object.fromEntries(moscow.formatToParts(local).map(x => [x.type, Number(x.value)]))
  return local - (Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!) - local)
}
export function parseDate(raw: string): number | undefined {
  const s = raw.trim()
  let m = /^(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s)
  if (m) return m[3]!.length === 2 && m[4] ? undefined
    : fromMoscow(+m[3]! + (m[3]!.length === 2 ? 2000 : 0), +m[2]!, +m[1]!, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2}):(\d{2}))?$/.exec(s)
  return m ? fromMoscow(+m[1]!, +m[2]!, +m[3]!, +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0)) : undefined
}

// MARK: CSV (Т-Банк и любой банк с понятными заголовками)
/** Т-Банк отдаёт CSV в Windows-1251, остальные — чаще в UTF-8 */
export function decodeText(data: Uint8Array): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data) } catch { return new TextDecoder('windows-1251').decode(data) }
}
export function splitCSV(line: string, delimiter: string): string[] {
  const cells: string[] = []
  let cell = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]!
    if (c === '"') { if (quoted && line[i + 1] === '"') { cell += '"'; i++ } else quoted = !quoted }
    else if (c === delimiter && !quoted) { cells.push(cell); cell = '' }
    else cell += c
  }
  return [...cells, cell]
}
export function parseCSV(text: string): ParseResult {
  const lines = text.replaceAll('\uFEFF', '').split(/\r\n|[\n\r\u0085\u2028\u2029]/).filter(l => l.trim())
  const top = lines.findIndex(l => { const s = l.toLowerCase(); return s.includes('дата') && s.includes('сумма') })
  if (top < 0) throw unknownFormat()
  const head = lines[top]!, delimiter = head.split(';').length >= head.split(',').length ? ';' : ','
  const header = splitCSV(head, delimiter).map(h => h.toLowerCase().trim())
  const column = (...names: string[]) => {
    for (const n of names) { const i = header.indexOf(n); if (i >= 0) return i }
    for (const n of names) { const i = header.findIndex(h => h.includes(n)); if (i >= 0) return i }
    return -1
  }
  const date = column('дата операции', 'дата и время операции', 'дата'), amount = column('сумма платежа', 'сумма в валюте счета', 'сумма операции', 'сумма')
  if (date < 0 || amount < 0) throw unknownFormat()
  const currency = column('валюта платежа', 'валюта'), status = column('статус'), category = column('категория'), mcc = column('mcc')
  const title = column('описание', 'назначение', 'контрагент', 'получатель'), card = column('номер карты', 'карта')
  const isTBank = ['mcc', 'кэшбэк', 'дата платежа'].every(w => header.join('|').includes(w))
  const rows: ParsedRow[] = []
  let skipped = 0
  for (const line of lines.slice(top + 1)) {
    const cells = splitCSV(line, delimiter), cell = (i: number) => (cells[i] ?? '').trim()
    if (cell(status).toUpperCase() === 'FAILED') continue
    const when = parseDate(cell(date)), value = parseAmount(cell(amount))
    if (when === undefined || value === undefined) { skipped++; continue }
    rows.push({ date: when, amount: value, currency: cell(currency) || 'RUB', card: cell(card), title: cell(title) || cell(category), bankCategory: cell(category), mcc: cell(mcc) })
  }
  return { bank: isTBank ? 'tbank' : 'other', rows, skipped }
}

// MARK: PDF по координатам
/** Кусок текста на странице: x — левый край, y — середина строки (ось вверх) */
export interface Fragment { text: string; x: number; y: number }
interface Line { text: string; y: number }

/** Колонки таблицы лежат в PDF вперемешку: собираем видимые строки — одна высота, слева направо */
export function visualLines(fragments: Fragment[]): Line[] {
  const groups: Fragment[][] = []
  for (const f of [...fragments].sort((a, b) => b.y - a.y)) {
    const last = groups[groups.length - 1]
    if (last && Math.abs(last[0]!.y - f.y) < 2) last.push(f); else groups.push([f])
  }
  return groups.map(g => ({ text: g.sort((a, b) => a.x - b.x).map(f => f.text).join(' '), y: g.reduce((s, f) => s + f.y, 0) / g.length }))
}

const FULL_NAME = /^[А-ЯЁ][а-яё]+ [А-ЯЁ][а-яё]+ [А-ЯЁ][а-яё]+( [А-ЯЁа-яё][а-яё]+)?$/
const GAP = '[ \\u00A0\\u202F]'
const SBER_MONEY = `\\d{1,3}(?:${GAP}\\d{3})*,\\d{2}`
const SBER_ROW = new RegExp(`^(\\d{2}\\.\\d{2}\\.\\d{4})\\s+(\\d{2}:\\d{2})\\s+(?:\\d{6}\\s+)?(.+?)\\s+([+−-]?${SBER_MONEY})(?:\\s+${SBER_MONEY})?\\s*$`)
const SBER_LIKE = /^\d{2}\.\d{2}\.\d{4}\s+\d{2}:\d{2}/
const SBER_DETAIL = /^\d{2}\.\d{2}\.\d{4}\s+(?:\d{6}|[-–—])?\s*(.*)$/
const T_MONEY = `[+−-]?\\s?\\d{1,3}(?:${GAP}\\d{3})*[.,]\\d{2}`
const T_ROW = new RegExp(`^(\\d{2}\\.\\d{2}\\.\\d{4})\\s+\\d{2}\\.\\d{2}\\.\\d{4}\\s+(${T_MONEY})\\s*₽\\s+(${T_MONEY})\\s*₽\\s*(.*?)(?:\\s(\\d{4}))?$`)
const T_TIMES = /^(\d{2}:\d{2})\s+\d{2}:\d{2}\s*(.*)$/

export function parsePages(pages: Fragment[][]): ParseResult {
  // Банк — только по шапке первой страницы: в описаниях встречаются названия других банков
  const first = pages[0] ?? [], head = first.filter(f => f.y > 500).map(f => f.text).join('\n').toLowerCase()
  const lines = pages.map(visualLines), has = (...words: string[]) => words.some(w => head.includes(w))
  let result: ParseResult
  if (has('sberbank', 'сбербанк')) result = parseSber(lines)
  else if (has('тбанк', 'т-банк', 'тинькофф', 'tbank')) result = parseTBank(lines)
  else {
    const sber = parseSber(lines), tbank = parseTBank(lines)
    result = sber.rows.length >= tbank.rows.length ? sber : tbank
    if (!result.rows.length) throw unknownFormat()
  }
  const owner = [...first].sort((a, b) => b.y - a.y).find(f => FULL_NAME.test(f.text))?.text
  return owner ? { ...result, owner } : result
}

/** Сбер: «дата время категория сумма остаток», ниже — «дата код описание» и, может быть, продолжение */
function parseSber(pages: Line[][]): ParseResult {
  const rows: ParsedRow[] = []
  let skipped = 0
  for (const lines of pages) lines.forEach((line, i) => {
    const m = SBER_ROW.exec(line.text)
    if (!m) { if (SBER_LIKE.test(line.text)) skipped++; return }
    const [, d, t, category, raw] = m as unknown as [string, string, string, string, string]
    const date = parseDate(`${d} ${t}`), value = parseAmount(raw)
    if (date === undefined || value === undefined) { skipped++; return }
    const parts: string[] = []
    for (const next of lines.slice(i + 1)) {
      if (line.y - next.y > 40 || SBER_ROW.test(next.text)) break
      parts.push(SBER_DETAIL.exec(next.text)?.[1] ?? next.text)
    }
    const description = parts.join(' ').trim()
    rows.push({ date, currency: 'RUB', mcc: '', bankCategory: category,
      // Списания без знака, зачисления — с «+»
      amount: raw.startsWith('+') ? value : -Math.abs(value),
      card: /\*{2,4}\d{4}/.exec(description)?.[0] ?? '',
      title: description.replace(/\.?\s*Операция по (карте|счету|счёту)\s*\*{2,4}\d{4}/g, '').trim() || category })
  })
  return { bank: 'sber', rows, skipped }
}

/** Т-Банк: «дата дата ±сумма ₽ ±сумма ₽ описание карта», ниже — «время время продолжение» и ещё строки описания */
function parseTBank(pages: Line[][]): ParseResult {
  const rows: ParsedRow[] = []
  let skipped = 0
  for (const lines of pages) lines.forEach((line, i) => {
    const m = T_ROW.exec(line.text)
    if (!m) return
    const parts = [m[4]!]
    let time = '00:00'
    for (const next of lines.slice(i + 1)) {
      if (line.y - next.y > 60 || T_ROW.test(next.text)) break
      const t = T_TIMES.exec(next.text)
      if (t) { time = t[1]!; parts.push(t[2]!) }
      else if (/^\d{2}\.\d{2}\.\d{4}/.test(next.text)) break
      else parts.push(next.text)
    }
    // Сумма в валюте карты — третья колонка; если её нет, берём сумму операции
    const date = parseDate(`${m[1]} ${time}`), amount = parseAmount(m[3]!) ?? parseAmount(m[2]!)
    if (date === undefined || amount === undefined) { skipped++; return }
    rows.push({ date, amount, currency: 'RUB', card: m[5] ? '*' + m[5] : '', title: parts.filter(Boolean).join(' '), bankCategory: '', mcc: '' })
  })
  return { bank: 'tbank', rows, skipped }
}
