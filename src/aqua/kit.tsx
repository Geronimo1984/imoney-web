import type { CSSProperties, ComponentChild, ComponentChildren } from 'preact'
import type { Hue } from '../model/category'
import { Icon } from '../ui/icons'
import { hue } from '../ui/kit'
import { nav, usePlace } from '../ui/nav'

export const LEAF = 'var(--a-leaf)', GEL = 'var(--a-gel)', VIOLET = 'var(--a-violet)', STEEL = 'var(--a-steel)'
const paint = (color: string, more?: CSSProperties) => ({ '--c': color, ...more }) as CSSProperties
/** Чем густеет цвет в глубине стекла. Не чёрным: жёлтый от него зеленеет, зелёный мутнеет — берём тёмный оттенок того же тона */
const DEPTH: [RegExp, string][] = [[/yellow/, '#d06a00'], [/orange/, '#b83200'], [/green|leaf/, '#00701c'], [/mint|cyan|teal/, '#005a78'], [/red|pink/, '#8a0014'], [/purple|violet/, '#3d0a86'], [/indigo/, '#1c1a80'], [/blue|gel/, '#0032a0'], [/brown/, '#4a2a0c']]
export const depth = (c: string) => DEPTH.find(([name]) => name.test(c))?.[1] ?? '#2a3038'
export const color = (c: Hue) => hue(c)

/** Экран с глянцевой панелью. back — подпись кнопки-стрелки */
export function Screen({ title, back, left, right, top, children }: { title: string; back?: string; left?: ComponentChild; right?: ComponentChild; top?: ComponentChild; children: ComponentChildren }) {
  usePlace().layer.title = title
  return <><header class="aq-bar"><div>{back ? <button class="aq-back on-bar" onClick={() => nav.back()}><i class="edge" /><i /><span>{back}</span></button> : left}</div><h1 class="on-bar">{title}</h1><div>{right}</div></header>{top}
    <div class="scroll aq-scroll"><div class="aq-stack">{children}</div></div></>
}
export const TextButton = ({ title, onClick }: { title: string; onClick: () => void }) => <button class="gel square text" style={paint('var(--a-button)')} onClick={onClick}>{title}</button>
export const Button = ({ title, icon, c = GEL, onClick }: { title: string; icon?: string; c?: string; onClick: () => void }) => <button class="gel aq-button" style={paint(c)} onClick={onClick}>{icon && <Icon name={icon} size={16} />}{title}</button>
export const GelIcon = ({ symbol, c, size = 30 }: { symbol: string; c: string; size?: number }) => <span class="gel aq-icon" style={paint(c, { '--d': depth(c), width: size, height: size, borderRadius: size * 0.24 } as CSSProperties)}><Icon name={symbol} size={size * 0.46} /></span>
/** Полоска: стальная по умолчанию, цвет — только когда он что-то значит (лимит на исходе, перерасход) */
export const Bar = ({ value, c = STEEL, mark, h = 9 }: { value: number; c?: string; mark?: number; h?: number }) => <span class="aq-progress" style={{ '--h': `${h}px` } as CSSProperties}>
  {value > 0 && <i class="gel" style={paint(c, { width: `${Math.min(value, 1) * 100}%` })} />}{mark !== undefined && <i class="mark" style={{ left: `${Math.min(Math.max(mark, 0), 1) * 100}%` }} />}</span>
export const Block = ({ title, children }: { title: string; children: ComponentChildren }) => <section class="aq-section"><h2 class="emboss">{title}</h2>{children}</section>
export const Card = ({ children, pad }: { children: ComponentChildren; pad?: boolean }) => <div class={'aq-card' + (pad ? ' pad' : '')}>{children}</div>
export function Row({ icon, c = GEL, size = 30, title, text, tone, value, onClick, chevron, children }: { icon?: string; c?: string; size?: number; title?: ComponentChild; text?: ComponentChild; tone?: 'good' | 'bad'; value?: ComponentChild; onClick?: () => void; chevron?: boolean; children?: ComponentChildren }) {
  const body = <>{icon && <GelIcon symbol={icon} c={c} size={size} />}{title !== undefined && <span class="grow"><b class="one-line">{title}</b>{text !== undefined && <small class={'one-line ' + (tone ?? '')}>{text}</small>}</span>}{children}
    {value !== undefined && value !== '' && <span class="link">{value}</span>}{chevron && <Icon name="chevron.right" size={13} class="chev" />}</>
  return onClick ? <button class="aq-row" onClick={onClick}>{body}</button> : <div class="aq-row">{body}</div>
}
export const AddRow = ({ title, onClick }: { title: string; onClick: () => void }) => <button class="aq-row" onClick={onClick}><GelIcon symbol="plus" c={LEAF} /><b class="link" style={{ color: 'var(--a-link)' }}>{title}</b></button>
export const Segments = <T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) => <div class="aq-segments" role="radiogroup">{options.map(([v, title]) =>
  <button key={v} role="radio" aria-checked={v === value} class={v === value ? 'gel' : 'chrome'} style={v === value ? paint(GEL) : undefined} onClick={() => onChange(v)}>{title}</button>)}</div>
export { paint }
