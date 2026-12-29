import { build } from 'esbuild'
import { readFileSync } from 'node:fs'

/** Собирает модели приложения для Node */
export async function load(...files) {
  const { outputFiles } = await build({
    stdin: { contents: files.map(f => `export * from './src/model/${f}'`).join('\n'), resolveDir: process.cwd() },
    bundle: true, write: false, format: 'esm', platform: 'node', external: ['*/pdfjs'],
  })
  return import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
}
/** Ответы настоящего кода iOS-версии на тех же выдуманных данных: tools/golden */
// Фраза без согласования падежей в iOS здесь исправлена
export const golden = JSON.parse((readFileSync(new URL('./golden.json', import.meta.url), 'utf8')).toString().replaceAll('в среднем за прошлых месяцев', 'в среднем за прошлые месяцы').replaceAll('в среднем за прошлых недель', 'в среднем за прошлые недели'))
export const example = name => new Uint8Array(readFileSync(new URL('./examples/' + name, import.meta.url)))
