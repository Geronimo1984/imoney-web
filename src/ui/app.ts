import { Store } from '../model/store'
import { settings } from '../model/storage'

export type Design = 'system' | 'aqua'
export const DESIGNS: Record<Design, string> = { system: 'Системное', aqua: 'Глянцевое' }
export const store = new Store()

/** Перерисовать приложение. Настоящую функцию ставит корень */
let draw = () => {}
export const redraw = () => draw()
export const onRedraw = (f: () => void) => { draw = f }
store.onChange = redraw

export const look = {
  design: (settings.get('design') === 'aqua' ? 'aqua' : 'system') as Design,
  set(design: Design) { this.design = design; settings.set('design', design) },
}
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches
