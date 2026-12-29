import type { CSSProperties } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { type Answer, type Model, PROVIDERS, type Provider, TASKS, type Task, type Turn, ai, ask, mockModel, offlineAnswer, remoteModel } from '../model/ai/assistant'
import type { Proposal } from '../model/ai/tools'
import { CATEGORY } from '../model/category'
import { exact } from '../model/fmt'
import { redraw, store } from '../ui/app'
import { ICONS } from '../ui/icon-paths'
import { Icon } from '../ui/icons'
import { Badge, BarButton, Done, Page, Row, Section, SelectRow, TextRow, ToggleRow, TransactionRow } from '../ui/kit'
import { nav, overlay } from '../ui/nav'
import { openTransaction } from './operations'

const mask = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 56'><path d='${ICONS.sparkles}'/></svg>`)}")`
/** Искры с переливом, как у Apple Intelligence */
export const Sparkle = ({ size }: { size: number }) => <span class="sparkle" style={{ width: size, height: size, '--mask': mask } as CSSProperties} />

const EXAMPLES = ['Сколько ушло на кафе в этом месяце?', 'Чем этот месяц отличается от прошлого?', 'На что я трачу больше всего?']
const openSettings = () => nav.push(() => <AISettings />)

export function Ask({ task }: { task?: Task }) {
  const [turns, setTurns] = useState<Turn[]>([]), [busy, setBusy] = useState(false), [question, setQuestion] = useState('')
  const scroll = useRef<HTMLDivElement>(null), alive = useRef(true), ready = ai.isReady
  const answer = async (title: string, prompt: string, offline?: Task) => {
    if (busy) return
    const turn: Turn = { question: title }
    setTurns(t => [...t, turn])
    setBusy(true)
    const model: Model = ai.mock ? mockModel() : remoteModel
    try { turn.answer = ai.isReady ? await ask(prompt, store, model) : offlineAnswer(offline!, store) } catch (e) { turn.error = (e as Error).message }
    if (alive.current) { setBusy(false); setTurns(t => [...t]) }
  }
  const run = (t: Task) => void answer(TASKS[t].title, TASKS[t].prompt(store.month), t)
  const send = (text: string) => { if (text.trim() && !busy && ready) { setQuestion(''); void answer(text.trim(), text.trim()) } }
  useEffect(() => { if (task) run(task); return () => { alive.current = false } }, [])
  useEffect(() => { scroll.current?.querySelector('.turn:last-of-type')?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, [turns.length])
  const drop = (a: Answer, p: Proposal) => { a.proposals = a.proposals.filter(x => x !== p); setTurns(t => [...t]) }
  return <div class="asking"><Page title="Спросить iMoney" scrollRef={scroll} trailing={<Done />} leading={<BarButton icon="ellipsis.circle" label="Ещё" onClick={e => overlay.openMenu(e.currentTarget, [
    { title: 'Новый разговор', icon: 'square.and.pencil', disabled: !turns.length || busy, run: () => setTurns([]) }, { title: 'Настройки помощника', icon: 'gearshape', run: openSettings }])} />}
    bottom={<form class="ask-bar" onSubmit={e => { e.preventDefault(); send(question) }}>
      <div class={'ask-field' + (busy ? ' glow' : '')}><textarea rows={1} enterkeyhint="send" aria-label="Вопрос" value={question} disabled={!ready} placeholder={ready ? 'Спросите о тратах' : 'Сначала подключите модель'}
        onInput={e => setQuestion(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(question) } }} /></div>
      <button class="send" aria-label="Отправить" disabled={!question.trim() || busy || !ready}><Icon name="arrow.up.circle.fill" size={34} /></button></form>}>
    <div class="talk">
      {!turns.length && <><div class="intro-ask"><Sparkle size={62} /><h2>Спросите о своих деньгах</h2><p>Все суммы считает iMoney по вашим выпискам. Помощник только объясняет — и каждое число в ответе сверяется с расчётом.</p></div>
        {!ready && <button class="card pad14 ask-card" onClick={openSettings}><Icon name="key.fill" size={20} color="var(--blue)" /><span style={{ flex: 1 }}><b>Подключите модель</b><p>Без неё доступны готовые разборы — точным расчётом, без пересказа.</p></span><Icon name="chevron.right" size={12} class="chevron" /></button>}
        <div class="suggestions"><h3>Готовые разборы</h3>{(Object.keys(TASKS) as Task[]).map(t => <Suggestion key={t} icon={TASKS[t].symbol} title={TASKS[t].title} onClick={() => run(t)} />)}</div>
        {ready && <div class="suggestions"><h3>Например</h3>{EXAMPLES.map(t => <Suggestion key={t} icon="text.bubble" title={t} onClick={() => send(t)} />)}</div>}</>}
      {turns.map((t, i) => <div key={i} class="turn suggestions" style={{ scrollMarginTop: 60 }}><div class="question">{t.question}</div>
        {t.error ? <div class="answer orange"><span class="check"><Icon name="exclamationmark.triangle.fill" size={15} />{t.error}</span></div> : t.answer && <AnswerCard answer={t.answer} drop={p => drop(t.answer!, p)} />}</div>)}
      {busy && <div class="answer glow" role="status"><span class="link-line secondary" style={{ color: 'var(--secondary)' }}><Sparkle size={24} />Считаю по выпискам…</span></div>}
    </div></Page></div>
}
const Suggestion = ({ icon, title, onClick }: { icon: string; title: string; onClick: () => void }) => <button class="suggestion" onClick={onClick}><Icon name={icon} size={18} /><span>{title}</span><Icon name="arrow.up.right" size={12} /></button>

function AnswerCard({ answer: a, drop }: { answer: Answer; drop: (p: Proposal) => void }) {
  const facts = <ul class="facts">{a.facts.map((f, i) => <li key={i}>{f}</li>)}</ul>
  const apply = (p: Proposal) => { drop(p); store.setCategory(p.category, p.transactionID, false) }
  return <div class="answer">
    {a.text && <p>{a.text}</p>}
    {a.check === 'verified' ? a.numbers > 0 && <span class="check green"><Icon name="checkmark.seal.fill" size={14} />Числа сверены с расчётом</span>
      : a.check === 'facts' ? <span class="check orange"><Icon name="exclamationmark.shield.fill" size={14} />Ответ модели не прошёл проверку чисел — показан только расчёт iMoney</span>
        : <span class="check secondary"><Icon name="function" size={14} />Расчёт iMoney без пересказа</span>}
    {a.facts.length > 0 && (a.text ? <details><summary>Расчёт</summary>{facts}</details> : facts)}
    {a.proposals.length > 0 && <div>{a.proposals.map(p => { const t = store.transactions.find(x => x.id === p.transactionID)
      return t && <div key={p.transactionID} class="proposal"><Badge category={p.category} size={36} /><span class="lines"><b class="one-line">{t.title}</b><small>{exact(t.amount, t.amount > 0)} → {CATEGORY[p.category].title}</small>{p.reason && <small>{p.reason}</small>}</span>
        <button aria-label="Отклонить" onClick={() => drop(p)}><Icon name="xmark.circle.fill" size={23} color="var(--gray)" /></button><button aria-label={`Применить: ${CATEGORY[p.category].title}`} onClick={() => apply(p)}><Icon name="checkmark.circle.fill" size={23} color="var(--green)" /></button></div> })}
      {a.proposals.length > 1 && <button class="link-line" style={{ paddingTop: 10, fontWeight: 600 }} onClick={() => [...a.proposals].forEach(apply)}>Применить все</button>}</div>}
    {a.sources.length > 0 && <button class="link-line" onClick={() => nav.push(() => <Sources ids={a.sources} />)}><Icon name="list.bullet.rectangle" size={15} />На основе {a.sources.length} {a.sources.length % 10 === 1 && a.sources.length % 100 !== 11 ? 'операции' : 'операций'}<Icon name="chevron.right" size={12} class="chevron" /></button>}
  </div>
}
function Sources({ ids }: { ids: string[] }) {
  const set = new Set(ids), items = store.transactions.filter(t => set.has(t.id)).sort((a, b) => b.date - a.date)
  return <Page title="Операции"><Section footer="Именно по этим операциям iMoney посчитал суммы для ответа.">{items.map(t => <TransactionRow key={t.id} t={t} onClick={() => openTransaction(t.id)} />)}</Section></Page>
}

export function AISettings() {
  const [test, setTest] = useState<{ ok: boolean; text: string } | 'busy'>(), service = PROVIDERS[ai.provider]
  const check = async () => {
    setTest('busy')
    try { const r = await remoteModel([{ role: 'user', content: 'Ответь одним словом: готово' }]); setTest({ ok: true, text: `Модель ответила: «${(r.content ?? '').trim().slice(0, 40)}»` }) } catch (e) { setTest({ ok: false, text: (e as Error).message }) }
  }
  const privacy = [['function', 'Все суммы, проценты и сравнения считает iMoney на вашем устройстве. Модель только выбирает нужный расчёт и пересказывает его.'], ['checkmark.seal', 'Каждое число в ответе сверяется с расчётом. Если модель ошиблась, вы увидите только расчёт.'],
    ['arrow.up.forward.app', `В ${service.title} уходят ваш вопрос и результаты расчётов: суммы, категории, даты, названия магазинов и получателей.`], ['eye.slash', 'Номера карт, счетов и телефонов скрываются. Выписки целиком не отправляются.']]
  return <Page title="Помощник">
    <div class="intro-ask" style={{ padding: '14px 16px 20px' }}><Sparkle size={46} /><h2 style={{ fontSize: 20 }}>Помощник iMoney</h2><p>Отвечает на вопросы о ваших тратах, разбирает месяц и непонятные операции, подсказывает, где сэкономить.</p></div>
    <Section header="Подключение" footer={`${service.note} Ключ хранится только в этом браузере и не попадает в копию данных.`}>
      <SelectRow title="Сервис" value={ai.provider} options={(Object.keys(PROVIDERS) as Provider[]).map(p => [p, PROVIDERS[p].title])} onChange={p => { ai.provider = p; setTest(undefined); redraw() }} />
      <Row title="Модель"><input class="amount" style={{ width: '60%' }} aria-label="Модель" autoCapitalize="off" spellcheck={false} placeholder={service.model} value={ai.model} onChange={e => { ai.model = e.currentTarget.value.trim() || service.model; redraw() }} /></Row>
      <TextRow key={ai.provider} type="password" placeholder="Ключ доступа" value={ai.key} onChange={v => { ai.key = v; redraw() }} />
      <Row button icon="arrow.up.right.square" title={`Получить ключ на сайте ${service.title}`} onClick={() => window.open(service.keyPage, '_blank', 'noopener')} />
    </Section>
    <Section header="Конфиденциальность" footer="Без разрешения готовые разборы работают на расчётах iMoney, но без пересказа и вопросов своими словами.">
      <Row class="column">{privacy.map(([icon, text]) => <div key={icon} class="privacy"><Icon name={icon!} size={17} /><span>{text}</span></div>)}</Row>
      <ToggleRow title="Разрешаю отправлять" on={ai.consent} onChange={on => { ai.consent = on; redraw() }} />
    </Section>
    <Section><Row button disabled={!ai.key || test === 'busy'} title={test === 'busy' ? 'Проверяю…' : 'Проверить подключение'} onClick={() => void check()} />
      {test && test !== 'busy' && <Row icon={test.ok ? 'checkmark.circle.fill' : 'exclamationmark.triangle.fill'} iconColor={`var(--${test.ok ? 'green' : 'orange'})`} title={test.text} />}</Section>
  </Page>
}
