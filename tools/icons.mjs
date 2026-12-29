// Собирает src/ui/icon-paths.ts: имена SF Symbols из iOS-версии → рисунки framework7-icons (лицензия MIT).
// Сами SF Symbols в вебе использовать нельзя. Чего в наборе нет — нарисовано в tools/own-icons.mjs
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { own } from './own-icons.mjs'
const same = `airplane book.fill briefcase.fill calendar car.fill cart.fill chart.pie chart.pie.fill checkmark checkmark.circle checkmark.circle.fill checkmark.seal checkmark.seal.fill
chevron.left chevron.right chevron.down chevron.up creditcard creditcard.fill doc.on.doc doc.richtext ellipsis.circle ellipsis.circle.fill exclamationmark.triangle.fill eye.slash folder.fill function
gift.fill hammer.fill heart.fill house.fill lightbulb.fill line.horizontal.3.decrease.circle line.horizontal.3.decrease.circle.fill list.bullet lock.fill percent person.2.fill plus plus.circle.fill
rosette sparkles square.and.arrow.up square.and.arrow.up.fill star.fill tag text.bubble ticket.fill tram.fill trash tray tray.and.arrow.down.fill wand.and.stars wifi
xmark.circle.fill xmark.octagon.fill xmark arrow.up.circle.fill arrow.down.circle.fill arrow.down.right arrow.up.right arrow.down.to.line arrow.clockwise doc.fill minus.circle.fill`.split(/\s+/)
const mapped = {
  'chevron.updown': 'chevron_up_chevron_down',
  'arrow.left.arrow.right.circle.fill': 'arrow_right_arrow_left_circle_fill', 'arrow.up.right.square': 'arrow_up_right_square', 'arrow.up.forward.app': 'arrow_up_right_square',
  'arrow.up.forward.circle.fill': 'arrow_up_right_circle_fill', 'arrow.down.backward.circle.fill': 'arrow_down_left_circle_fill',
  'banknote.fill': 'money_rubl_circle_fill', 'rublesign.circle.fill': 'money_rubl_circle_fill', banknote: 'money_rubl_circle', 'bell.badge': 'bell', 'bell.badge.fill': 'bell_fill',
  'building.columns.fill': 'building_columns_fill', 'calendar.badge.clock': 'calendar_badge_plus', 'car.side.fill': 'car_fill', 'cart.badge.questionmark': 'cart',
  'chart.bar.xaxis': 'chart_bar', 'chart.bar.xaxis.fill': 'chart_bar_fill', 'creditcard.trianglebadge.exclamationmark': 'creditcard', 'exclamationmark.shield.fill': 'exclamationmark_shield_fill',
  gearshape: 'gear_alt', magnifyingglass: 'search', 'pawprint.fill': 'paw', 'person.crop.circle.badge.checkmark': 'person_crop_circle_badge_checkmark', 'shippingbox.fill': 'cube_box_fill',
  'square.and.pencil': 'square_pencil', 'list.bullet.clipboard': 'doc_plaintext', 'list.bullet.clipboard.fill': 'doc_text_fill', 'list.bullet.rectangle.fill': 'square_list_fill', 'list.bullet.rectangle': 'square_list',
  'repeat.circle.fill': 'repeat', 'arrow.uturn.backward.circle.fill': 'arrow_uturn_left_circle_fill', 'arrow.uturn.backward.circle': 'arrow_uturn_left_circle', 'arrow.uturn.backward': 'arrow_uturn_left',
  'doc.richtext.fill': 'doc_text_fill', 'questionmark.circle': 'question_circle', 'questionmark.circle.fill': 'question_circle_fill', tablecells: 'table', 'sparkle.magnifyingglass': 'search', laptopcomputer: 'device_laptop', 'arrow.down.doc': 'arrow_down_doc',
}
const out = {}, missing = []
for (const [name, file] of [...same.map(n => [n, n.replaceAll('.', '_').replaceAll('_and_', '_')]), ...Object.entries(mapped)]) {
  if (own[name]) continue
  const path = `node_modules/framework7-icons/svg/${file}.svg`
  if (!existsSync(path)) { missing.push(`${name} (${file})`); continue }
  const svg = readFileSync(path, 'utf8'), d = [...svg.matchAll(/<path[^>]* d="([^"]+)"/g)].map(m => m[1].trim().replace(/\s+/g, ' ').replace(/-?\d*\.\d+/g, n => String(+(+n).toFixed(2))).replace(/ ?([A-Za-z]) ?/g, '$1'))
  if ((svg.match(/<(path|rect|circle|g|polygon)/g) ?? []).length !== d.length) console.warn('проверить', name)
  out[name] = d.join('')
}
if (missing.length) { console.error('Нет в наборе:', missing.join(', ')); process.exitCode = 1 }
const all = { ...out, ...own }
writeFileSync('src/ui/icon-paths.ts', `// Собрано tools/icons.mjs. Рисунки framework7-icons — MIT, © Vladimir Kharlampidi; часть нарисована для iMoney
export const ICONS: Record<string, string> = ${JSON.stringify(all, Object.keys(all).sort(), 1)}\n`)
console.log(Object.keys(all).length, 'значков')
