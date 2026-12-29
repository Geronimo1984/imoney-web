import type { ParseResult } from './types'
import { type Fragment, StatementError, decodeText, emptyStatement, parseCSV, parsePages } from './parser'

interface Item { str: string; transform: number[]; height: number; width: number }

/** Текст страниц с координатами. Файл читается прямо в браузере и никуда не отправляется */
export async function pdfPages(data: Uint8Array): Promise<Fragment[][]> {
  const pdfjs = await import('./pdfjs')
  const task = pdfjs.open(data)
  try {
    const doc = await task.promise.catch((e: { name?: string }) => {
      throw new StatementError(e?.name === 'PasswordException' ? 'Файл защищён паролем. Сохраните выписку без пароля и загрузите снова.' : 'Не удалось прочитать файл.')
    })
    const pages: Fragment[][] = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), { items } = await page.getTextContent()
      pages.push(joinWords(items.filter((i): i is typeof i & Item => 'str' in i)))
      page.cleanup()
    }
    return pages
  } finally { void task.destroy() }
}

/** pdf.js отдаёт куски слов: соседние на одной высоте склеиваем, пробел — где на листе есть зазор */
export function joinWords(items: Item[]): Fragment[] {
  const result: (Fragment & { right: number; size: number })[] = []
  for (const i of items) {
    if (!i.str) continue
    const x = i.transform[4]!, size = Math.abs(i.transform[3]!) || i.height || 10, y = i.transform[5]! + size * 0.35
    const last = result[result.length - 1], gap = last ? x - last.right : Infinity
    if (last && Math.abs(last.y - y) < 1 && gap > -size * 0.3 && gap < size * 0.6) {
      last.text += (gap > size * 0.12 && !last.text.endsWith(' ') && !i.str.startsWith(' ') ? ' ' : '') + i.str
      last.right = x + i.width
    } else if (i.str.trim()) result.push({ text: i.str, x, y, right: x + i.width, size })
  }
  // «й» и «ё» бывают разложены на букву и отдельный значок
  return result.map(f => ({ text: f.text.normalize('NFC').trim(), x: f.x, y: f.y })).filter(f => f.text)
}

export async function parseStatement(name: string, data: Uint8Array): Promise<ParseResult> {
  const isPDF = /\.pdf$/i.test(name) || (data[0] === 0x25 && data[1] === 0x50 && data[2] === 0x44 && data[3] === 0x46)
  const result = isPDF ? parsePages(await pdfPages(data)) : parseCSV(decodeText(data))
  if (!result.rows.length) throw emptyStatement()
  return result
}
