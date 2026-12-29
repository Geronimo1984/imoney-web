import type { ComponentChild, ComponentChildren, CSSProperties } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { CATEGORY, type Category, type Hue } from '../model/category'
import { fromIsoDay, isoDay } from '../model/dates'
import { decimal, exact, time } from '../model/fmt'
import { BANKS, type Transaction } from '../model/types'
import { reducedMotion } from './app'
import { Icon } from './icons'
import { type Action, nav, overlay, usePlace } from './nav'

export const hue = (c: Hue | string) => `var(--${c})`

// MARK: Экран
/** Экран с полупрозрачной панелью сверху. large — крупный заголовок, который при прокрутке уезжает на панель */
export function Page({ title, large, leading, trailing, children, bottom, scrollRef }: { title: string; large?: boolean; leading?: ComponentChild; trailing?: ComponentChild
  children?: ComponentChildren; bottom?: ComponentChild; scrollRef?: { current: HTMLDivElement | null } }) {
  const { layer, prev, inSheet } = usePlace(), bar = useRef<HTMLElement>(null)
  layer.title = title
  const root = inSheet && !prev
  return <>
    <header ref={bar} class={`bar ${large ? 'large' : ''}`}>
      <div class="bar-side">{leading ?? (prev && <button class="back" onClick={() => nav.back()}><Icon name="chevron.left" size={18} /><span>{prev.title && prev.title.length < 14 ? prev.title : 'Назад'}</span></button>)}</div>
      <h1 class="bar-title" aria-hidden={large || undefined}>{title}</h1>
      <div class="bar-side right">{trailing}</div>
    </header>
    <div ref={scrollRef} class={`scroll ${root ? 'sheet-root' : ''}`} onScroll={e => {
      const top = e.currentTarget.scrollTop
      bar.current!.classList.toggle('scrolled', top > (large ? 6 : 1))
      bar.current!.classList.toggle('inline', top > 36)
    }}>
      {large && <h1 class="large-title">{title}</h1>}
      {children}
    </div>
    {bottom}
  </>
}
export const Done = ({ title = 'Готово', onClick, disabled }: { title?: string; onClick?: () => void; disabled?: boolean }) =>
  <button class="text-button bold" disabled={disabled} onClick={() => { onClick?.(); nav.close() }}>{title}</button>
export const Cancel = () => <button class="text-button" onClick={() => nav.close()}>Отмена</button>
export const BarButton = ({ icon, label, onClick }: { icon: string; label: string; onClick: (e: MouseEvent & { currentTarget: Element }) => void }) =>
  <button class="bar-icon" aria-label={label} onClick={onClick}><Icon name={icon} size={20} /></button>

// MARK: Списки
export const Section = ({ header, footer, children, clear, warn }: { header?: ComponentChild; footer?: ComponentChild; children?: ComponentChildren; clear?: boolean; warn?: string }) =>
  <section class="group">
    {header && <h2 class="group-header">{header}</h2>}
    <div class={clear ? 'group-clear' : 'group-body'}>{children}</div>
    {footer && <p class="group-footer" style={warn ? { color: hue(warn) } : undefined}>{footer}</p>}
  </section>

/** Строка списка. chevron — ведёт на другой экран, button — действие синим текстом */
export function Row({ before, icon, iconColor, title, value, onClick, chevron, button, red, children, inset, class: cls, disabled, label }: {
  before?: ComponentChild; icon?: string; iconColor?: string; title?: ComponentChild; value?: ComponentChild; onClick?: (e: MouseEvent & { currentTarget: Element }) => void
  chevron?: boolean; button?: boolean; red?: boolean; children?: ComponentChildren; inset?: number; class?: string; disabled?: boolean; label?: string }) {
  const body = <>
    {before}
    {icon && <span class="row-icon" style={iconColor ? { color: iconColor } : undefined}><Icon name={icon} size={18} /></span>}
    {title !== undefined && <span class="row-title">{title}</span>}
    {children}
    {value !== undefined && <span class="row-value">{value}</span>}
    {chevron && <Icon name="chevron.right" size={12} class="chevron" />}
  </>
  const props = { class: `row ${button ? 'action' : ''} ${red ? 'red' : ''} ${cls ?? ''}`, style: { '--inset': `${inset ?? (before ? 58 : icon ? 54 : 16)}px` } as CSSProperties }
  return onClick ? <button type="button" {...props} disabled={disabled} aria-label={label} onClick={onClick}>{body}</button> : <div {...props}>{body}</div>
}
/** Две строки текста в середине ряда */
export const Lines = ({ title, text, color }: { title: ComponentChild; text?: ComponentChild; color?: string }) =>
  <span class="lines"><span class="one-line">{title}</span>{text !== undefined && <small style={color ? { color: hue(color) } : undefined}>{text}</small>}</span>

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return <button type="button" class={'toggle' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label={label} onClick={e => { e.stopPropagation(); onChange(!on) }}><i /></button>
}
export const ToggleRow = ({ title, on, onChange, icon }: { title: string; on: boolean; onChange: (on: boolean) => void; icon?: string }) =>
  <Row icon={icon} title={title} iconColor={hue('blue')}><Toggle on={on} onChange={onChange} label={title} /></Row>

/** Системный выбор из списка: сверху строка, под ней — невидимый настоящий <select> */
export const Picker = <T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) =>
  <select class="ghost" aria-label={label} value={value} onChange={e => onChange(e.currentTarget.value as T)}>{options.map(([v, title]) => <option key={v} value={v}>{title}</option>)}</select>
export function SelectRow<T extends string>({ title, value, options, onChange, disabled }: { title: string; value: T; options: [T, string][]; onChange: (v: T) => void; disabled?: boolean }) {
  return <Row title={title}><span class={'row-value select' + (disabled ? ' off' : '')}>{options.find(o => o[0] === value)?.[1]}{!disabled && <Icon name="chevron.updown" size={12} />}</span>
    {!disabled && <Picker value={value} options={options} onChange={onChange} label={title} />}</Row>
}
export const DateRow = ({ title, value, onChange, min }: { title: string; value: number; onChange: (t: number) => void; min?: number }) =>
  <Row title={title}><input class="date" type="date" aria-label={title} value={isoDay(value)} min={min === undefined ? undefined : isoDay(min)}
    onChange={e => { const t = fromIsoDay(e.currentTarget.value); if (t !== undefined) onChange(t); else e.currentTarget.value = isoDay(value) }} /></Row>
export const TextRow = ({ value, onChange, placeholder, numeric, type }: { value: string; onChange: (v: string) => void; placeholder: string; numeric?: boolean; type?: 'text' | 'password' }) =>
  <Row><input class="text" type={(type ?? 'text') as 'text'} inputMode={numeric ? 'numeric' : undefined} placeholder={placeholder} aria-label={placeholder} value={value} autoComplete="off" autoCapitalize={type ? 'off' : 'sentences'}
    spellcheck={false} onInput={e => onChange(e.currentTarget.value)} /></Row>

/** «1 234,5» → число. Лишние знаки не даём набрать */
export const readNumber = (s: string) => { const n = Number(s.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.')); return Number.isFinite(n) ? n : 0 }
export function NumberInput({ value, onChange, label, class: cls, autoFocus }: { value: number; onChange: (v: number) => void; label: string; class?: string; autoFocus?: boolean }) {
  const [text, setText] = useState(value ? decimal(value) : ''), input = useRef<HTMLInputElement>(null)
  const last = useRef(value)
  // Значение поменяли снаружи (например, выбрали другую категорию) — показываем новое
  if (last.current !== value) { last.current = value; if (readNumber(text) !== value) setText(value ? decimal(value) : '') }
  // С задержкой: лист ещё выезжает, и клавиатура сбила бы анимацию
  useEffect(() => { if (!autoFocus || matchMedia('(pointer: coarse)').matches) return; const t = setTimeout(() => input.current?.focus(), 380); return () => clearTimeout(t) }, [])
  return <input ref={input} class={cls} inputMode="decimal" placeholder="0" aria-label={label} value={text} autoComplete="off"
    onInput={e => {
      const clean = e.currentTarget.value.replace(/[^\d,.\s\u00a0\u202f]/g, '').replace('.', ',').replace(/(,\d{0,2}).*$/, '$1')
      if (clean !== e.currentTarget.value) e.currentTarget.value = clean
      last.current = readNumber(clean)
      setText(clean)
      onChange(last.current)
    }}
    onBlur={() => setText(readNumber(text) ? decimal(readNumber(text)) : '')} />
}
/** Сумма крупно, как ввод суммы в Wallet: поле шириной с число, рядом «₽» */
export const BigAmount = ({ value, onChange, label = 'Сумма' }: { value: number; onChange: (v: number) => void; label?: string }) =>
  <Row class="big-amount"><label><span class="big-size"><i>{value ? decimal(value) : '0'}</i><NumberInput value={value} onChange={onChange} label={label} autoFocus /></span><b>₽</b></label></Row>
export const AmountRow = ({ title, value, onChange, unit = '₽' }: { title: string; value: number; onChange: (v: number) => void; unit?: string }) =>
  <Row title={title}><NumberInput class="amount" value={value} onChange={onChange} label={title} />{unit && <span class="unit">{unit}</span>}</Row>

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const i = options.findIndex(o => o[0] === value)
  return <div class="segmented" role="radiogroup" aria-label={label} style={{ '--n': options.length, '--i': i } as CSSProperties}><i />
    {options.map(([v, title]) => <button key={v} type="button" role="radio" aria-checked={v === value} onClick={() => onChange(v)}>{title}</button>)}</div>
}

// MARK: Свайп по строке и меню долгим нажатием
interface SwipeAction extends Action { color: string; text?: string }
let opened: HTMLElement | undefined
const shut = (el?: HTMLElement) => { if (el) { el.style.transform = ''; el.parentElement?.classList.remove('open', 'from-left') } if (opened === el) opened = undefined }
export function Swipe({ trailing = [], leading = [], menu, children }: { trailing?: SwipeAction[]; leading?: SwipeAction[]; menu?: Action[]; children: ComponentChildren }) {
  const body = useRef<HTMLDivElement>(null)
  const actions = useRef({ trailing, leading, menu })
  actions.current = { trailing, leading, menu }
  const all = () => actions.current.menu ?? [...actions.current.leading, ...actions.current.trailing]
  useEffect(() => {
    const el = body.current!
    let x = 0, y = 0, base = 0, dx = 0, state: 'idle' | 'maybe' | 'drag' | 'held' = 'idle', hold = 0
    const width = (list: SwipeAction[]) => list.length * 84
    const down = (e: TouchEvent) => {
      if (opened && opened !== el) shut(opened)
      const t = e.touches[0]!
      x = t.clientX; y = t.clientY; state = 'maybe'
      base = opened === el ? (el.parentElement!.classList.contains('from-left') ? width(actions.current.leading) : -width(actions.current.trailing)) : 0
      dx = base
      hold = window.setTimeout(() => { if (state === 'maybe' && all().length) { state = 'held'; overlay.openMenu({ x, y }, all()) } }, 480)
    }
    const move = (e: TouchEvent) => {
      const t = e.touches[0]!, mx = t.clientX - x, my = t.clientY - y
      if (state === 'maybe') {
        if (Math.abs(mx) < 8 && Math.abs(my) < 8) return
        clearTimeout(hold)
        // У края экрана жест принадлежит браузеру: «назад»
        const allowed = Math.abs(mx) > Math.abs(my) * 1.3 && x > 24 && (base !== 0 || (mx < 0 ? actions.current.trailing.length : actions.current.leading.length))
        if (!allowed) { state = 'idle'; return }
        state = 'drag'
        el.style.transition = 'none'
      }
      if (state !== 'drag') return
      if (e.cancelable) e.preventDefault()
      dx = base + mx
      if (dx < 0 && !actions.current.trailing.length || dx > 0 && !actions.current.leading.length) dx /= 8
      el.parentElement!.classList.add('open')
      el.parentElement!.classList.toggle('from-left', dx > 0)
      el.style.transform = `translateX(${dx}px)`
    }
    const up = (e: TouchEvent) => {
      clearTimeout(hold)
      if (state === 'held') { e.preventDefault(); state = 'idle'; return }
      if (state !== 'drag') { if (state === 'maybe' && opened === el) { e.preventDefault(); shut(el) } state = 'idle'; return }
      state = 'idle'
      e.preventDefault()
      el.style.transition = ''
      const list = dx < 0 ? actions.current.trailing : actions.current.leading, w = width(list)
      if (list.length && Math.abs(dx) > el.offsetWidth * 0.62) { shut(el); list[0]!.run(); return }
      if (list.length && Math.abs(dx) > w / 2) { el.style.transform = `translateX(${dx < 0 ? -w : w}px)`; opened = el } else shut(el)
    }
    el.addEventListener('touchstart', down, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', up)
    el.addEventListener('touchcancel', up)
    return () => { clearTimeout(hold); if (opened === el) opened = undefined; el.removeEventListener('touchstart', down); el.removeEventListener('touchmove', move); el.removeEventListener('touchend', up); el.removeEventListener('touchcancel', up) }
  }, [])
  const buttons = (list: SwipeAction[], side: string) => list.length > 0 && <div class={'swipe-actions ' + side} aria-hidden="true">{list.map(a =>
    <button key={a.title} tabIndex={-1} style={{ background: hue(a.color) }} onClick={() => { shut(body.current!); a.run() }}>{a.icon && <Icon name={a.icon} size={18} />}{a.text ?? a.title}</button>)}</div>
  return <div class="swipe" onContextMenu={e => { if (!all().length) return; e.preventDefault(); if (!matchMedia('(pointer: coarse)').matches) overlay.openMenu({ x: e.clientX, y: e.clientY }, all()) }}>
    {buttons(leading, 'left')}{buttons(trailing, 'right')}<div class="swipe-body" ref={body}>{children}</div></div>
}
export const deleteAction = (run: () => void, title = 'Удалить'): SwipeAction => ({ title, icon: 'trash', color: 'red', destructive: true, run })

// MARK: Мелочи
export const Badge = ({ category, size = 30, color }: { category: Category; size?: number; color?: Hue }) =>
  <Tile symbol={CATEGORY[category].symbol} color={hue(color ?? CATEGORY[category].color)} size={size} />
export const Tile = ({ symbol, color, size = 30, ratio = 0.5 }: { symbol: string; color: string; size?: number; ratio?: number }) =>
  <span class="tile" style={{ '--c': color, width: size, height: size, borderRadius: size * 0.24 } as CSSProperties}><Icon name={symbol} size={size * ratio} /></span>

export const Progress = ({ value, color, always }: { value: number; color: string; always?: boolean }) =>
  <span class={'progress' + (always ? ' always' : '')}><i style={{ width: `${Math.min(Math.max(value, 0), 1) * 100}%`, background: color }} /></span>

/** Кольцо, как у ежемесячных платежей Apple Card */
export const Ring = ({ share, color, size, width, always, children, shade = 0.2 }: { share: number; color: string; size: number; width: number; always?: boolean; children?: ComponentChildren; shade?: number }) => {
  const r = (size - width) / 2, c = size / 2
  return <span class={'ring' + (always ? ' always' : '')} style={{ width: size, height: size, color }}>
    <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true"><circle cx={c} cy={c} r={r} stroke-width={width} opacity={shade} />
      <circle class="arc" cx={c} cy={c} r={r} stroke-width={width} pathLength={1} style={{ strokeDashoffset: 1 - Math.min(Math.max(share, 0.001), 1) }} transform={`rotate(-90 ${c} ${c})`} /></svg>
    <span class="ring-inside">{children}</span></span>
}

/** Число: после правки плавно досчитывается до нового; count — досчитывается от нуля при появлении */
export function Num({ value, format, count, delay = 0 }: { value: number; format: (v: number) => string; count?: boolean; delay?: number }) {
  const [shown, setShown] = useState(count && !reducedMotion() ? 0 : value), now = useRef(shown)
  now.current = shown
  useEffect(() => {
    const from = now.current
    if (from === value) return
    if (reducedMotion()) { setShown(value); return }
    let frame = 0
    const start = performance.now() + delay, length = count && from === 0 ? 900 : 320
    const step = (t: number) => {
      const p = Math.min(Math.max((t - start) / length, 0), 1)
      setShown(p === 1 ? value : from + (value - from) * (1 - (1 - p) ** 3))
      if (p < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    // Во вкладке на фоне кадры не идут — итоговое число ставим по таймеру
    const safety = setTimeout(() => setShown(value), length + delay + 400)
    return () => { cancelAnimationFrame(frame); clearTimeout(safety) }
  }, [value])
  return <>{format(shown)}</>
}

export const Empty = ({ icon, title, text, children }: { icon: string; title: string; text: string; children?: ComponentChildren }) =>
  <div class="empty"><Icon name={icon} size={46} class="breathing" /><h2>{title}</h2><p>{text}</p>{children}</div>

/** Не помещается — сокращается категория, банк виден всегда */
export const BankLine = ({ t }: { t: Transaction }) => <span class="bank-line"><span class="one-line">{CATEGORY[t.category].title}</span><span>{` · ${BANKS[t.bank].title}`}</span></span>
export const TransactionRow = ({ t, onClick }: { t: Transaction; onClick?: () => void }) =>
  <Row class="transaction" onClick={onClick} chevron={!!onClick} inset={68}>
    <Badge category={t.category} size={40} />
    <span class="lines"><b class="one-line">{t.title}</b><span class="sub"><BankLine t={t} /></span></span>
    <span class="lines end"><b class={t.category === 'internalTransfer' ? 'secondary' : t.amount > 0 ? 'green' : ''}>{exact(t.amount, t.amount > 0)}</b><span class="sub">{time(t.date)}</span></span>
  </Row>
