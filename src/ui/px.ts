import { options } from 'preact'

/** Preact 11 не дописывает px к числам в стилях; здесь — все размеры в пикселях, кроме свойств без единиц */
const PLAIN = /^(--.*|.*[oO]pacity|flex.*|zIndex|fontWeight|lineHeight|order)$/
const before = options.vnode
options.vnode = node => {
  const style = typeof node.type === 'string' ? (node.props as { style?: unknown }).style : undefined
  if (style && typeof style === 'object') (node.props as { style?: unknown }).style = Object.fromEntries(Object.entries(style).map(([k, v]) => [k, typeof v === 'number' && v && !PLAIN.test(k) ? `${v}px` : v]))
  before?.(node)
}
