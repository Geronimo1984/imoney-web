import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { type Insight, type MonthStats, counterparty, expenseValue, inMonth, insights, monthStats, span, spentOn, subscriptions, topMerchants } from '../model/analytics'
import { CATEGORY, type Category, EXPENSES, GROUPS, INCOMES, type SpendGroup, distinctColors } from '../model/category'
import { DEBT_KINDS, debtSummary, isDebtPaid, ringShare } from '../model/debts'
import { compact, count, dateTime, day, dayTitle, dayYear, exact, money, month, monthGenitive, percentOf } from '../model/fmt'
import { isPlannedPaid, isRecurringPaid, monthForecast, nextDate, planSummary, plannedReserve, suggestedRecurring, upcomingPlanned } from '../model/plan'
import { taxReport, taxYear } from '../model/reports'
import { BANKS, type Transaction } from '../model/types'
import { store } from '../ui/app'
import { askDeleteAll, lastCopy, loadCopy, pickStatements, saveCopy, work } from '../ui/files'
import { ICONS } from '../ui/icon-paths'
import { Icon, SHIFT } from '../ui/icons'
import { BankLine, Done, Toggle } from '../ui/kit'
import { nav, overlay } from '../ui/nav'
import { LookPicker, REMINDER_TEXT, remindersOn, setReminders } from '../system/accounts'
import { AISettings, Ask } from '../system/ask'
import { DebtDetail, Debts, loadAdvice } from '../system/debts'
import { Goals, editIncome, editLimit, editPlanned, editRecurring, editSavings, showAutoPlan, showSuggestions } from '../system/editors'
import { HowTo, Rules } from '../system/learn'
import { FILTERS, type Filter, operationDays } from '../system/operations'
import { planParts } from '../system/plan'
import { Cashback, Payoff, RecapPage, Tax } from '../system/reports'
import { depth, AddRow, Bar, Block, Button, Card, GEL, GelIcon, LEAF, Row, STEEL, Screen, Segments, TextButton, VIOLET, color, paint } from './kit'

const catColor = (c: Category) => color(CATEGORY[c].color)
/** Экран системного вида в листе с кнопкой «Готово» — как в iOS */
const systemSheet = (screen: () => ComponentChildren) => nav.sheet(() => <WithDone>{screen()}</WithDone>)
const WithDone = ({ children }: { children: ComponentChildren }) => <>{children}<div class="sheet-done"><Done /></div></>

// MARK: Обзор
export function Overview() {
  const stats = monthStats(store.transactions, store.month), f = monthForecast(store), list = stats.byCategory.slice(0, 6), colors = distinctColors(stats.byCategory.slice(0, 7).map(c => c.category))
  const tile = (title: string, v: number, tone: string) => <div><small>{title}</small><b class={tone}>{compact(v)}</b></div>
  const rule = (g: SpendGroup, amount: number) => <div class="aq-parts" style={{ gap: 5 }}><div><span>{GROUPS[g].title}</span><span class="aq-note" style={{ marginLeft: 'auto', fontWeight: 400 }}>{Math.round(amount / stats.income * 100)}% из {GROUPS[g].target * 100}%</span></div><Bar value={amount / stats.income} mark={GROUPS[g].target} h={11} /></div>
  return <Screen title="iMoney" right={<TextButton title="Спросить" onClick={() => nav.sheet(() => <Ask />)} />}
    top={<div class="aq-dates"><button aria-label="Предыдущий месяц" disabled={!store.hasPreviousMonth} onClick={() => store.shiftMonth(-1)}><i class="back" /></button><b>{month(store.month)}</b><button aria-label="Следующий месяц" disabled={!store.hasNextMonth} onClick={() => store.shiftMonth(1)}><i /></button></div>}>
    <Card><div class="aq-totals">{tile('Доходы', stats.income, 'good')}{tile('Расходы', stats.expenses, '')}{tile('Остаток', stats.balance, stats.balance < 0 ? 'bad' : '')}</div></Card>
    {!store.transactions.length && <Card pad><p class="aq-note aq-center">Загрузите выписку на вкладке «Выписки» — здесь появится колесо трат. Или посмотрите на выдуманных данных.</p><div style={{ paddingTop: 12 }}><Button title="Посмотреть на демо-данных" onClick={() => store.loadDemo()} /></div></Card>}
    {stats.expenses > 0 && <><Wheel key={store.month} stats={stats} />
      <Block title="Категории"><Card>{list.map(c => <button key={c.category} class="aq-row" onClick={() => openCategory(c.category)}><GelIcon symbol={CATEGORY[c.category].symbol} c={color(colors[c.category] ?? CATEGORY[c.category].color)} />
        <span class="grow bars"><span class="two"><b class="one-line">{CATEGORY[c.category].title}</b><span class="link">{money(c.amount)}</span></span><Bar value={c.amount / (list[0]!.amount || 1)} /></span><Icon name="chevron.right" size={13} class="chev" /></button>)}</Card></Block></>}
    {f && <Block title="Прогноз на месяц"><Card pad><div class="aq-parts"><Bar value={stats.income > 0 ? f.spent / stats.income : 0} c={f.projected > stats.income ? color('orange') : STEEL} mark={stats.income > 0 ? f.projected / stats.income : undefined} h={14} />
      <div style={{ justifyContent: 'space-between' }}><span><small>Потрачено</small><br /><span style={{ fontSize: 17 }}>{money(f.spent)}</span></span><span style={{ textAlign: 'right' }}><small>К концу месяца</small><br /><span style={{ fontSize: 17 }}>≈ {money(f.projected)}</span></span></div>
      <p class="aq-note">{f.perDay > 0 ? `Можно тратить ${money(f.perDay)} в день, чтобы уложиться в доход.` : 'Доход этого месяца уже потрачен.'}</p></div></Card></Block>}
    {stats.income > 0 && <Block title="Правило 50 / 30 / 20"><Card pad><div class="aq-stack" style={{ gap: 12 }}>{rule('needs', stats.byGroup.needs)}{rule('wants', stats.byGroup.wants)}{rule('savings', stats.byGroup.savings + Math.max(stats.balance, 0))}</div></Card></Block>}
  </Screen>
}

const SIZE = 340, MID = SIZE / 2, OUT = 157, IN = 68
/** Сектор циферблата: просто кусок кольца, соседей разделяет тонкая линия */
function wedge(start: number, end: number): string {
  const p = (r: number, a: number) => `${(MID + r * Math.cos(a)).toFixed(2)} ${(MID + r * Math.sin(a)).toFixed(2)}`, last = Math.min(end, start + 2 * Math.PI - 0.0001), large = last - start > Math.PI ? 1 : 0
  return `M${p(OUT, start)}A${OUT} ${OUT} 0 ${large} 1 ${p(OUT, last)}L${p(IN, last)}A${IN} ${IN} 0 ${large} 0 ${p(IN, start)}Z`
}
/** Колесо категорий — один предмет, как часы в iOS 6: металлический ободок, циферблат под общим стеклом. Первое нажатие выбирает сектор, второе открывает */
function Wheel({ stats }: { stats: MonthStats }) {
  const [selected, select] = useState<Category>(), top = stats.byCategory.filter(c => c.amount > 0).slice(0, 7), colors = distinctColors(top.map(c => c.category))
  const raw = top.map(c => Math.max(c.amount / stats.expenses * 360, 14)), scale = 360 / raw.reduce((a, b) => a + b, 0), current = top.find(c => c.category === selected)
  const stop = (offset: number, c: string, opacity = 1) => <stop offset={offset} style={{ stopColor: c }} stop-opacity={opacity} />
  let from = -90
  return <div class="wheel"><svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="group" aria-label="Расходы по категориям">
    <defs>{top.map((c, i) => { const base = color(colors[c.category]!), calm = `color-mix(in srgb, ${base}, #5b6675 16%)`
      return <linearGradient key={i} id={`w${i}`} gradientUnits="userSpaceOnUse" x1="0" y1={MID - OUT} x2="0" y2={MID + OUT}>{stop(0, `color-mix(in srgb, ${calm}, ${depth(base)} 22%)`)}{stop(1, `color-mix(in srgb, ${calm}, ${depth(base)} 52%)`)}</linearGradient> })}
      <linearGradient id="dial-metal" x1="0" y1="0" x2="0" y2="1">{stop(0, '#fdfdfe')}{stop(.45, '#c3c8cf')}{stop(.55, '#a9afb8')}{stop(1, '#e6e9ed')}</linearGradient>
      <linearGradient id="dial-lip" x1="0" y1="0" x2="0" y2="1">{stop(0, '#6d747e')}{stop(1, '#f7f8fa')}</linearGradient>
      <radialGradient id="dial-shade" gradientUnits="userSpaceOnUse" cx={MID} cy={MID + 4} r={OUT + 4}>{stop(.4, '#000', .34)}{stop(.5, '#000', 0)}{stop(.88, '#000', 0)}{stop(1, '#000', .38)}</radialGradient>
      <linearGradient id="dial-glass" gradientUnits="userSpaceOnUse" x1="0" y1={MID - OUT} x2="0" y2={MID + 10}>{stop(0, '#fff', .42)}{stop(1, '#fff', .06)}</linearGradient>
      <clipPath id="dial-face"><circle cx={MID} cy={MID} r={OUT} /></clipPath></defs>
    <circle cx={MID} cy={MID} r="169" fill="url(#dial-metal)" stroke="rgb(0 0 0 / .45)" /><circle cx={MID} cy={MID} r={OUT + 2.5} fill="url(#dial-lip)" /><circle cx={MID} cy={MID} r={OUT + 1} fill="#2b3038" />
    {top.map((c, i) => { const a = from * Math.PI / 180, degrees = raw[i]! * scale, b = a + degrees * Math.PI / 180, mid = (a + b) / 2, on = c.category === selected, text = degrees >= 30
      from += degrees
      const at = (IN + OUT) / 2 + 3, x = MID + at * Math.cos(mid), y = MID + at * Math.sin(mid), hit = () => on ? openCategory(c.category) : select(c.category), name = CATEGORY[c.category].symbol
      return <g key={c.category} class={'wedge' + (current && !on ? ' dim' : '')} role="button" tabIndex={0} aria-label={`${CATEGORY[c.category].title}: ${money(c.amount)}`} onClick={hit} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); hit() } }}>
        <path class="rim" d={wedge(a, b)} fill={`url(#w${i})`} /><g class="glyph"><path d={ICONS[name]!} transform={`translate(${x - 12} ${y - (text ? 21 : 12) + (SHIFT[name] ?? 0) * 24 / 56}) scale(${24 / 56})`} fill="#fff" />{text && <text x={x} y={y + 19}>{percentOf(c.amount, stats.expenses)}</text>}</g></g> })}
    <g pointer-events="none"><circle cx={MID} cy={MID} r={OUT} fill="url(#dial-shade)" /><g clip-path="url(#dial-face)"><ellipse cx={MID} cy={MID - 118} rx="230" ry="132" fill="url(#dial-glass)" /></g></g>
  </svg><div class="hub"><span class="name one-line" style={{ maxWidth: '100%' }}>{current ? CATEGORY[current.category].title : 'Расходы'}</span><b>{compact(current?.amount ?? stats.expenses)}</b><small>{current ? `${percentOf(current.amount, stats.expenses)} · ещё раз — подробнее` : 'нажмите на сектор'}</small></div></div>
}

// MARK: Операции
const TransactionRow = ({ t, back }: { t: Transaction; back: string }) => <Row icon={CATEGORY[t.category].symbol} c={catColor(t.category)} size={34} title={t.title} text={<BankLine t={t} />} chevron onClick={() => nav.push(() => <TransactionPage id={t.id} back={back} />)}>
  <b style={{ whiteSpace: 'nowrap', color: `var(--a-${t.category === 'internalTransfer' ? 'line' : t.amount > 0 ? 'good' : 'link'})` }}>{exact(t.amount, true)}</b></Row>
const openCategory = (c: Category) => nav.push(() => <CategoryPage category={c} />)
function CategoryPage({ category }: { category: Category }) {
  const items = inMonth(store.transactions, store.month).filter(t => t.category === category).sort((a, b) => b.date - a.date), title = CATEGORY[category].title
  return <Screen title={title} back="Обзор"><b class="emboss aq-center">{month(store.month)} · {money(items.reduce((s, t) => s + expenseValue(t), 0))}</b>{items.length > 0 && <Card>{items.map(t => <TransactionRow key={t.id} t={t} back={title} />)}</Card>}</Screen>
}
export function Operations() {
  const [query, setQuery] = useState(''), [filter, setFilter] = useState<Filter>('all'), days = operationDays(filter, query)
  return <Screen title="Операции" top={<div class="aq-search"><label><Icon name="magnifyingglass" size={13} /><input type="search" enterkeyhint="search" aria-label="Поиск" placeholder="Магазин, получатель, категория" value={query} onInput={e => setQuery(e.currentTarget.value)} />
    {query && <button aria-label="Очистить" onClick={() => setQuery('')}><Icon name="xmark.circle.fill" size={14} /></button>}</label></div>}>
    <Segments value={filter} options={FILTERS} onChange={setFilter} />
    {days.map(([d, list]) => <Block key={d} title={dayTitle(d)}><Card>{list.map(t => <TransactionRow key={t.id} t={t} back="Операции" />)}</Card></Block>)}
    {!days.length && <p class="emboss aq-center" style={{ padding: 30 }}>{!store.transactions.length ? 'Загрузите выписку на вкладке «Выписки».' : query ? `Ничего не нашлось: «${query}»` : 'В этом месяце таких операций нет.'}</p>}</Screen>
}
function TransactionPage({ id, back }: { id: string; back: string }) {
  const t = store.transactions.find(x => x.id === id)
  if (!t) return <Screen title="Операция" back={back}>{null}</Screen>
  const name = counterparty(t), rule = store.rules.find(r => r.match === name), options: Category[] = [...(t.amount < 0 ? EXPENSES : INCOMES), 'internalTransfer']
  return <Screen title="Операция" back={back}>
    <Card><Row icon={CATEGORY[t.category].symbol} c={catColor(t.category)} size={56}><span class="grow"><b style={{ fontSize: 26, lineHeight: '31px' }}>{exact(t.amount, true)}</b><b class="aq-label" style={{ fontSize: 14, color: 'var(--a-label)' }}>{t.title}</b><small>{dateTime(t.date)} · {BANKS[t.bank].title}</small></span></Row></Card>
    <Card><Row><span class="grow"><b>Применять к будущим</b><small>Все операции «{name}»</small></span><Toggle label="Применять к будущим" on={!!rule} onChange={on => on ? store.setCategory(t.category, id, true) : rule && store.deleteRule(rule.id)} /></Row></Card>
    <Block title="Категория"><Card>{options.map(c => <button key={c} class="aq-row" onClick={() => store.setCategory(c, id, !!rule)}><GelIcon symbol={CATEGORY[c].symbol} c={catColor(c)} size={26} /><b class="grow" style={c === t.category ? { color: 'light-dark(#385487, #73adff)' } : undefined}>{CATEGORY[c].title}</b>
      {c === t.category && <Icon name="checkmark" size={15} color="light-dark(#385487, #73adff)" />}</button>)}</Card></Block></Screen>
}

// MARK: План
export function Plan() {
  const stats = monthStats(store.transactions, store.month), plan = planSummary(store), found = suggestedRecurring(store), parts = planParts(plan), saved = stats.byGroup.savings
  const partColor = (name: string, c: string) => `color-mix(in srgb, ${name === 'Не распределено' ? '#9ea6b3' : name === 'Накопления' ? LEAF : name === 'Регулярные платежи' ? GEL : c}, #5b6675 22%)`, tick = <Icon name="checkmark" size={14} color="var(--a-good)" />
  return <Screen title="План">
    <Block title="Распределение дохода"><Card pad><div class="aq-parts"><span><small style={{ fontWeight: 700 }}>{plan.isExpected ? 'Ожидаемый доход' : `Доход за ${month(store.month).toLowerCase()}`}</small><br /><b style={{ fontSize: 28, lineHeight: '34px' }}>{money(plan.income)}</b></span>
      <span class="aq-pieces">{parts.map(([n, v, c]) => v > 0 && <i key={n} class="gel" style={paint(partColor(n, c), { flex: `${v} 1 0` })} />)}</span>
      {parts.map(([n, v, c]) => <div key={n}><i style={{ background: partColor(n, c) }} /><span>{n}</span><span class="link">{money(v)}</span></div>)}
      {plan.free < 0 && <b class="bad" style={{ fontSize: 13 }}>План больше дохода на {money(-plan.free)}.</b>}
      <Button title="Распределить автоматически" icon="wand.and.stars" onClick={showAutoPlan} /><button class="link aq-center" style={{ fontSize: 13, fontWeight: 700, minHeight: 30 }} onClick={editIncome}>Доход для плана: {plan.isExpected ? 'ожидаемый' : 'фактический'} ›</button></div></Card></Block>
    <Block title="Кредиты и рассрочки"><Card>{store.debts.map(d => { const paid = isDebtPaid(d, store.month, store.transactions), k = DEBT_KINDS[d.kind]
      return <button key={d.id} class="aq-row" onClick={() => systemSheet(() => <DebtDetail id={d.id} />)}><GelIcon symbol={k.symbol} c={color(k.color)} /><span class="grow bars"><span class="two"><b class="one-line">{d.title}</b><span class="link" style={{ fontSize: 13 }}>{d.kind === 'kubyshka' ? money(d.balance) : `${money(d.monthlyPayment)} / мес`}</span></span>
        <Bar value={ringShare(d)} /><small class={paid ? 'good' : ''}>{paid ? 'Платёж в этом месяце внесён' : debtSummary(d)}</small></span></button> })}
      <AddRow title={store.debts.length ? 'Все кредиты и рассрочки' : 'Добавить кредит или рассрочку'} onClick={() => systemSheet(() => <Debts />)} /><p class="aq-note" style={{ padding: '0 12px 10px', fontSize: 12 }}>{loadAdvice(plan.debtLoad)}</p></Card></Block>
    <Block title="Лимиты на месяц"><Card>{store.limits.map(l => { const spent = spentOn(stats, l.category), share = spent / l.amount
      return <button key={l.category} class="aq-row" onClick={() => editLimit(l.category)}><GelIcon symbol={CATEGORY[l.category].symbol} c={catColor(l.category)} /><span class="grow bars"><span class="two"><b class="one-line">{CATEGORY[l.category].title}</b><span class={share > 1 ? 'bad' : 'aq-label'} style={{ fontSize: 13, whiteSpace: 'nowrap' }}>{money(spent)} из {money(l.amount)}</span></span>
        <Bar value={share} c={share > 1 ? color('red') : share > 0.8 ? color('orange') : STEEL} /></span></button> })}<AddRow title="Добавить лимит" onClick={() => editLimit()} /></Card></Block>
    <Block title="Регулярные платежи"><Card>{store.recurring.map(p => { const paid = isRecurringPaid(p, store.month, store.transactions)
      return <Row key={p.id} icon={CATEGORY[p.category].symbol} c={catColor(p.category)} title={p.title} tone={paid ? 'good' : undefined} text={paid ? 'Оплачен в этом месяце' : `Следующий — ${day(nextDate(p))}`} onClick={() => editRecurring(p)}><span class="link">{money(p.amount)}</span>{paid && tick}</Row> })}
      {found.length > 0 && <Row icon="sparkles" c={color('purple')} title={`Найдено в выписках: ${found.length}`} chevron onClick={showSuggestions} />}<AddRow title="Добавить платёж" onClick={() => editRecurring()} /></Card></Block>
    <Block title="Разовые расходы"><Card>{upcomingPlanned(store).map(p => { const paid = isPlannedPaid(p, store.transactions)
      return <Row key={p.id} icon={CATEGORY[p.category].symbol} c={catColor(p.category)} title={p.title} tone={paid ? 'good' : undefined} text={paid ? 'Оплачено' : dayYear(p.date)} onClick={() => editPlanned(p)}><span class="link">{money(p.amount)}</span>{paid && tick}</Row> })}<AddRow title="Добавить расход" onClick={() => editPlanned()} /></Card></Block>
    <Block title="Накопления"><Card><button class="aq-row" onClick={editSavings}><span class="grow bars"><span class="two"><b>Откладывать в месяц</b><span class="link">{money(plan.savings)}</span></span>{plan.savings > 0 && <><small>Отложено {money(saved)} из {money(plan.savings)}</small><Bar value={saved / plan.savings} /></>}</span></button></Card></Block>
    <Block title="Цели и инструменты"><Card><Row icon="target" c={color('blue')} title="Цели накоплений" value={store.goals.length || ''} chevron onClick={() => systemSheet(() => <Goals />)} /><Row icon="chart.line.downtrend.xyaxis" c={color('red')} title="Стратегия погашения" chevron onClick={() => systemSheet(() => <Payoff />)} />
      <Row icon="arrow.uturn.backward" c={color('orange')} title="Кэшбэк и проценты" chevron onClick={() => systemSheet(() => <Cashback />)} /></Card></Block>
  </Screen>
}

// MARK: Советы
const TONE: Record<Insight['tone'], string> = { warning: color('orange'), tip: GEL, good: color('green') }
export function Insights() {
  const all = store.transactions, list = insights(all, span('month', store.month, all), plannedReserve(store)), subs = subscriptions(all), shops = topMerchants(all, store.month), year = taxYear(store, store.month), refund = taxReport(store, year).refund
  return <Screen title="Советы">
    <Card><Row icon="rosette" c={color('purple')} title={`Итоги ${monthGenitive(store.month)}`} chevron onClick={() => { const m = store.month; systemSheet(() => <RecapPage month={m} />) }} /><Row icon="percent" c={color('green')} title="Налоговый вычет" value={refund > 0 ? money(refund) : ''} chevron onClick={() => systemSheet(() => <Tax year={year} />)} /></Card>
    {list.map(i => <Card key={i.title} pad><div style={{ display: 'flex', gap: 12 }}><GelIcon symbol={i.symbol} c={TONE[i.tone]} size={40} /><span class="grow" style={{ flex: 1 }}><b style={{ fontSize: 16, lineHeight: '20px' }}>{i.title}</b><p class="aq-note" style={{ fontSize: 14, lineHeight: '18px', paddingTop: 4 }}>{i.text}</p></span></div></Card>)}
    {subs.length > 0 && <Block title="Регулярные платежи"><Card>{subs.map(s => <Row key={s.name} icon={CATEGORY[s.category].symbol} c={catColor(s.category)} size={28} title={s.name} text={`${money(s.amount * 12)} в год`} value={money(s.amount)} />)}</Card></Block>}
    {shops.length > 0 && <Block title="Куда ушло больше всего"><Card>{shops.map((m, i) => <Row key={m.name}><span class="gel aq-number" style={paint(catColor(m.category))}>{i + 1}</span><b class="grow one-line" style={{ display: 'block' }}>{m.name}</b><span class="link">{money(m.amount)}</span></Row>)}</Card></Block>}
  </Screen>
}

// MARK: Выписки
export function Imports() {
  const o = work.outcome, empty = !store.transactions.length
  return <Screen title="Выписки">
    <Button title="Загрузить выписку" icon="tray.and.arrow.down.fill" onClick={() => pickStatements()} />
    <p class="emboss aq-center" style={{ fontSize: 13, marginTop: -6 }}>PDF или CSV Т-Банка, PDF Сбера · можно несколько сразу</p>
    {o && <Card pad><div class="aq-parts" style={{ gap: 6 }}><div style={{ fontSize: 15 }}><Icon name={o.errors.length ? 'exclamationmark.triangle.fill' : 'checkmark.circle.fill'} size={16} color={color(o.errors.length ? 'orange' : 'green')} />{o.errors.length ? 'Есть проблемы' : 'Выписка загружена'}</div>
      {o.records.map(r => <p key={r.id} class="aq-note">{r.fileName}: добавлено {r.added}</p>)}{o.errors.map(([n, m]) => <p key={n} class="aq-note">{n}: {m}</p>)}</div></Card>}
    <Block title="Копия данных"><Card><Row icon="square.and.arrow.up" c={GEL} title="Сохранить копию в файл" onClick={() => void saveCopy()} /><Row icon="arrow.down.doc" c={LEAF} title="Загрузить копию из файла" onClick={loadCopy} />
      <p class="aq-note aq-line" style={{ padding: '9px 12px', fontSize: 12 }}>{lastCopy()} Данные хранятся только в этом браузере: если удалить иконку с экрана «Домой» или очистить данные сайта, они пропадут.</p></Card></Block>
    <Block title="Уведомления"><Card><Row><span class="grow"><b>Напоминания</b><small>{REMINDER_TEXT}</small></span><Toggle label="Напоминания" on={remindersOn()} onChange={setReminders} /></Row></Card></Block>
    <Block title="Как выгрузить выписку"><Card><Row icon="doc.richtext" c={color('yellow')} size={28} title="Т-Банк — PDF или CSV" chevron onClick={() => nav.push(() => <HowTo bank="tbank" />)} /><Row icon="doc.richtext" c={color('green')} size={28} title="Сбер — PDF" chevron onClick={() => nav.push(() => <HowTo bank="sber" />)} /></Card></Block>
    {store.imports.length > 0 && <Block title="Загружено"><Card>{store.imports.map(r => <Row key={r.id} icon={/pdf$/i.test(r.fileName) ? 'doc.richtext' : 'tablecells'} c={color(r.bank === 'tbank' ? 'yellow' : 'green')} size={28} title={r.fileName} text={`${BANKS[r.bank].title} · ${count(r.added, 'операция', 'операции', 'операций')}`}
      onClick={() => overlay.ask(`Удалить «${r.fileName}» и её операции?`, [{ title: 'Удалить выписку', destructive: true, run: () => store.deleteImport(r.id) }])} />)}</Card></Block>}
    <Block title="Помощник"><Card><Row icon="sparkles" c={VIOLET} title="Помощник iMoney" chevron onClick={() => systemSheet(() => <AISettings />)} /><Row icon="person.crop.circle.badge.checkmark" c={GEL} title="Запомненные получатели" value={store.rules.length || ''} chevron onClick={() => systemSheet(() => <Rules />)} /></Card></Block>
    <Block title="Оформление"><Card><LookPicker /></Card></Block>
    <Block title="Данные"><div class="aq-stack" style={{ gap: 10 }}>{empty && <Button title="Загрузить демо-данные" c="#738094" onClick={() => store.loadDemo()} />}{(!empty || store.debts.length > 0) && <Button title="Удалить все данные" c="#d9261f" onClick={askDeleteAll} />}</div></Block>
  </Screen>
}
