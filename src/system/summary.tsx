import { useRef, useState } from 'preact/hooks'
import { type Insight, type MonthStats, SPANS, type Span, type SpanKind, expenseValue, inRange, insights, isCurrent, rangeStats, span as makeSpan, sum } from '../model/analytics'
import { CATEGORY, type Hue, distinctColors, isExpense } from '../model/category'
import { addDays, addMonths, dayOfMonth, startOfDay, startOfMonth } from '../model/dates'
import { day, money, month, monthGenitive } from '../model/fmt'
import { plannedReserve } from '../model/plan'
import { cashbackTotal, taxReport, taxYear } from '../model/reports'
import { store } from '../ui/app'
import { Icon } from '../ui/icons'
import { Badge, BarButton, Empty, Num, Page, Progress, Row, Section, Segmented, Tile, hue } from '../ui/kit'
import { nav, overlay } from '../ui/nav'
import { Ask, Sparkle } from './ask'
import { LESSONS, LessonPage } from './learn'
import { CategoryDetail } from './operations'
import { Cashback, RecapPage, Tax } from './reports'

const spanTitle = (s: Span) => s.kind === 'month' ? month(store.month) : s.kind === 'week' ? `${day(s.from)} — ${day(addDays(s.to, -1))}` : `${month(s.from)} — ${month(store.month)}`

export function Summary() {
  const [kind, setKind] = useState<SpanKind>('month')
  // Всё на экране — за выбранный период: график, основные моменты, полезное, категории
  const span = makeSpan(kind, store.month, store.transactions), stats = rangeStats(store.transactions, span)
  const ask = () => nav.sheet(() => <Ask />)
  return <Page title="Сводка" large trailing={<><BarButton icon="sparkles" label="Спросить iMoney" onClick={ask} />
    <BarButton icon="calendar" label={`Месяц: ${month(store.month)}`} onClick={e => overlay.openMenu(e.currentTarget, [
      { title: 'Предыдущий месяц', icon: 'chevron.left', disabled: !store.hasPreviousMonth, run: () => store.shiftMonth(-1) },
      { title: 'Следующий месяц', icon: 'chevron.right', disabled: !store.hasNextMonth, run: () => store.shiftMonth(1) }])} /></>}>
    <div class="stack">
      {!store.transactions.length ? <Empty icon="chart.bar.xaxis" title="Пока нет операций" text="Загрузите выписку Т-Банка или Сбера на вкладке «Счета» — здесь появятся траты по категориям и подсказки.">
        <button class="button" onClick={() => store.loadDemo()}>Посмотреть на демо-данных</button></Empty> : <>
        <Spending key={`${kind}${store.month}`} kind={kind} setKind={setKind} span={span} stats={stats} />
        <Highlights span={span} />
        <Tools span={span} ask={ask} />
        <Categories stats={stats} span={span} />
      </>}
      <div class="block"><h2>Азбука финансов</h2><div class="lessons">{LESSONS.map(l => <button key={l.title} class="card pad14" onClick={() => nav.push(() => <LessonPage lesson={l} />)}>
        <Tile symbol={l.symbol} color={hue(l.color)} size={44} /><b>{l.title}</b></button>)}</div></div>
    </div>
  </Page>
}

function Spending({ kind, setKind, span, stats }: { kind: SpanKind; setKind: (k: SpanKind) => void; span: Span; stats: MonthStats }) {
  const [picked, setPicked] = useState<number>(), area = useRef<HTMLDivElement>(null)
  const top = stats.byCategory.slice(0, 5).filter(c => c.amount > 0).map(c => c.category), colors = distinctColors(top)
  const slots: number[] = []
  for (let t = span.from; t < span.to; t = kind === 'year' ? addMonths(t, 1) : addDays(t, 1)) slots.push(t)
  // Порядок слоёв одинаковый во всех столбиках: самая крупная категория снизу, «Другое» сверху
  const bars = slots.map(() => Array<number>(top.length + 1).fill(0))
  for (const t of store.transactions) {
    if (!isExpense(t.category) || !inRange(t.date, span)) continue
    const i = slots.indexOf(kind === 'year' ? startOfMonth(t.date) : startOfDay(t.date)), c = top.indexOf(t.category)
    if (i >= 0) bars[i]![c < 0 ? top.length : c]! += expenseValue(t)
  }
  const heights = bars.map(b => sum(b, v => Math.max(v, 0))), high = Math.max(...heights, 1) * 1.08
  const unit = 10 ** Math.floor(Math.log10(high / 3)), step = [1, 2, 2.5, 5, 10].map(k => k * unit).find(s => high / s <= 4.5)!
  const grid = Array.from({ length: Math.floor(high / step) + 1 }, (_, i) => i * step)
  const label = (v: number) => v >= 1000 ? `${String(v / 1000).replace('.', ',')} тыс` : String(v)
  const marks = slots.map((t, i) => kind === 'year' ? 'ЯФМАМИИАСОНД'[new Date(t).getMonth()]! : kind === 'week' ? String(dayOfMonth(t)) : i % 7 === 0 ? day(t).replace(/ (\S{3})\S*$/, ' $1') : '')
  const pick = (x: number) => { const r = area.current!.getBoundingClientRect(); return Math.min(Math.max(Math.floor((x - r.left) / r.width * slots.length), 0), slots.length - 1) }
  const dragging = useRef<{ x: number; was: number | undefined; moved: boolean } | undefined>(undefined)
  const colorOf = (i: number) => i < top.length ? hue(colors[top[i]!] as Hue) : 'var(--gray3)'
  const names = [...top.map(c => CATEGORY[c].title), 'Другое']
  return <div class="card spending">
    <Segmented label="Период" value={kind} onChange={setKind} options={(Object.keys(SPANS) as SpanKind[]).map(k => [k, SPANS[k].title])} />
    <div><p class="caption">{picked === undefined ? 'Потрачено' : kind === 'year' ? 'За выбранный месяц' : 'За выбранный день'}</p>
      <p class="hero"><Num value={picked === undefined ? sum(heights, h => h) : heights[picked]!} format={money} /></p>
      <p class="sub">{picked === undefined ? spanTitle(span) : kind === 'year' ? month(slots[picked]!) : day(slots[picked]!)}</p></div>
    <div class="chart" role="img" aria-label={`Траты по ${kind === 'year' ? 'месяцам' : 'дням'}, всего ${money(sum(heights, h => h))}`}
      onPointerDown={e => { dragging.current = { x: e.clientX, was: picked, moved: false }; if (e.pointerType === 'mouse') e.currentTarget.setPointerCapture(e.pointerId) }}
      onPointerMove={e => { const d = dragging.current; if (d && (d.moved || Math.abs(e.clientX - d.x) > 6)) { d.moved = true; setPicked(pick(e.clientX)) } }}
      onPointerUp={e => { const d = dragging.current, i = pick(e.clientX); if (d && !d.moved) setPicked(d.was === i ? undefined : i); dragging.current = undefined }}
      onPointerCancel={() => { dragging.current = undefined }}>
      <div class="chart-area" ref={area}>
        {grid.map(v => <div key={v} class="chart-grid" style={{ bottom: `${v / high * 100}%` }}><span>{label(v)}</span></div>)}
        <div class={'chart-bars' + (picked === undefined ? '' : ' picked')}>{bars.map((b, i) => <div key={i} class={'chart-bar' + (i === picked ? ' on' : '')}>
          {b.map((v, c) => v > 0 && <i key={c} style={{ height: `${v / high * 100}%`, background: colorOf(c) }} />).reverse()}</div>)}</div>
      </div>
      <div class="chart-days">{marks.map((m, i) => m && <span key={i} style={{ left: `${(i + 0.5) / slots.length * 100}%`, ...(i === 0 && kind === 'month' && { transform: 'none', left: 0 }) }}>{m}</span>)}</div>
    </div>
    <div class="legend">{names.map((n, i) => <span key={n}><i style={{ background: colorOf(i) }} />{n}</span>)}</div>
  </div>
}

const TONE: Record<Insight['tone'], [string, Hue]> = { warning: ['Внимание', 'orange'], good: ['Хорошо', 'green'], tip: ['Совет', 'blue'] }
function Highlights({ span }: { span: Span }) {
  const list = insights(store.transactions, span, plannedReserve(store)).slice(0, 3)
  return list.length ? <div class="block"><h2>Основные моменты</h2>{list.map(i => <button key={i.title} class="card insight" onClick={() => nav.push(() => <InsightDetail insight={i} />)}>
    <header style={{ color: hue(TONE[i.tone][1]) }}><span><Icon name={i.symbol} size={15} />{TONE[i.tone][0]}</span><Icon name="chevron.right" size={12} class="chevron" /></header><b>{i.title}</b><p>{i.text}</p></button>)}</div> : null
}
const InsightDetail = ({ insight }: { insight: Insight }) => <Page title="Основной момент"><Section><Row class="column"><Icon name={insight.symbol} size={34} color={hue('blue')} /><b style={{ fontSize: 22, lineHeight: '28px' }}>{insight.title}</b><span class="secondary">{insight.text}</span></Row></Section></Page>

function Tools({ span, ask }: { span: Span; ask: () => void }) {
  const year = taxYear(store, store.month), refund = taxReport(store, year).refund, cashback = cashbackTotal(store, span)
  const card = (icon: string, color: Hue, title: string, text: string, open: () => void, compact = false) => <button class={'card pad14 tool' + (compact ? ' compact' : '')} onClick={open}>
    <div class="tool-top"><Tile symbol={icon} color={hue(color)} size={32} /><Icon name="chevron.right" size={12} class="chevron" /></div><b class="one-line">{title}</b><p>{text}</p></button>
  return <div class="block"><h2>Полезное</h2>
    <button class="card pad14 ask-card" onClick={ask}><Sparkle size={30} /><span style={{ flex: 1 }}><b>Спросить iMoney</b><p>Разбор месяца, непонятные операции, советы — суммы сверены с выписками</p></span><Icon name="chevron.right" size={12} class="chevron" /></button>
    {card('rosette', 'purple', `Итоги ${monthGenitive(store.month)}`, isCurrent(store.month) ? 'Месяц ещё идёт — итоги на сегодня: сколько отложили, на чём сэкономили' : 'Сколько отложили, на чём сэкономили — карточка, которой можно поделиться', () => { const m = store.month; nav.push(() => <RecapPage month={m} />) })}
    <div class="pair">{card('percent', 'green', refund > 0 ? `Вернуть ${money(refund)}` : 'Налоговый вычет', '13% с лечения, учёбы, спорта', () => nav.push(() => <Tax year={year} />), true)}
      {card('arrow.uturn.backward', 'orange', cashback > 0 ? `+${money(cashback)}` : 'Кэшбэк', `Кэшбэк и проценты ${SPANS[span.kind].forTitle}`, () => nav.push(() => <Cashback />), true)}</div></div>
}

function Categories({ stats, span }: { stats: MonthStats; span: Span }) {
  const list = stats.byCategory.slice(0, 8), colors = distinctColors(list.map(c => c.category)), title = spanTitle(span)
  return list.length ? <div class="block"><h2>Категории</h2><div class="card list">{list.map(c => <Row key={c.category} chevron before={<Badge category={c.category} color={colors[c.category]} />} onClick={() => nav.push(() => <CategoryDetail category={c.category} range={span} subtitle={title} />)}>
    <span class="lines"><span class="category-line"><span class="one-line">{CATEGORY[c.category].title}</span><span class="secondary" style={{ whiteSpace: 'nowrap' }}>{money(c.amount)}</span></span>
      <Progress value={c.amount / (list[0]!.amount || 1)} color={hue(colors[c.category] as Hue)} /></span></Row>)}</div></div> : null
}
