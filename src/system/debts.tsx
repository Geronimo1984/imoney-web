import { useState } from 'preact/hooks'
import type { Hue } from '../model/category'
import { type CardAdvice, DEBT_KINDS, available, cardAdvice, cardKey, creditActivity, creditRoleTitle, debtPayments, debtSummary, debtsMonthly, debtsTotal, graceActive, interestLeft, isCard, isDebtPaid, monthlyInterest, newDebt, paymentsLeft, payoffDate, ringShare, suggestedDebts, upcomingPayment } from '../model/debts'
import { day, dayShort, dayYear, decimal, exact, money, month, monthYear, roundInt } from '../model/fmt'
import { planSummary } from '../model/plan'
import { digits, normalize } from '../model/text'
import type { Debt, DebtKind } from '../model/types'
import { store } from '../ui/app'
import { Icon } from '../ui/icons'
import { AmountRow, BigAmount, Cancel, DateRow, Done, Lines, Page, Ring, Row, Section, SelectRow, TextRow, ToggleRow, hue } from '../ui/kit'
import { nav } from '../ui/nav'
import { Payoff } from './reports'

/** Долговая нагрузка понятным языком */
export function loadAdvice(load: number): string {
  const p = roundInt(load * 100)
  return load < 0.01 ? 'Действующих кредитов нет.' : load < 0.3 ? `Нагрузка ${p}% — комфортная. Банки считают нормой до 30–40% дохода.` : load < 0.5 ? `Нагрузка ${p}% — заметная. Новые кредиты лучше не брать, пока она не снизится.`
    : `Нагрузка ${p}% — высокая: на платежи уходит половина дохода и больше. Начните досрочно гасить кредит с самой высокой ставкой.`
}
export const openDebts = () => nav.push(() => <Debts />)
export const openPayoff = () => nav.push(() => <Payoff />)

export function DebtRow({ debt: d }: { debt: Debt }) {
  const k = DEBT_KINDS[d.kind], paid = isDebtPaid(d, store.month, store.transactions), kubyshka = d.kind === 'kubyshka'
  return <Row inset={64} chevron onClick={() => nav.push(() => <DebtDetail id={d.id} />)}><Ring share={ringShare(d)} color={hue(k.color)} size={36} width={4}><Icon name={k.symbol} size={13} /></Ring>
    <Lines title={d.title} color={paid ? 'green' : undefined} text={paid ? 'Платёж в этом месяце внесён' : debtSummary(d)} />
    <span class="lines end"><span>{money(kubyshka ? d.balance : d.monthlyPayment)}</span><small>{kubyshka ? 'долг' : isCard(d) ? 'минимум' : 'в месяц'}</small></span></Row>
}

export function Debts() {
  const plan = planSummary(store), found = suggestedDebts(store)
  return <Page title="Кредиты и рассрочки" large>
    <Section footer={loadAdvice(plan.debtLoad)}><Row class="column"><div><p class="caption">Общий долг</p><p class="hero">{money(debtsTotal(store))}</p><p class="sub">Платежи {money(debtsMonthly(store))} в месяц — {roundInt(plan.debtLoad * 100)}% дохода</p></div></Row></Section>
    <Section>{store.debts.map(d => <DebtRow key={d.id} debt={d} />)}<Row button icon="plus.circle.fill" title="Добавить кредит или рассрочку" onClick={() => editDebt(newDebt({ kind: 'loan', title: '' }), true)} /></Section>
    {store.debts.some(d => d.balance > 0) && <Section footer="Сколько сэкономите, если доплачивать сверх обязательных платежей, и в каком порядке закрывать долги."><Row icon="chart.line.downtrend.xyaxis" title="Как погасить быстрее" chevron onClick={openPayoff} /></Section>}
    {found.length > 0 && <Section header="Найдено в выписках" footer="Похоже на платежи по кредиту или Кубышку. Нажмите и укажите остаток долга.">{found.map(d => <Row key={d.match + d.title} icon="sparkles" title={<span class="one-line" style={{ display: 'block' }}>{d.title}</span>}
      value={d.kind === 'kubyshka' ? 'лимит на карте' : `${money(d.monthlyPayment)} в месяц`} onClick={() => editDebt(d, true)} />)}</Section>}
  </Page>
}

const ADVICE: Record<CardAdvice['level'], [string, Hue]> = { ok: ['checkmark.circle.fill', 'green'], caution: ['exclamationmark.triangle.fill', 'orange'], no: ['xmark.octagon.fill', 'red'] }
const AdviceRow = ({ advice: a }: { advice: CardAdvice }) => <Row class="wrap"><Icon name={ADVICE[a.level][0]} size={22} color={hue(ADVICE[a.level][1])} /><span class="lines"><b>{a.title}</b><span class="sub">{a.text}</span></span></Row>

export function DebtDetail({ id }: { id: string }) {
  const d = store.debts.find(x => x.id === id)
  if (!d) return <Page title="Долг" />
  const k = DEBT_KINDS[d.kind], card = isCard(d), kubyshka = d.kind === 'kubyshka', share = ringShare(d), left = paymentsLeft(d), closes = payoffDate(d), interest = interestLeft(d)
  const payments = debtPayments(d, store.transactions).sort((a, b) => b.date - a.date), advice = card ? cardAdvice(store, d) : undefined
  const activity = card && (cardKey(d) || kubyshka) ? creditActivity(store, d, store.month) : undefined, perMonth = monthlyInterest(d), grace = graceActive(d)
  return <Page title={d.title} trailing={<button class="text-button" onClick={() => editDebt(d)}>Изменить</button>}>
    <div class="detail-top"><Ring always share={share} color={hue(k.color)} size={150} width={14}><b class="hero" style={{ color: 'var(--text)' }}>{roundInt(share * 100)}%</b><small>{card ? 'лимита занято' : 'выплачено'}</small></Ring>
      <b>{card ? `Долг ${money(d.balance)} · доступно ${money(available(d))}` : `Осталось ${money(d.balance)} из ${money(d.principal)}`}</b></div>
    {advice && <Section header={kubyshka ? 'Можно ли брать из Кубышки' : 'Можно ли пользоваться картой'} footer="Свободно в месяц — доход минус средние траты за три прошлых месяца, без отложенного в накопления.">
      <AdviceRow advice={advice} />{advice.safeAmount > 0 && <Row title="Можно потратить без процентов" value={money(advice.safeAmount)} />}<Row title="Свободно в месяц" value={money(advice.surplus)} />
      <Row button icon="cart.badge.questionmark" title="Проверить покупку" onClick={() => nav.sheet(() => <PurchaseCheck id={id} />, true)} /></Section>}
    {card && <Section header={k.title} warn={!grace && perMonth > 0 ? 'red' : undefined} footer={grace ? kubyshka ? `Верните ${money(d.balance)} до ${day(d.graceEnds!)} — и проценты не начислятся.`
      : `Погасите ${money(d.balance)} до ${day(d.graceEnds!)} — и проценты не начислятся. Если внести только минимальный платёж, за месяц набежит около ${money(perMonth)} процентов.`
      : perMonth > 0 && `Льготный период закончился: на долг начисляется около ${money(perMonth)} процентов в месяц. Выгоднее погасить карту в первую очередь.`}>
      <Row title={kubyshka ? 'Лимит Кубышки' : 'Кредитный лимит'} value={money(d.principal)} /><Row title="Доступно" value={money(available(d))} />
      {d.graceEnds !== undefined && <Row title={kubyshka ? 'Вернуть без процентов до' : 'Льготный период до'} value={day(d.graceEnds)} />}</Section>}
    {activity && <Section header={`${kubyshka ? 'Операции по Кубышке' : 'Операции по карте'} за ${month(store.month).toLowerCase()}`} footer={!activity.items.length ? kubyshka ? 'В этом месяце операций с Кубышкой в выписках нет.' : 'Операций с этими цифрами в загруженных выписках нет. Проверьте цифры карты или номер договора.'
      : kubyshka && 'Деньги из Кубышки не считаются доходом, а её погашение — тратой: покупки за её счёт уже учтены как траты с карты.'}>
      {!kubyshka && <Row title="Покупки" value={money(activity.purchases)} />}<Row title="Погашено" value={money(activity.repayments)} />
      {activity.items.slice(0, 15).map(t => <Row key={t.id}><Lines title={t.title} text={`${t.creditRole ? creditRoleTitle(t.creditRole, kubyshka) : ''} · ${dayShort(t.date)}`} /><span class={t.creditRole === 'purchase' ? '' : 'green'}>{exact(t.amount, true)}</span></Row>)}</Section>}
    <Section warn={left === undefined ? 'red' : undefined} footer={left === undefined ? 'Платёж меньше начисляемых процентов — долг не уменьшается. Увеличьте платёж.' : d.rate >= 15 && 'Ставка высокая. Досрочное погашение этого долга экономит больше всего денег.'}>
      {!kubyshka && <><Row title={card ? 'Минимальный платёж' : 'Ежемесячный платёж'} value={money(d.monthlyPayment)} /><Row title="Следующий платёж" value={day(upcomingPayment(d))} /></>}
      {!card && !!left && <Row title="Осталось платежей" value={String(left)} />}
      {!kubyshka && closes !== undefined && <Row title={card ? 'Закроется при минимальных платежах' : 'Закроется'} value={monthYear(closes)} />}
      {!(kubyshka && !d.rate) && <Row title={kubyshka ? 'Ставка после срока' : card ? 'Ставка после льготного периода' : 'Ставка'} value={d.rate > 0 ? `${decimal(d.rate)}% годовых` : 'Без процентов'} />}
      {!kubyshka && interest > 0 && <Row title="Ещё уйдёт на проценты" value={money(interest)} />}
      {d.lender && <Row title="Кредитор" value={d.lender} />}</Section>
    <Section header="Платежи в выписках">{payments.length ? payments.slice(0, 12).map(t => <Row key={t.id} title={dayYear(t.date)} value={money(Math.abs(t.amount))} />)
      : <Row><span class="sub">Платежи появятся здесь, когда пройдут в загруженных выписках.</span></Row>}</Section>
  </Page>
}

function PurchaseCheck({ id }: { id: string }) {
  const [amount, setAmount] = useState(0), card = store.debts.find(d => d.id === id)
  if (!card) return null
  const a = cardAdvice(store, card, amount)
  return <Page title="Проверить покупку" trailing={<Done />}><Section footer={`Сколько хотите потратить по карте «${card.title}».`}><BigAmount value={amount} onChange={setAmount} /></Section>
    <Section><AdviceRow advice={a} />{amount > 0 && a.level === 'no' && a.interest > 0 && amount <= available(card) && <Row title="Проценты в месяц" value={money(a.interest)} />}
      {a.safeAmount > 0 && <Row title="Безопасная сумма" value={money(a.safeAmount)} />}</Section></Page>
}

const editDebt = (debt: Debt, isNew = false) => nav.sheet(() => <DebtEditor debt={debt} isNew={isNew} />)
function DebtEditor({ debt, isNew }: { debt: Debt; isNew: boolean }) {
  const [d, setD] = useState(debt), set = (change: Partial<Debt>) => setD(old => ({ ...old, ...change }))
  const kubyshka = d.kind === 'kubyshka', credit = d.kind === 'creditCard', card = isCard(d)
  const setGrace = (on: boolean) => setD(old => { const { graceEnds, ...rest } = old; return on ? { ...rest, graceEnds: graceEnds ?? old.nextPayment } : rest })
  const save = () => {
    const saved: Debt = { ...d, principal: Math.max(d.principal, d.balance), rate: d.kind === 'installment' ? 0 : d.rate, match: normalize(d.match) }
    // Кубышку возвращают целиком к сроку — в плане это весь долг, срок и есть дата платежа
    if (kubyshka) { saved.monthlyPayment = d.balance; saved.nextPayment = d.graceEnds ?? d.nextPayment }
    store.saveDebt(saved)
  }
  return <Page title={isNew ? 'Новый долг' : DEBT_KINDS[d.kind].title} leading={<Cancel />} trailing={<Done title={isNew ? 'Добавить' : 'Готово'} onClick={save} disabled={!d.title.trim() || d.balance <= 0 || (!kubyshka && d.monthlyPayment <= 0)} />}>
    <Section><SelectRow title="Вид" value={d.kind} options={(Object.keys(DEBT_KINDS) as DebtKind[]).map(k => [k, DEBT_KINDS[k].title])} onChange={kind => set({ kind })} />
      <TextRow placeholder="Название, например «Ипотека»" value={d.title} onChange={title => set({ title })} /><TextRow placeholder="Банк или человек" value={d.lender} onChange={lender => set({ lender })} /></Section>
    <Section footer="Остаток и ставку можно посмотреть в приложении банка. По ним iMoney посчитает, когда долг закроется и сколько уйдёт на проценты.">
      <AmountRow title={kubyshka ? 'Лимит Кубышки' : credit ? 'Кредитный лимит' : 'Сумма кредита'} value={d.principal} onChange={principal => set({ principal })} />
      <AmountRow title={card ? 'Задолженность' : 'Остаток долга'} value={d.balance} onChange={balance => set({ balance })} />
      {!kubyshka && <AmountRow title={credit ? 'Минимальный платёж' : 'Платёж в месяц'} value={d.monthlyPayment} onChange={monthlyPayment => set({ monthlyPayment })} />}
      {d.kind !== 'installment' && <AmountRow unit="" title={card ? 'Ставка после льготного, %' : 'Ставка, % годовых'} value={d.rate} onChange={rate => set({ rate })} />}
      {!kubyshka && <DateRow title="Следующий платёж" value={d.nextPayment} onChange={nextPayment => set({ nextPayment })} />}
      {card && <ToggleRow title={kubyshka ? 'Есть срок без процентов' : 'Идёт льготный период'} on={d.graceEnds !== undefined} onChange={setGrace} />}
      {card && d.graceEnds !== undefined && <DateRow title="Без процентов до" value={d.graceEnds} onChange={graceEnds => set({ graceEnds })} />}</Section>
    {kubyshka ? <Section footer="Деньги из Кубышки не считаются доходом, а погашение — тратой или накоплениями: покупки за её счёт уже учтены как траты с карты."><Row icon="sparkle.magnifyingglass"><span class="sub" style={{ color: 'inherit' }}>Операции Кубышки iMoney находит в выписках сам — по названию.</span></Row></Section>
      : credit ? <Section header="Карта в выписках" footer="По этим цифрам iMoney найдёт операции кредитки: покупки останутся тратами, а пополнения кредитки с других счетов станут погашением долга, а не переводом между счетами.">
        <TextRow numeric placeholder="Последние 4 цифры или номер договора" value={d.cardDigits ?? ''} onChange={v => set({ cardDigits: digits(v).slice(0, 20) })} /></Section>
        : <Section footer="Необязательно. Если указать, iMoney будет отмечать, что платёж в этом месяце уже прошёл."><TextRow placeholder="Название платежа в выписке" value={d.match} onChange={match => set({ match })} /></Section>}
    {!isNew && <Section><Row red title="Удалить" onClick={() => nav.close(() => {
      // Экран удалённого долга тоже закрываем
      if (nav.live.length) nav.back(1, () => store.deleteDebt(d.id)); else store.deleteDebt(d.id)
    })} /></Section>}
  </Page>
}
