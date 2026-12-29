import { useState } from 'preact/hooks'
import { BackupError, decodeState, encodeState } from '../model/backup'
import { clock, isoDay } from '../model/dates'
import { count, day, dayYear, plural } from '../model/fmt'
import { parseStatement } from '../model/pdf'
import { settings } from '../model/storage'
import type { ImportRecord, State } from '../model/types'
import { look, redraw, store } from './app'
import { Icon } from './icons'
import { Done, Num, Page, Row, Section, hue } from './kit'
import { nav, overlay } from './nav'

// MARK: Загрузка выписок
export interface Outcome { records: ImportRecord[]; errors: [name: string, message: string][] }
export const work = { busy: false, outcome: undefined as Outcome | undefined }

/** Файлы разбираются прямо в браузере и никуда не отправляются */
export async function importFiles(files: File[], show = showOutcome) {
  if (!files.length || work.busy) return
  const copy = files.find(f => /\.json$/i.test(f.name))
  if (copy) return restore(copy)
  work.busy = true
  redraw()
  const outcome: Outcome = { records: [], errors: [] }
  // Дать экрану показать ожидание до тяжёлого разбора
  await new Promise(r => setTimeout(r, 30))
  for (const f of files) {
    try { outcome.records.push(store.add(await parseStatement(f.name, new Uint8Array(await f.arrayBuffer())), f.name)) }
    catch (e) { console.warn(f.name, e); outcome.errors.push([f.name, e instanceof Error && e.name !== 'TypeError' ? e.message : 'Не получилось прочитать файл.']) }
  }
  work.busy = false
  work.outcome = outcome
  redraw()
  show(outcome)
}
function showOutcome(outcome: Outcome) {
  // В глянцевом итог виден карточкой прямо на вкладке «Выписки»
  if (look.design === 'aqua' && nav.tab === 'imports') return
  nav.sheet(() => <ImportSummary outcome={outcome} />, true)
}
function choose(accept: string, multiple: boolean, then: (files: File[]) => void) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.multiple = multiple
  input.onchange = () => then([...input.files ?? []])
  input.click()
}
export const pickStatements = (show?: (o: Outcome) => void) => choose('.pdf,.csv,.txt,application/pdf,text/csv,text/plain', true, files => void importFiles(files, show))

function ImportSummary({ outcome }: { outcome: Outcome }) {
  const added = outcome.records.reduce((n, r) => n + r.added, 0), ok = !outcome.errors.length
  return <Page title={outcome.records.length ? 'Выписка загружена' : 'Не загружено'} trailing={<Done />}>
    <div class="detail-top"><span class="reveal"><Icon name={ok ? 'checkmark.circle.fill' : 'exclamationmark.triangle.fill'} size={46} color={hue(ok ? 'green' : 'orange')} /></span>
      <b style={{ fontSize: 20 }}>{added ? <Num count value={added} format={v => { const n = Math.round(v); return `Добавлено ${count(n, 'операция', 'операции', 'операций')}` }} /> : 'Новых операций нет'}</b></div>
    <Section>
      {outcome.records.map(r => <Row key={r.id} title={<span class="one-line" style={{ display: 'block' }}>{r.fileName}</span>} value={`+${r.added}`} />)}
      {outcome.errors.map(([name, message]) => <Row key={name} title={name} value={message} />)}
    </Section>
    {outcome.records.length > 0 && <Section><Row red title="Отменить загрузку" onClick={() => nav.close(() => { outcome.records.forEach(r => store.deleteImport(r.id)); work.outcome = undefined; redraw() })} /></Section>}
  </Page>
}

// MARK: Копия данных
export const lastCopy = () => { const t = Number(settings.get('copyAt')); return t ? `Последняя копия — ${dayYear(t)}` : 'Копию ещё не сохраняли.' }

/** Отдаёт файл: на телефоне — через «Поделиться» → «Сохранить в Файлы», на компьютере — скачиванием */
export async function giveFile(file: File, title?: string): Promise<boolean> {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], ...(title && { title }) }); return true } catch (e) { if ((e as Error).name === 'AbortError') return false }
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  return true
}
export async function saveCopy() {
  const file = new File([JSON.stringify(encodeState(store.state))], `imoney-${isoDay(clock.now())}.json`, { type: 'application/json' })
  if (!await giveFile(file)) return
  settings.set('copyAt', String(clock.now()))
  overlay.notify(`Копия сохранена: ${file.name}`)
}
export const loadCopy = () => choose('.json,application/json', false, files => { if (files[0]) void restore(files[0]) })

async function restore(file: File) {
  let state: State
  try { state = decodeState(JSON.parse(await file.text())) }
  catch (e) { return overlay.notify(e instanceof BackupError ? e.message : 'Это не копия iMoney. Ничего не изменено.') }
  const size = count(state.transactions.length, 'операция', 'операции', 'операций')
  const load = () => {
    store.replace(state)
    work.outcome = undefined
    settings.set('onboarded', '1')
    overlay.notify(`Копия загружена: ${size}`)
  }
  if (!store.transactions.length && !store.debts.length && !store.goals.length) return load()
  const last = state.transactions[0] && state.transactions.reduce((a, t) => Math.max(a, t.date), 0)
  overlay.ask(`В копии ${size}${last ? `, последняя — ${day(last)}` : ''}. Все данные в приложении (${store.transactions.length} ${plural(store.transactions.length, 'операция', 'операции', 'операций')}) заменятся на данные из копии.`,
    [{ title: 'Заменить данные копией', destructive: true, run: load }])
}

export const askDeleteAll = () => overlay.ask('Все операции, выписки, план и запомненные получатели будут удалены из этого браузера. Вернуть их можно только из копии.',
  [{ title: 'Сохранить копию в файл', run: () => void saveCopy() }, { title: 'Удалить все данные', destructive: true, run: () => { store.deleteAll(); work.outcome = undefined; redraw() } }])

/** Файлы можно бросить в окно — удобно на компьютере */
export function useDrop() {
  const [over, setOver] = useState(false)
  const files = (e: DragEvent) => [...e.dataTransfer?.types ?? []].includes('Files')
  return { over, handlers: {
    onDragOver: (e: DragEvent) => { if (files(e)) { e.preventDefault(); setOver(true) } },
    onDragLeave: (e: DragEvent) => { if (!e.relatedTarget) setOver(false) },
    onDrop: (e: DragEvent) => { if (!files(e)) return; e.preventDefault(); setOver(false); void importFiles([...e.dataTransfer!.files]) },
  } }
}
