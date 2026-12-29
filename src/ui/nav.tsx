import { Component, type ComponentChild, createContext } from 'preact'
import { useContext, useEffect, useRef } from 'preact/hooks'
import { reducedMotion, redraw } from './app'
import { Icon } from './icons'

export interface Layer {
  id: number; kind: 'root' | 'push' | 'sheet' | 'cover'; render: () => ComponentChild
  /** Заголовок экрана — он же подпись кнопки «Назад» на следующем */
  title: string
  medium?: boolean; gone?: boolean; still?: boolean; ctx?: Place
}
/** Где находится экран: его слой и предыдущий в той же стопке */
export interface Place { layer: Layer; prev?: Layer; inSheet: boolean }
export const PlaceContext = createContext<Place>({ layer: { id: 0, kind: 'root', render: () => null, title: '' }, inSheet: false })
export const usePlace = () => useContext(PlaceContext)

let ids = 0
const LEAVE = 380
/** Экраны и листы. Каждый слой — запись в истории браузера, поэтому «назад» (кнопка, жест от края) закрывает верхний */
class Nav {
  tab = ''
  roots = new Map<string, Layer>()
  stacks = new Map<string, Layer[]>()
  private waiting = false
  private after?: () => void

  get layers() { return this.stacks.get(this.tab) ?? [] }
  get live() { return this.layers.filter(l => !l.gone) }

  start(tab: string) {
    this.tab = tab
    history.replaceState({ depth: 0 }, '')
    addEventListener('popstate', e => {
      this.waiting = false
      const depth = (e.state as { depth?: number } | null)?.depth ?? 0, live = this.live.length
      if (depth > live) return history.go(live - depth)
      overlay.close()
      this.drop(depth, (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition === true)
      const after = this.after
      this.after = undefined
      after?.()
    })
  }
  private add(layer: Omit<Layer, 'id' | 'title'>) {
    overlay.close()
    this.stacks.set(this.tab, [...this.layers, { ...layer, id: ++ids, title: '' }])
    history.pushState({ depth: this.live.length }, '')
    redraw()
  }
  push(render: () => ComponentChild) { this.add({ kind: 'push', render }) }
  sheet(render: () => ComponentChild, medium = false) { this.add({ kind: 'sheet', render, medium }) }
  cover(render: () => ComponentChild) { this.add({ kind: 'cover', render }) }
  private drop(depth: number, still: boolean) {
    const gone = this.live.slice(depth)
    if (!gone.length) return
    for (const l of gone) { l.gone = true; l.still = still }
    const tab = this.tab, ids = new Set(gone.map(l => l.id))
    setTimeout(() => { this.stacks.set(tab, (this.stacks.get(tab) ?? []).filter(l => !ids.has(l.id))); redraw() }, still || reducedMotion() ? 0 : LEAVE)
    redraw()
  }
  back(count = 1, after?: () => void) {
    if (this.waiting || !this.live.length) return
    this.waiting = true
    this.after = after
    history.go(-count)
  }
  /** Закрывает лист целиком, вместе с экранами, открытыми внутри него */
  close = (after?: () => void) => {
    const live = this.live, i = live.map(l => l.kind !== 'push').lastIndexOf(true)
    if (i >= 0) this.back(live.length - i, typeof after === 'function' ? after : undefined)
  }
  select(tab: string) {
    if (tab === this.tab) {
      if (this.live.length) this.back(this.live.length)
      else document.querySelector('.tab-stack.active .scroll')?.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const before = this.live.length
    overlay.close()
    this.tab = tab
    const now = this.live.length
    if (now < before) history.go(now - before)
    for (let d = before + 1; d <= now; d++) history.pushState({ depth: d }, '')
    redraw()
  }
  /** Другой дизайн — другие вкладки: стопки экранов начинаем заново */
  reset(tab: string) {
    const depth = this.live.length
    this.roots.clear()
    this.stacks.clear()
    this.tab = tab
    if (depth) history.go(-depth)
    redraw()
  }
}
export const nav = new Nav()

/** То, что поверх всего: меню, выбор действия, короткое сообщение */
export interface Action { title: string; icon?: string; destructive?: boolean; disabled?: boolean; run: () => void }
export const overlay = {
  menu: undefined as { x: number; y: number; right: boolean; actions: Action[] } | undefined,
  dialog: undefined as { title: string; actions: Action[] } | undefined,
  toast: undefined as string | undefined,
  timer: 0,
  close() { if (this.menu || this.dialog) { this.menu = this.dialog = undefined; redraw() } },
  /** Меню у кнопки или под пальцем */
  openMenu(at: Element | { x: number; y: number }, actions: Action[]) {
    if (at instanceof Element) { const r = at.getBoundingClientRect(); this.menu = { x: r.left + r.width / 2, y: r.bottom + 4, right: r.left > innerWidth / 2, actions } }
    else this.menu = { ...at, right: at.x > innerWidth / 2, actions }
    redraw()
  },
  ask(title: string, actions: Action[]) { this.menu = undefined; this.dialog = { title, actions }; redraw() },
  notify(text: string) {
    this.toast = text
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => { this.toast = undefined; redraw() }, 4500)
    redraw()
  },
}

/** Закрытые другим экраном страницы не пересчитываются, пока их не видно */
class Freeze extends Component<{ on: boolean; render: () => ComponentChild }> {
  shouldComponentUpdate(next: { on: boolean }) { return !next.on }
  render() { return this.props.render() }
}

function Pages({ layers, inSheet, frozen = false }: { layers: Layer[]; inSheet: boolean; frozen?: boolean }) {
  const top = layers.filter(l => !l.gone).at(-1)
  return <>{layers.map((l, i) => {
    l.ctx ??= { layer: l, prev: layers.slice(0, i).filter(x => !x.gone).at(-1), inSheet }
    const covered = !l.gone && l !== top
    return <section key={l.id} class={`page ${l.kind === 'push' ? 'pushed' : ''} ${covered ? 'covered' : ''} ${l.gone && l.kind === 'push' ? 'leaving' : ''} ${l.still ? 'still' : ''}`} inert={covered || undefined}>
      <PlaceContext.Provider value={l.ctx}><Freeze on={covered || frozen} render={l.render} /></PlaceContext.Provider>
    </section>
  })}</>
}

function split(layers: Layer[]) {
  const pages: Layer[] = [], sheets: Layer[][] = []
  for (const l of layers) {
    if (l.kind !== 'push') sheets.push([l])
    else (sheets.at(-1) ?? pages).push(l)
  }
  return { pages, sheets }
}

/** Вкладки: открытые остаются на месте — с прокруткой и экранами внутри, как в iOS */
export function TabStacks({ tabs }: { tabs: Record<string, () => ComponentChild> }) {
  if (!nav.roots.has(nav.tab)) nav.roots.set(nav.tab, { id: ++ids, kind: 'root', render: tabs[nav.tab]!, title: '' })
  return <>{[...nav.roots].map(([tab, root]) => {
    const active = tab === nav.tab
    return <TabStack key={root.id} active={active}><Pages layers={[root, ...split(nav.stacks.get(tab) ?? []).pages]} inSheet={false} frozen={!active} /></TabStack>
  })}</>
}
/** Полоски и кольца «вырастают» только при первом открытии вкладки — пока на ней класс intro */
function TabStack({ active, children }: { active: boolean; children: ComponentChild }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { const t = setTimeout(() => box.current?.classList.remove('intro'), 1300); return () => clearTimeout(t) }, [])
  useEffect(() => { box.current?.classList.toggle('active', active) }, [active])
  return <div ref={box} class={'tab-stack intro' + (active ? ' active' : '')} inert={!active || undefined}>{children}</div>
}

export function Sheets() {
  const { sheets } = split(nav.layers)
  return <>{sheets.map((group, i) => <Sheet key={group[0]!.id} group={group} top={i === sheets.length - 1} />)}</>
}

/** Лист снизу: тянется вниз, чтобы закрыть, и вверх — до полного роста */
function Sheet({ group, top }: { group: Layer[]; top: boolean }) {
  const first = group[0]!, box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current!
    if (first.kind === 'cover') return
    let startX = 0, startY = 0, dy = 0, state: 'idle' | 'maybe' | 'drag' = 'idle', since = 0, scroller: Element | null = null, grip = false
    const down = (e: TouchEvent) => {
      const t = e.touches[0]!, target = e.target as Element
      if (e.touches.length > 1 || target.closest('input[type=range]')) { state = 'idle'; return }
      startX = t.clientX; startY = t.clientY; dy = 0; since = e.timeStamp; state = 'maybe'
      scroller = target.closest('.scroll'); grip = !scroller
    }
    const move = (e: TouchEvent) => {
      if (state === 'idle') return
      const t = e.touches[0]!, x = t.clientX - startX
      dy = t.clientY - startY
      if (state === 'maybe') {
        if (Math.abs(dy) < 6 && Math.abs(x) < 6) return
        const canDrag = Math.abs(dy) > Math.abs(x) && (grip || (dy > 0 && (scroller?.scrollTop ?? 0) <= 0) || (dy < 0 && first.medium && (scroller?.scrollTop ?? 0) <= 0))
        if (!canDrag) { state = 'idle'; return }
        state = 'drag'
        el.style.transition = 'none'
      }
      e.preventDefault()
      el.style.transform = `translateY(${dy > 0 ? dy : dy / 6}px)`
    }
    const up = (e: TouchEvent) => {
      if (state !== 'drag') { state = 'idle'; return }
      state = 'idle'
      el.style.transition = ''
      const speed = dy / Math.max(e.timeStamp - since, 1)
      if (dy > el.offsetHeight * 0.35 || (dy > 40 && speed > 0.5)) { nav.close(); return }
      el.style.transform = ''
      if (dy < -30 && first.medium) { first.medium = false; redraw() }
    }
    el.addEventListener('touchstart', down, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', up)
    el.addEventListener('touchcancel', up)
    return () => { el.removeEventListener('touchstart', down); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', up); el.removeEventListener('touchcancel', up) }
  }, [])
  const cover = first.kind === 'cover'
  return <div class={`sheet-layer ${first.gone ? 'leaving' : ''} ${first.still ? 'still' : ''} ${cover ? 'is-cover' : ''}`} inert={!top || undefined}>
    {!cover && <button class="backdrop" aria-label="Закрыть" tabIndex={-1} onClick={() => nav.close()} />}
    <div ref={box} class={`sheet system ${first.medium ? 'medium' : ''}`} role="dialog" aria-modal="true"><Pages layers={group} inSheet /></div>
  </div>
}

export function Overlay() {
  const { menu, dialog, toast } = overlay
  const run = (a: Action) => { overlay.close(); a.run() }
  return <>
    {menu && <div class="menu-layer system" onClick={() => overlay.close()} onContextMenu={e => { e.preventDefault(); overlay.close() }}>
      <div class="menu" role="menu" style={{ ...(menu.right ? { right: Math.max(document.documentElement.clientWidth - menu.x - 24, 10) } : { left: Math.max(menu.x - 24, 10) }),
        ...(menu.y > innerHeight * 0.65 ? { bottom: innerHeight - menu.y + 8, transformOrigin: 'bottom' } : { top: menu.y }) }}>
        {menu.actions.map(a => <button key={a.title} role="menuitem" disabled={a.disabled} class={a.destructive ? 'red' : ''} onClick={() => run(a)}><span>{a.title}</span>{a.icon && <Icon name={a.icon} size={16} />}</button>)}
      </div></div>}
    {dialog && <div class="dialog-layer system" onClick={() => overlay.close()}>
      <div class="dialog" role="alertdialog" aria-label={dialog.title} onClick={e => e.stopPropagation()}>
        <div class="dialog-box"><p>{dialog.title}</p>{dialog.actions.map(a => <button key={a.title} class={a.destructive ? 'red' : ''} onClick={() => run(a)}>{a.title}</button>)}</div>
        <button class="dialog-cancel" onClick={() => overlay.close()}>Отмена</button>
      </div></div>}
    {toast && <div class="toast system" role="status" onClick={() => { overlay.toast = undefined; redraw() }}>{toast}</div>}
  </>
}
