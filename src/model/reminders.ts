import type { Data } from './analytics'
import { monthStats, spentOn } from './analytics'
import { CATEGORY } from './category'
import { clock, daysBetween, isoMonth, startOfDay, startOfMonth } from './dates'
import { count, day, money } from './fmt'
import { graceActive, upcomingPayment } from './debts'
import { isPlannedPaid, nextDate } from './plan'

export interface Reminder { id: string; title: string; body: string }
/** О чём напомнить сегодня. На iPhone это делают уведомления по расписанию, у сайта без сервера их нет —
    показываем при открытии. Срок — те же «за 2 дня», «накануне», «за 3 дня», но видно до самого дня платежа */
export function reminders(d: Data): Reminder[] {
  const today = startOfDay(clock.now()), list: Reminder[] = []
  const due = (date: number, before: number) => { const n = daysBetween(today, startOfDay(date)); return date >= today && n <= before ? n : undefined }
  const when = (n: number) => ['Сегодня', 'Завтра', 'Через 2 дня', 'Через 3 дня'][n]!
  for (const debt of d.debts) {
    if (debt.balance <= 0) continue
    const date = upcomingPayment(debt), n = due(date, 2)
    if (n !== undefined && debt.monthlyPayment > 0) list.push({ id: `debt.${debt.id}.${date}`, title: `${when(n)} платёж: ${debt.title}`, body: `${money(debt.monthlyPayment)} до ${day(date)}.` })
    if (graceActive(debt) && due(debt.graceEnds!, 3) !== undefined) list.push({ id: `grace.${debt.id}.${debt.graceEnds}`, title: 'Льготный период заканчивается',
      body: `Погасите ${money(debt.balance)} по карте «${debt.title}» до ${day(debt.graceEnds!)} — и проценты не начислятся.` })
  }
  for (const p of d.recurring) {
    const date = nextDate(p), n = due(date, 1)
    if (n !== undefined) list.push({ id: `rec.${p.id}.${date}`, title: `${when(n)} платёж: ${p.title}`, body: money(p.amount) })
  }
  for (const p of d.planned) {
    const n = due(p.date, 1)
    if (n !== undefined && !isPlannedPaid(p, d.transactions)) list.push({ id: `planned.${p.id}.${p.date}`, title: `${when(n)} запланировано: ${p.title}`, body: money(p.amount) })
  }
  const month = startOfMonth(clock.now()), s = monthStats(d.transactions, month)
  for (const l of d.limits) {
    const spent = spentOn(s, l.category)
    if (spent > l.amount) list.push({ id: `limit.${isoMonth(month)}.${l.category}`, title: `Лимит превышен: ${CATEGORY[l.category].title}`, body: `${money(spent)} из ${money(l.amount)} за месяц.` })
  }
  return list
}
/** Несколько напоминаний — одной плашкой, чтобы не закрывать экран */
export function digest(list: Reminder[]): Omit<Reminder, 'id'> | undefined {
  const [first, ...rest] = list
  if (!first || !rest.length) return first
  const prefix = 'Лимит превышен: '
  if (list.every(r => r.title.startsWith(prefix))) return { title: `Превышены ${count(list.length, 'лимит', 'лимита', 'лимитов')}`, body: `${list.map(r => r.title.slice(prefix.length)).join(', ')}.` }
  return { title: first.title, body: `${first.body} И ещё ${count(rest.length, 'напоминание', 'напоминания', 'напоминаний')} — в «Плане».` }
}
