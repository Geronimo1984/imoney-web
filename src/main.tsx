import './ui/px'
import { render } from 'preact'
import { ai } from './model/ai/assistant'
import { clock, isoDay } from './model/dates'
import { demoState } from './model/demo'
import { digest, reminders } from './model/reminders'
import { loadState, saveState, settings } from './model/storage'
import { Accounts, remindersOn } from './system/accounts'
import { Onboarding } from './system/onboarding'
import { Operations } from './system/operations'
import { Plan } from './system/plan'
import { Summary } from './system/summary'
import * as Aqua from './aqua/screens'
import { look, onRedraw, redraw, store } from './ui/app'
import { useDrop, work } from './ui/files'
import { Icon } from './ui/icons'
import { Overlay, Sheets, TabStacks, nav, overlay } from './ui/nav'
import './style.css'
import './aqua/aqua.css'

const query = new URLSearchParams(location.search), demo = query.has('demo')

const TABS = {
  system: [['summary', 'Сводка', 'chart.bar.xaxis.fill', Summary], ['operations', 'Операции', 'list.bullet.rectangle.fill', Operations], ['plan', 'План', 'list.bullet.clipboard.fill', Plan], ['accounts', 'Счета', 'creditcard.fill', Accounts]],
  aqua: [['overview', 'Обзор', 'chart.pie.fill', Aqua.Overview], ['operations', 'Операции', 'list.bullet.rectangle.fill', Aqua.Operations], ['plan', 'План', 'list.bullet.clipboard.fill', Aqua.Plan], ['insights', 'Советы', 'lightbulb.fill', Aqua.Insights], ['imports', 'Выписки', 'tray.and.arrow.down.fill', Aqua.Imports]],
} as const

let notice: ReturnType<typeof digest>
/** Каждое напоминание — раз в день, все вместе одной плашкой */
function remind() {
  if (!remindersOn() || nav.live.length) return
  const today = isoDay(clock.now()), [when, ...seen] = (settings.get('reminded') ?? '').split('|'), shown = when === today ? seen : []
  const fresh = reminders(store).filter(r => !shown.includes(r.id))
  if (!fresh.length) return
  settings.set('reminded', [today, ...shown, ...fresh.map(r => r.id)].join('|'))
  notice = digest(fresh)
  redraw()
  setTimeout(() => { notice = undefined; redraw() }, 8000)
}

function App() {
  const { over, handlers } = useDrop(), tabs = TABS[look.design]
  return <div {...handlers}>
    <div key={look.design} class={`app with-tabs swap ${look.design}`}>
      <TabStacks tabs={Object.fromEntries(tabs.map(([id, , , Screen]) => [id, () => <Screen />]))} />
      {look.design === 'aqua' && <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true"><linearGradient id="tab-glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8cd9ff" /><stop offset="1" stop-color="#1a80f2" /></linearGradient></svg>}
      <nav class={look.design === 'aqua' ? 'aq-tabs' : 'tab-bar'}>{tabs.map(([id, title, icon]) => <button key={id} class={nav.tab === id ? 'on' : ''} aria-current={nav.tab === id ? 'page' : undefined} onClick={() => nav.select(id)}><Icon name={icon} size={look.design === 'aqua' ? 21 : 22} /><span>{title}</span></button>)}</nav>
    </div>
    <Sheets />
    {notice && !nav.live.length && <div class="notices system"><button class="notice" onClick={() => { notice = undefined; nav.select('plan'); redraw() }}><img src="./icon-192.png" alt="" /><p><b>{notice.title}</b><br />{notice.body}</p></button></div>}
    <Overlay />
    {work.busy && <div class="busy" role="status"><i class="spinner" />Читаю выписку…</div>}
    {over && <div class="drop"><Icon name="tray.and.arrow.down.fill" size={56} />Отпустите, чтобы загрузить</div>}
  </div>
}

const root = document.getElementById('app')!
/** Перерисовка всего дерева; скрытые экраны пропускает Freeze */
function paint() { render(<App />, root); dressBrowser() }
let queued = false
/** Несколько изменений подряд — одна перерисовка */
onRedraw(() => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; paint() }) })
const dark = matchMedia('(prefers-color-scheme: dark)')
/** Цвет полосы с часами и фона за краями — как у текущего оформления */
function dressBrowser() {
  const night = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : dark.matches
  const color = look.design === 'aqua' ? night ? '#4d4f57' : '#b0bfd6' : night ? '#000000' : '#f2f2f7'
  document.querySelector('meta[name=theme-color]')!.setAttribute('content', color)
  document.documentElement.style.setProperty('--back', color)
}
dark.addEventListener('change', dressBrowser)

async function start() {
  if (query.has('light')) document.documentElement.dataset.theme = 'light'
  if (query.has('dark')) document.documentElement.dataset.theme = 'dark'
  let trouble: string | undefined
  if (demo) {
    // Демо живёт только на экране: ни данные, ни настройки не сохраняются
    settings.frozen = true
    ai.mock = true
    store.open(demoState())
  } else {
    const peers = 'BroadcastChannel' in window ? new BroadcastChannel('imoney') : undefined
    let writing = Promise.resolve()
    store.onSave = state => { writing = writing.then(() => saveState(state)).then(() => { peers?.postMessage('changed') }, e => { console.error(e); overlay.notify('Не получилось сохранить: браузеру не хватает места. Сохраните копию в файл.') }) }
    const reload = async () => { const state = await loadState(); if (state) { const month = store.month; store.open(state); store.month = month; redraw() } }
    // Приложение открыто в двух вкладках: правка в одной видна в другой
    peers?.addEventListener('message', () => void reload())
    try { const state = await loadState(); if (state && store.open(state)) store.save() }
    catch (e) { console.error(e); trouble = 'Не получилось прочитать сохранённые данные. Загрузите копию из файла.' }
    void navigator.storage?.persist?.()
  }
  const design = query.get('design')
  if (design === 'aqua' || design === 'system') look.design = design
  const wanted = query.get('tab'), first = TABS[look.design]
  nav.start(first.find(t => t[0] === wanted)?.[0] ?? first[0][0])
  paint()
  if (trouble) overlay.notify(trouble)
  if (query.has('onboarding') || (!demo && !settings.get('onboarded') && !store.transactions.length)) nav.cover(() => <Onboarding />)
  else if (!demo || query.has('reminders')) setTimeout(remind, 900)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { redraw(); if (!demo) remind() } })
}

// Приложение с экрана «Домой»: рисуем только в пределах innerHeight — всё за его границей iOS срезает
const viewport = window.visualViewport, iosApp = (navigator as { standalone?: boolean }).standalone === true
function topInset() {
  const probe = document.createElement('i')
  probe.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top,0px)'
  document.body.append(probe)
  const height = probe.offsetHeight
  probe.remove()
  return height
}
function fit() {
  const { style, classList } = document.documentElement, full = innerHeight, visible = viewport?.height ?? full, missing = screen.height - full
  const keyboard = full - visible > 80 && (viewport?.scale ?? 1) < 1.05, under = iosApp && topInset() > 0
  classList.toggle('under-clock', under)
  classList.toggle('short-window', under && innerWidth === screen.width && missing > 20 && missing < 70)
  style.setProperty('--screen-height', `${full}px`)
  style.setProperty('--vv-height', `${keyboard ? visible : full}px`)
  style.setProperty('--vv-top', `${keyboard ? viewport?.offsetTop ?? 0 : 0}px`)
  if (keyboard) style.setProperty('--sheet-bottom', '0px'); else style.removeProperty('--sheet-bottom')
}
viewport?.addEventListener('resize', fit)
viewport?.addEventListener('scroll', fit)
addEventListener('resize', fit)
fit()
// Без этого Safari на iPhone не показывает нажатие (:active)
document.addEventListener('touchstart', () => {}, { passive: true })
addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (overlay.menu || overlay.dialog) overlay.close(); else if (nav.live.length && nav.live.at(-1)!.kind !== 'cover') nav.back() })

void start()

/** Новая версия включается, когда страница уже загружена целиком; видна со следующего открытия */
async function keepOffline() {
  const registration = await navigator.serviceWorker.register('./sw.js')
  const activate = () => registration.waiting?.postMessage('activate')
  const watch = () => registration.installing?.addEventListener('statechange', activate)
  activate()
  watch()
  registration.addEventListener('updatefound', watch)
}
if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => void keepOffline().catch(e => console.warn('Без интернета работать не будет:', e)))
