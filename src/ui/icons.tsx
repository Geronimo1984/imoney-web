import type { CSSProperties } from 'preact'
import { ICONS } from './icon-paths'

/** Рисунки, которые в наборе стоят не по центру поля: на сколько сдвинуть вниз (отрицательное — вверх) */
export const SHIFT: Record<string, number> = { banknote: 4, 'banknote.fill': 4, 'rublesign.circle.fill': 4, 'building.columns.fill': 3.8, 'cup.and.saucer.fill': -2.3, gearshape: 3.9, laptopcomputer: 10,
  'list.bullet.rectangle': 6, 'list.bullet.rectangle.fill': 6.4, 'pills.fill': -3, 'ticket.fill': 12 }

/** Значок под именем SF Symbols. Размер — как кегль у символа: 17 рядом с текстом 17 */
export function Icon({ name, size = 17, color, class: cls }: { name: string; size?: number; color?: string; class?: string }) {
  const side = size * 1.2
  return <svg class={'icon' + (cls ? ' ' + cls : '')} viewBox={`0 ${-(SHIFT[name] ?? 0)} 56 56`} width={side} height={side} fill="currentColor" aria-hidden="true"
    style={color ? { color } as CSSProperties : undefined}><path d={ICONS[name] ?? ICONS['questionmark.circle']} /></svg>
}
