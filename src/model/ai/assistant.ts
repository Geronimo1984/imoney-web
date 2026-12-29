import type { Data } from '../analytics'
import { clock, isoDay, isoMonth, startOfMonth } from '../dates'
import { count, money, month as monthTitle } from '../fmt'
import { settings } from '../storage'
import { FinanceTools, type Proposal, SPECS, categoryList } from './tools'
import { tokens, unknownNumbers } from './check'

export interface Answer {
  text: string
  /** verified — все числа нашлись в расчётах; facts — модель не справилась, показываем только расчёт; offline — без модели */
  check: 'verified' | 'facts' | 'offline'
  numbers: number; facts: string[]; sources: string[]; proposals: Proposal[]
}
export interface Turn { question: string; answer?: Answer; error?: string }

export type Task = 'month' | 'unclear' | 'savings'
export const TASKS: Record<Task, { title: string; symbol: string; tool: string; prompt: (month: number) => string }> = {
  month: { title: 'Разобрать месяц', symbol: 'calendar', tool: 'month_review',
    prompt: m => `Разбери ${monthTitle(m).toLowerCase()} (${isoMonth(m)}): что главное, что изменилось к обычному и почему это важно. Вызови month_review.` },
  unclear: { title: 'Разобрать непонятные операции', symbol: 'questionmark.circle', tool: 'unclear_operations',
    prompt: m => `Разбери непонятные операции за ${isoMonth(m)}: вызови unclear_operations и предложи категории через propose_categories там, где это видно по названию. Где непонятно — не предлагай.` },
  savings: { title: 'Где можно сэкономить', symbol: 'leaf', tool: 'savings_facts',
    prompt: () => 'Где мне реально сэкономить? Вызови savings_facts и дай 3–4 конкретных совета с суммами из фактов.' },
}

export type Provider = 'deepseek' | 'openrouter'
export const PROVIDERS: Record<Provider, { title: string; url: string; model: string; keyPage: string; note: string }> = {
  deepseek: { title: 'DeepSeek', url: 'https://api.deepseek.com/chat/completions', model: 'deepseek-chat', keyPage: 'https://platform.deepseek.com/api_keys',
    note: 'Платно, но копейки: тысяча вопросов — около полудоллара. Нужен пополненный счёт на platform.deepseek.com.' },
  openrouter: { title: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', model: 'openrouter/free', keyPage: 'https://openrouter.ai/keys',
    note: 'Есть бесплатные модели с дневным лимитом. Модель «openrouter/free» сама выбирает свободную.' },
}
/** Настройки помощника. Ключ хранится только в этом браузере и в файл копии не попадает */
export const ai = {
  mock: false,
  get provider(): Provider { return settings.get('aiProvider') === 'openrouter' ? 'openrouter' : 'deepseek' },
  set provider(p) {
    const old = this.model
    settings.set('aiProvider', p)
    if (!old || Object.values(PROVIDERS).some(x => x.model === old)) this.model = PROVIDERS[p].model
  },
  get model() { return settings.get('aiModel') ?? PROVIDERS[this.provider].model },
  set model(v: string) { settings.set('aiModel', v) },
  get key() { return settings.get('aiKey.' + this.provider) ?? '' },
  set key(v: string) { settings.set('aiKey.' + this.provider, v.trim() || undefined) },
  /** Человек прочитал, что и куда отправляется */
  get consent() { return settings.get('aiConsent') === '1' },
  set consent(v: boolean) { settings.set('aiConsent', v ? '1' : undefined) },
  get isReady() { return this.mock || (!!this.key && this.consent) },
}

interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }
export interface Message { role: 'system' | 'user' | 'assistant' | 'tool'; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: string }
export type Model = (messages: Message[]) => Promise<Message>

export const remoteModel: Model = async messages => {
  const { url } = PROVIDERS[ai.provider]
  if (!ai.key) throw new Error('Не указан ключ доступа.')
  let response: Response
  try {
    response = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(90_000), referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ai.key}` },
      // Ноль — меньше фантазии: нужен пересказ расчётов, а не творчество
      body: JSON.stringify({ model: ai.model, messages, tools: SPECS, temperature: 0 }) })
  } catch (e) { throw new Error('Нет связи с сервисом' + (e instanceof DOMException && e.name === 'TimeoutError' ? ': не ответил за полторы минуты.' : '. Проверьте интернет.')) }
  if (!response.ok) {
    const known: Record<number, string> = { 401: 'Ключ не подошёл. Проверьте его в настройках помощника.', 402: 'На счёте сервиса закончились деньги.', 429: 'Слишком много вопросов подряд — лимит сервиса. Попробуйте позже.' }
    throw new Error(known[response.status] ?? `Сервис ответил ошибкой ${response.status}. ${(await response.text()).slice(0, 140)}`)
  }
  const message = ((await response.json()) as { choices?: { message?: Message }[] }).choices?.[0]?.message
  if (!message) throw new Error('Модель не ответила.')
  return message
}

export function systemPrompt(d: Data): string {
  const dates = d.transactions.map(t => t.date), edge = (f: (a: number, b: number) => number) => dates.length ? isoDay(dates.reduce((a, b) => f(a, b))) : 'нет данных'
  return `Ты — финансовый помощник в приложении iMoney. Отвечаешь на вопросы пользователя о его собственных расходах и доходах по выпискам Т-Банка и Сбера.
Сегодня ${isoDay(clock.now())}. Операции есть с ${edge(Math.min)} по ${edge(Math.max)}. Выбранный в приложении месяц — ${isoMonth(d.month)}. Валюта — рубли.
Строгие правила — от них зависит доверие к приложению:
1. Ты не считаешь сам. Любое число в ответе — сумма, процент, количество, разница, среднее — берётся из результата функции. Можно округлить до рубля. Не складывай, не вычитай и не дели числа сам.
2. Если нужного числа нет в результатах — вызови подходящую функцию. Если и функции такой нет или данных за период нет — прямо скажи, что в данных этого нет. Не угадывай.
3. Не выдумывай операции, магазины, категории и даты. Говори только о том, что вернули функции.
4. Переводы между своими счетами — не расходы, приложение их уже исключило.
5. Отвечай по-русски, коротко и по делу: 2–5 предложений или короткий список. Суммы пиши так: 12 345 ₽. Без markdown-таблиц и заголовков.
6. Не давай инвестиционных советов и не советуй банки, карты, вклады и другие финансовые продукты.
7. Непонятные операции: вызови unclear_operations, потом propose_categories только для тех, где категория ясна из названия. Ничего не меняй сам — пользователь подтвердит.
Категории: ${categoryList}.`
}

/** Модель выбирает расчёты, приложение их выполняет, ответ сверяется с расчётами */
export async function ask(question: string, d: Data, model: Model): Promise<Answer> {
  const tools = new FinanceTools(d), messages: Message[] = [{ role: 'system', content: systemPrompt(d) }, { role: 'user', content: question }]
  const facts: string[] = [], numbers: number[] = [], sources = new Set<string>()
  const answer = (text: string, check: Answer['check']): Answer => ({ text, check, numbers: tokens(text).length, facts, sources: [...sources], proposals: tools.proposals })
  let retried = false
  for (let step = 0; step < 6; step++) {
    const reply = await model(messages)
    if (reply.tool_calls?.length) {
      messages.push({ role: 'assistant', content: reply.content ?? null, tool_calls: reply.tool_calls })
      for (const call of reply.tool_calls) {
        const r = tools.run(call.function.name, call.function.arguments)
        facts.push(...r.lines)
        numbers.push(...r.numbers)
        r.sources.forEach(id => sources.add(id))
        messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(r.json) })
      }
      continue
    }
    const text = (reply.content ?? '').trim()
    if (!text) throw new Error('Модель не ответила.')
    const unknown = unknownNumbers(text, numbers, question)
    if (!unknown.length) return answer(text, 'verified')
    if (retried) break
    // Один шанс исправиться: называем числа, которых нет в расчётах
    retried = true
    messages.push({ role: 'assistant', content: text }, { role: 'user', content: `В ответе есть числа, которых нет в результатах функций: ${unknown.join(', ')}. Перепиши ответ, используя только числа из результатов функций. Если нужного числа нет — скажи, что его нет в данных.` })
  }
  return answer('', 'facts')
}

/** Без ключа отвечаем расчётом приложения — он точный, просто без пересказа */
export function offlineAnswer(task: Task, d: Data): Answer {
  const r = new FinanceTools(d).run(TASKS[task].tool, JSON.stringify({ month: isoMonth(d.month) }))
  return { text: '', check: 'offline', numbers: 0, facts: r.lines, sources: r.sources, proposals: [] }
}

/** Встроенный сценарий для демо и тестов: ведёт себя как модель, но без сети. «Врёт» нарочно, если lie */
export const mockModel = (lie = false, delay = 600): Model => async messages => {
  await new Promise(r => setTimeout(r, delay))
  const question = messages.filter(m => m.role === 'user').at(-1)?.content?.toLowerCase() ?? '', month = isoMonth(startOfMonth(clock.now()))
  const last = messages.filter(m => m.role === 'tool').map(m => JSON.parse(m.content!) as Record<string, any>).at(-1)
  const call = (name: string, args: object): Message => ({ role: 'assistant', content: null, tool_calls: [{ id: `${name}-${messages.length}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }] })
  const say = (content: string): Message => ({ role: 'assistant', content })
  const period = { from: `${month}-01`, to: isoDay(clock.now()) }, cafe = question.includes('кафе')
  if (!last) {
    if (lie) return call('spending', period)
    for (const { tool } of Object.values(TASKS)) if (question.includes(tool)) return call(tool, { month: /\d{4}-\d{2}/.exec(question)?.[0] ?? month })
    return call('spending', { ...period, ...(cafe && { category: 'cafe' }) })
  }
  if (lie) return say('Вы потратили 999 999 ₽, это на 77% больше обычного.')
  if (last.accepted !== undefined) return say('Нашёл операции, которые можно отнести к категориям. Проверьте предложения ниже и подтвердите подходящие.')
  if (last.operations && last.count !== undefined) return call('propose_categories', { items: last.operations.slice(0, 3).map((o: any) =>
    ({ id: o.id, category: /аренд|ивана/i.test(o.title) ? 'housing' : 'gifts', reason: 'По названию получателя' })) })
  if (last.income !== undefined) return say(`В этом месяце доход — ${money(last.income)}, расходы — ${money(last.expenses)}. Подробности по категориям — в расчёте ниже.`)
  if (last.subscriptions_total_per_month !== undefined) return say(`Начните с подписок: на них уходит ${money(last.subscriptions_total_per_month)} в месяц. Проверьте, всеми ли вы пользуетесь.`)
  if (last.total !== undefined) return say(`${cafe ? 'На кафе и рестораны' : 'Всего'} в этом месяце ушло ${money(last.total)} — ${count(last.count, 'операция', 'операции', 'операций')}.`)
  return say('В данных этого нет.')
}
