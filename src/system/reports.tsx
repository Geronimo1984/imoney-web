import { useState } from 'preact/hooks'
import { isCurrent } from '../model/analytics'
import { CATEGORY } from '../model/category'
import { addMonths, clock } from '../model/dates'
import { DEBT_KINDS, STRATEGIES, type Strategy, simulatePayoff } from '../model/debts'
import { count, day, decimal, money, month as monthTitle, monthShortYear, monthYear } from '../model/fmt'
import { CASHBACK, type CashbackKind, TAX, cashbackReport, recap, taxReport, taxYears } from '../model/reports'
import { BANKS } from '../model/types'
import { overlay } from '../ui/nav'
import { reducedMotion, store } from '../ui/app'
import { giveFile } from '../ui/files'
import { ICONS } from '../ui/icon-paths'
import { Icon, SHIFT } from '../ui/icons'
import { Empty, Lines, Num, Page, Row, Section, Segmented, SelectRow, hue } from '../ui/kit'

// MARK: Кэшбэк
export function Cashback() {
  const r = cashbackReport(store)
  if (!r.history.length) return <Page title="Кэшбэк" large><Empty icon="arrow.uturn.backward.circle" title="Кэшбэка пока нет" text="Начисления кэшбэка и процентов появятся здесь, когда они будут в загруженных выписках." /></Page>
  return <Page title="Кэшбэк" large>
    <Section footer="Считаем по поступлениям из выписок с категорией «Кэшбэк и проценты». Если начисление попало в другую категорию — поменяйте её в операции.">
      <Row class="column"><div><p class="caption">Вернулось за {monthTitle(store.month)}</p><p class={'hero big' + (r.month.total > 0 ? ' green' : '')}>{money(r.month.total)}</p><p class="sub">За {count(r.history.length, 'месяц', 'месяца', 'месяцев')} — {money(r.yearTotal)}</p></div></Row>
      {(Object.keys(CASHBACK) as CashbackKind[]).map(k => <Row key={k} icon={CASHBACK[k].symbol} title={CASHBACK[k].title} value={money(r.month.byKind[k])} />)}
    </Section>
    {r.byBank.length > 1 && <Section header="По банкам">{r.byBank.map(b => <Row key={b.bank} title={BANKS[b.bank].title} value={money(b.amount)} />)}</Section>}
    <Section header="По месяцам">{r.history.map(m => <Row key={m.month} title={monthTitle(m.month)} value={money(m.total)} />)}</Section>
    {r.transactions.length > 0 && <Section header="Начисления">{r.transactions.map(t => <Row key={t.id} value={<span class="green">+{money(t.amount)}</span>}><Lines title={t.title} text={`${BANKS[t.bank].title} · ${day(t.date)}`} /></Row>)}</Section>}
  </Page>
}

// MARK: Налоговый вычет
export const Step = ({ n, children }: { n: number; children: preact.ComponentChildren }) => <Row class="wrap" inset={54}><span class="number-dot">{n}</span><span class="row-title">{children}</span></Row>
export function Tax({ year: fixed }: { year?: number }) {
  const years = taxYears(store), [year, setYear] = useState(fixed ?? years[0] ?? new Date(clock.now()).getFullYear()), r = taxReport(store, year)
  return <Page title="Налоговый вычет" large>
    <Section footer={r.taxPaid > 0 && r.eligible * 0.13 > r.taxPaid ? `Вернуть можно не больше уплаченного налога. По зарплате в выписках это около ${money(r.taxPaid)}.` : 'Это оценка по выпискам. Точную сумму посчитает налоговая по документам.'}>
      <Row class="column"><div><p class="caption">Можно вернуть</p><p class={'hero big' + (r.refund > 0 ? ' green' : '')}>{money(r.refund)}</p>
        <p class="sub">{r.eligible > 0 ? `13% от ${money(r.eligible)} расходов за ${year} год` : `За ${year} год подходящих расходов не найдено`}</p></div></Row>
      {years.length > 1 && <SelectRow title="Год" value={String(year)} options={years.slice(0, 3).map(y => [String(y), String(y)])} onChange={y => setYear(Number(y))} />}
    </Section>
    {r.groups.map(g => <Section key={g.kind} footer={TAX[g.kind].document}><Row icon={TAX[g.kind].symbol} title={TAX[g.kind].title} value={money(g.amount)} />
      {g.transactions.slice(0, 20).map(t => <Row key={t.id} class="sub-row" title={t.title} value={money(Math.abs(t.amount))} />)}
      {g.transactions.length > 20 && <Row class="sub-row secondary" title={`и ещё ${g.transactions.length - 20}`} />}</Section>)}
    <Section header="Как получить">
      <Step n={1}>Соберите документы — какие именно, указано под каждой группой выше.</Step>
      <Step n={2}>Проще всего — упрощённый вычет: в личном кабинете налоговой или на Госуслугах заявление по многим расходам формируется само.</Step>
      <Step n={3}>Если упрощённого нет — заполните декларацию 3-НДФЛ в личном кабинете nalog.ru и приложите сканы документов.</Step>
      <Step n={4}>Деньги придут на карту в течение 1–2 месяцев после проверки. Подать можно за три последних года.</Step>
    </Section>
    <Section><Row><small style={{ fontSize: 13, lineHeight: '18px' }}>Лимиты: лечение, лекарства, своё обучение и спорт — вместе до 150 000 ₽ в год; обучение детей — до 110 000 ₽ на ребёнка; проценты по ипотеке — до 3 000 000 ₽. Дорогостоящее лечение — без лимита.</small></Row></Section>
  </Page>
}

// MARK: Стратегия погашения
export function Payoff() {
  const [extra, setExtra] = useState(5000), [strategy, setStrategy] = useState<Strategy>('avalanche')
  const debts = store.debts.filter(d => d.balance > 0), base = simulatePayoff(debts, 0, strategy), plan = simulatePayoff(debts, extra, strategy)
  const other = simulatePayoff(debts, extra, strategy === 'avalanche' ? 'snowball' : 'avalanche')
  if (!debts.length) return <Page title="Стратегия погашения" large><Empty icon="checkmark.seal" title="Долгов нет" text="Добавьте кредит или рассрочку в «Плане» — здесь появится, как закрыть их быстрее." /></Page>
  const sooner = plan.feasible && base.feasible ? base.months - plan.months : 0
  return <Page title="Стратегия погашения" large>
    <Section warn={plan.feasible ? undefined : 'red'} footer={!plan.feasible && 'Платежи не покрывают проценты. Увеличьте доплату.'}>
      <Row class="column"><div><p class="caption">Без долгов</p><p class="hero">{plan.feasible ? monthYear(addMonths(clock.now(), plan.months)) : 'Не получится'}</p>
        {sooner > 0 && <p class="sub green">На {count(sooner, 'месяц', 'месяца', 'месяцев')} раньше и {money(Math.max(base.interest - plan.interest, 0))} экономии на процентах</p>}</div></Row></Section>
    <Section header="Сверх обязательных платежей" footer={STRATEGIES[strategy].explanation}>
      <Row class="column"><div class="category-line"><span>Доплата в месяц</span><span class="secondary">{money(extra)}</span></div>
        <input type="range" min={0} max={50000} step={1000} value={extra} aria-label="Доплата в месяц" style={{ '--p': `${extra / 500}%` } as preact.CSSProperties} onInput={e => setExtra(Number(e.currentTarget.value))} /></Row>
      <Row class="column"><Segmented label="Стратегия" value={strategy} onChange={setStrategy} options={(Object.keys(STRATEGIES) as Strategy[]).map(s => [s, STRATEGIES[s].title])} /></Row></Section>
    <Section header="Проценты"><Row title="Переплата по процентам" value={money(plan.interest)} /><Row title="Только обязательные платежи" value={money(base.interest)} />
      {other.feasible && plan.feasible && other.interest !== plan.interest && <Row title={strategy === 'avalanche' ? 'Снежным комом' : 'Лавиной'} value={money(other.interest)} />}</Section>
    <Section header="Порядок закрытия">{[...debts].sort((a, b) => (plan.closedAfter[a.id] ?? 999) - (plan.closedAfter[b.id] ?? 999)).map(d => {
      const n = plan.closedAfter[d.id]
      return <Row key={d.id} icon={DEBT_KINDS[d.kind].symbol} iconColor={hue(DEBT_KINDS[d.kind].color)} value={n === undefined ? '—' : monthShortYear(addMonths(clock.now(), n))}><Lines title={d.title} text={`${money(d.balance)} · ${decimal(d.rate, 1)}%`} /></Row> })}</Section>
  </Page>
}

// MARK: Итоги месяца
export function RecapPage({ month }: { month: number }) {
  const r = recap(store, month), now = isCurrent(month)
  const tiles: [string, number, (v: number) => string, string, string][] = [
    [r.balance >= 0 ? 'В плюсе' : 'В минусе', Math.abs(r.balance), money, r.balance >= 0 ? 'arrow.up.circle.fill' : 'arrow.down.circle.fill', r.balance >= 0 ? '#30d158' : '#ff9f0a'],
    ['Отложено', r.saved, money, 'banknote.fill', '#63e6e2'], ['Дней без трат', r.daysWithoutSpending, v => String(Math.round(v)), 'leaf.fill', '#40c8e0'], ['Погашено долгов', r.debtPaid, money, 'checkmark.seal.fill', '#bf5af2']]
  const lines: [string, string, string][] = [
    ...(r.bestCut ? [['arrow.down.right', '#30d158', `${CATEGORY[r.bestCut.category].title}: на ${money(r.bestCut.amount)} меньше, чем ${now ? 'за те же дни прошлого месяца' : 'в прошлом месяце'}`] as [string, string, string]] : []),
    ...(r.topCategory ? [[CATEGORY[r.topCategory.category].symbol, '#ff9f0a', `Больше всего — ${CATEGORY[r.topCategory.category].title.toLowerCase()}, ${money(r.topCategory.amount)}`] as [string, string, string]] : []),
    ['list.bullet', 'rgb(255 255 255 / .7)', `${count(r.operations, 'операция', 'операции', 'операций')}, доход ${money(r.income)}`]]
  const head = now ? 'Итоги на сегодня' : 'Итоги месяца'
  const share = async () => {
    const blob = await drawRecap(head, monthTitle(month), tiles.map(([t, v, f, i, c]) => [t, f(v), i, c]), lines)
    if (blob) await giveFile(new File([blob], `Итоги ${monthTitle(month)}.png`, { type: 'image/png' }))
    else overlay.notify('Не получилось сделать картинку')
  }
  const step = (n: number) => ({ animationDelay: reducedMotion() ? '0s' : `${n * 0.12}s` })
  const tile = ([title, value, format, icon, color]: typeof tiles[0]) => <div key={title} class="recap-tile"><Icon name={icon} size={22} color={color} /><b><Num count value={value} format={format} /></b><small>{title}</small></div>
  return <Page title="Итоги месяца"><div class="stack" style={{ gap: 20, paddingTop: 16 }}>
    <div class="recap"><div class="reveal"><p class="caption">{head}</p><h2>{monthTitle(month)}</h2></div>
      <div class="pair reveal" style={step(1)}>{tiles.slice(0, 2).map(tile)}</div><div class="pair reveal" style={step(2)}>{tiles.slice(2).map(tile)}</div>
      <div class="recap-lines reveal" style={step(3)}>{lines.map(([i, c, t]) => <div key={t} class="recap-line"><Icon name={i} size={16} color={c} /><span>{t}</span></div>)}</div><footer>iMoney</footer></div>
    <button class="button wide" onClick={() => void share()}><Icon name="square.and.arrow.up" size={17} />Поделиться</button></div></Page>
}

/** Та же карточка картинкой 3× — для «Поделиться» */
function drawRecap(head: string, title: string, tiles: [string, string, string, string][], lines: [string, string, string][]): Promise<Blob | null> {
  const W = 360, k = 3, canvas = document.createElement('canvas'), g = canvas.getContext('2d')!
  const font = (size: number, weight = 400, round = false) => `${weight} ${size}px ${round ? 'ui-rounded, ' : ''}-apple-system, system-ui, sans-serif`
  const wrap = (text: string, width: number) => { const out = ['']; for (const w of text.split(' ')) { const next = out.at(-1) ? `${out.at(-1)} ${w}` : w; if (g.measureText(next).width > width && out.at(-1)) out.push(w); else out[out.length - 1] = next } return out }
  g.font = font(15)
  const rows = lines.map(([icon, color, text]) => ({ icon, color, text: wrap(text, W - 70) }))
  const H = 20 + 58 + 18 + 98 * 2 + 12 + 18 + rows.reduce((h, r) => h + r.text.length * 20 + 8, 0) + 40
  canvas.width = W * k; canvas.height = H * k
  g.scale(k, k)
  const back = g.createLinearGradient(0, 0, 0, H)
  back.addColorStop(0, '#1f1f29'); back.addColorStop(1, '#0d0d14')
  g.fillStyle = back; g.beginPath(); g.roundRect(0, 0, W, H, 24); g.fill()
  const text = (s: string, x: number, y: number, f: string, color = '#fff', max?: number) => { g.font = f; g.fillStyle = color; g.fillText(s, x, y, max) }
  const icon = (name: string, x: number, y: number, size: number, color: string) => { g.save(); g.translate(x, y); g.scale(size / 56, size / 56); g.translate(0, SHIFT[name] ?? 0); g.fillStyle = color; g.fill(new Path2D(ICONS[name]!)); g.restore() }
  text(head.toUpperCase(), 20, 32, font(12, 700), 'rgb(255 255 255 / .7)')
  text(title, 20, 66, font(30, 700, true))
  tiles.forEach(([name, value, symbol, color], i) => {
    const x = 20 + (i % 2) * 166, y = 96 + (i >> 1) * 110
    g.fillStyle = 'rgb(255 255 255 / .08)'; g.beginPath(); g.roundRect(x, y, 154, 98, 16); g.fill()
    icon(symbol, x + 14, y + 13, 26, color)
    text(value, x + 14, y + 64, font(20, 700, true), '#fff', 126)
    text(name, x + 14, y + 84, font(12), 'rgb(255 255 255 / .7)')
  })
  let y = 96 + 220 + 6
  for (const r of rows) { icon(r.icon, 20, y, 19, r.color); r.text.forEach((s, i) => text(s, 50, y + 15 + i * 20, font(15))); y += r.text.length * 20 + 8 }
  g.textAlign = 'right'
  text('iMoney', W - 20, H - 20, font(12, 600), 'rgb(255 255 255 / .5)')
  return new Promise(done => canvas.toBlob(done, 'image/png'))
}
