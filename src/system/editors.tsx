import { useState } from 'preact/hooks'
import { monthStats, spentOn, sum } from '../model/analytics'
import { CATEGORY, type Category, EXPENSES, type Hue } from '../model/category'
import { addMonths, clock, monthsBetween, startOfDay } from '../model/dates'
import { money, month, monthGenitiveYear } from '../model/fmt'
import { PERIODS, goalReached, goalShare, goalLeft, goalMonthly, goalsMonthly, lastThreeMonths, planSummary, suggestedPlan, suggestedRecurring } from '../model/plan'
import { normalize, uuid } from '../model/text'
import type { Period, PlannedExpense, RecurringPayment, SavingsGoal } from '../model/types'
import { store } from '../ui/app'
import { Icon } from '../ui/icons'
import { AmountRow, Badge, BigAmount, Cancel, DateRow, Done, Empty, Lines, Page, Ring, Row, Section, SelectRow, Swipe, TextRow, ToggleRow, deleteAction, hue } from '../ui/kit'
import { nav } from '../ui/nav'

const CATEGORY_OPTIONS = EXPENSES.map(c => [c, CATEGORY[c].title] as [Category, string])
const Delete = ({ title, run }: { title: string; run: () => void }) => <Section><Row red title={title} onClick={() => nav.close(run)} /></Section>

export function AmountEditor({ title, caption, value, onSave }: { title: string; caption: string; value: number; onSave: (v: number) => void }) {
  const [amount, setAmount] = useState(value)
  return <Page title={title} leading={<Cancel />} trailing={<Done onClick={() => onSave(amount)} />}><Section footer={caption}><BigAmount value={amount} onChange={setAmount} /></Section></Page>
}
export const editSavings = () => nav.sheet(() => <AmountEditor title="Накопления" caption="Сколько откладывать каждый месяц" value={store.incomePlan.savings} onSave={v => store.setSavings(v)} />, true)

function IncomeEditor() {
  const actual = monthStats(store.transactions, store.month).income, expected = store.incomePlan.expectedIncome
  const [manual, setManual] = useState(expected !== undefined), [amount, setAmount] = useState(expected ?? actual)
  return <Page title="Доход для плана" leading={<Cancel />} trailing={<Done onClick={() => store.setExpectedIncome(manual ? amount : undefined)} />}>
    <Section footer={manual ? 'Удобно, если зарплата ещё не пришла: план строится заранее.' : 'План строится по фактическим поступлениям из выписок, без переводов между своими счетами.'}>
      <ToggleRow title="Задать вручную" on={manual} onChange={setManual} />
      {manual ? <BigAmount value={amount} onChange={setAmount} /> : <Row title={`Доход за ${month(store.month).toLowerCase()}`} value={money(actual)} />}</Section></Page>
}
export const editIncome = () => nav.sheet(() => <IncomeEditor />, true)

function LimitEditor({ category: initial }: { category?: Category }) {
  const [category, setCategory] = useState<Category | ''>(initial ?? ''), [amount, setAmount] = useState(store.limits.find(l => l.category === initial)?.amount ?? 0)
  const months = lastThreeMonths(store).filter(s => s.expenses > 0), average = category && months.length ? sum(months, s => spentOn(s, category)) / months.length : 0
  return <Page title={initial ? CATEGORY[initial].title : 'Новый лимит'} leading={<Cancel />} trailing={<Done title={initial ? 'Готово' : 'Добавить'} disabled={!category || amount <= 0} onClick={() => category && store.setLimit(category, amount)} />}>
    <Section><SelectRow title="Категория" value={category} options={initial ? CATEGORY_OPTIONS : [['', 'Не выбрана'], ...CATEGORY_OPTIONS]} onChange={setCategory} disabled={!!initial} /></Section>
    <Section footer={category && average > 0 && `В среднем на «${CATEGORY[category].title}» уходит ${money(average)} в месяц.`}><BigAmount value={amount} onChange={setAmount} /></Section>
    {initial && <Delete title="Удалить лимит" run={() => store.setLimit(initial)} />}</Page>
}
export const editLimit = (category?: Category) => nav.sheet(() => <LimitEditor category={category} />)

function RecurringEditor({ payment, isNew }: { payment: RecurringPayment; isNew: boolean }) {
  const [p, setP] = useState(payment), set = (change: Partial<RecurringPayment>) => setP(old => ({ ...old, ...change }))
  return <Page title={isNew ? 'Новый платёж' : 'Платёж'} leading={<Cancel />} trailing={<Done title={isNew ? 'Добавить' : 'Готово'} disabled={!p.title.trim() || p.amount <= 0} onClick={() => store.saveRecurring({ ...p, match: p.match || normalize(p.title) })} />}>
    <Section><TextRow placeholder="Название" value={p.title} onChange={title => set({ title })} /><BigAmount value={p.amount} onChange={amount => set({ amount })} /></Section>
    <Section footer={`В месяц: ${money(PERIODS[p.period].perMonth(p.amount))}. Когда платёж появится в выписке, он отметится как оплаченный.`}>
      <SelectRow title="Категория" value={p.category} options={CATEGORY_OPTIONS} onChange={category => set({ category })} />
      <SelectRow title="Повтор" value={p.period} options={(Object.keys(PERIODS) as Period[]).map(k => [k, PERIODS[k].title])} onChange={period => set({ period })} />
      <DateRow title="Дата платежа" value={p.startDate} onChange={startDate => set({ startDate })} /></Section>
    {!isNew && <Delete title="Удалить платёж" run={() => store.deleteRecurring(p.id)} />}</Page>
}
export function editRecurring(payment?: RecurringPayment) {
  const p = payment ?? { id: uuid(), title: '', amount: 0, category: 'housing', period: 'monthly', startDate: clock.now(), match: '' }
  nav.sheet(() => <RecurringEditor payment={p} isNew={!payment} />)
}

function PlannedEditor({ expense, isNew }: { expense: PlannedExpense; isNew: boolean }) {
  const [p, setP] = useState(expense), set = (change: Partial<PlannedExpense>) => setP(old => ({ ...old, ...change }))
  return <Page title={isNew ? 'Новый расход' : 'Разовый расход'} leading={<Cancel />} trailing={<Done title={isNew ? 'Добавить' : 'Готово'} disabled={!p.title.trim() || p.amount <= 0} onClick={() => store.savePlanned(p)} />}>
    <Section><TextRow placeholder="Название" value={p.title} onChange={title => set({ title })} /><BigAmount value={p.amount} onChange={amount => set({ amount })} /></Section>
    <Section footer="Когда в выписке рядом с этой датой появится трата этой категории на похожую сумму, расход отметится оплаченным сам.">
      <SelectRow title="Категория" value={p.category} options={CATEGORY_OPTIONS} onChange={category => set({ category })} />
      <DateRow title="Дата" value={p.date} onChange={date => set({ date })} /><ToggleRow title="Уже оплачено" on={p.done} onChange={done => set({ done })} /></Section>
    {!isNew && <Delete title="Удалить расход" run={() => store.deletePlanned(p.id)} />}</Page>
}
export function editPlanned(expense?: PlannedExpense) {
  const p = expense ?? { id: uuid(), title: '', amount: 0, category: 'gifts', date: clock.now(), done: false }
  nav.sheet(() => <PlannedEditor expense={p} isNew={!expense} />)
}

function SuggestedPayments() {
  const list = suggestedRecurring(store)
  return <Page title="Найдено в выписках" trailing={<Done />}>
    {list.length ? <Section footer="Платежи одному получателю примерно на одну сумму раз в месяц.">{list.map(s => <Row key={s.match} inset={58} before={<Badge category={s.category} />}><Lines title={s.title} text={`${money(s.amount)} каждый месяц`} />
      <button class="capsule" onClick={() => store.saveRecurring(s)}>Добавить</button></Row>)}</Section>
      : <Empty icon="checkmark.circle" title="Все добавлены" text="Новых регулярных платежей в выписках нет." />}</Page>
}
export const showSuggestions = () => nav.sheet(() => <SuggestedPayments />)

function AutoPlan() {
  const plan = suggestedPlan(store), s = planSummary(store), left = s.income - s.recurring - plan.savings - sum(plan.limits, l => l.amount)
  return <Page title="Предлагаемый план" leading={<Cancel />} trailing={<Done title="Применить" onClick={() => store.applySuggestedPlan()} />}>
    <Section footer="Накопления — по правилу 50/30/20, лимиты — по средним тратам за три прошлых месяца. Если не помещаются в доход, лимиты уменьшаются поровну.">
      <Row title="Доход" value={money(s.income)} /><Row title="Регулярные платежи" value={money(s.recurring)} /><Row title="Накопления — 20%" value={money(plan.savings)} /><Row title="Останется свободно" value={money(left)} /></Section>
    {plan.limits.length > 0 && <Section header="Лимиты">{plan.limits.map(l => <Row key={l.category} inset={58} before={<Badge category={l.category} />} title={CATEGORY[l.category].title} value={money(l.amount)} />)}</Section>}</Page>
}
export const showAutoPlan = () => nav.sheet(() => <AutoPlan />, true)

// MARK: Цели
const COLORS: Hue[] = ['blue', 'green', 'orange', 'pink', 'purple', 'teal']
const SYMBOLS: [string, string][] = [['airplane', 'Самолёт'], ['lifepreserver.fill', 'Спасательный круг'], ['house.fill', 'Дом'], ['car.fill', 'Машина'], ['graduationcap.fill', 'Учёба'], ['gift.fill', 'Подарок'], ['laptopcomputer', 'Ноутбук'], ['heart.fill', 'Сердце'], ['star.fill', 'Звезда']]
const goalColor = (g: SavingsGoal) => hue(COLORS[g.colorIndex % COLORS.length]!)

function GoalEditor({ goal, isNew }: { goal: SavingsGoal; isNew: boolean }) {
  const [g, setG] = useState(goal), set = (change: Partial<SavingsGoal>) => setG(old => ({ ...old, ...change }))
  const months = g.deadline === undefined ? 0 : Math.max(monthsBetween(clock.now(), g.deadline), 1)
  return <Page title={isNew ? 'Новая цель' : goal.title} leading={<Cancel />} trailing={<Done title={isNew ? 'Добавить' : 'Готово'} disabled={!g.title.trim() || g.target <= 0} onClick={() => store.saveGoal(g)} />}>
    <Section><TextRow placeholder="Например, «Отпуск»" value={g.title} onChange={title => set({ title })} /><AmountRow title="Нужно" value={g.target} onChange={target => set({ target })} /><AmountRow title="Уже отложено" value={g.saved} onChange={saved => set({ saved })} /></Section>
    <Section footer={months > 0 && g.target > g.saved && `Откладывайте ${money((g.target - g.saved) / months)} в месяц.`}>
      <ToggleRow title="Срок" on={g.deadline !== undefined} onChange={on => setG(old => { const { deadline: _, ...rest } = old; return on ? { ...rest, deadline: addMonths(clock.now(), 6) } : rest })} />
      {g.deadline !== undefined && <DateRow title="К дате" value={g.deadline} min={startOfDay(clock.now())} onChange={deadline => set({ deadline })} />}</Section>
    <Section header="Значок"><Row><div class="palette">{COLORS.map((c, i) => <button key={c} aria-label={`Цвет ${i + 1}`} aria-pressed={g.colorIndex === i} class={g.colorIndex === i ? 'on' : ''} onClick={() => set({ colorIndex: i })}><i style={{ background: hue(c) }} /></button>)}
      {SYMBOLS.map(([s, name]) => <button key={s} aria-label={name} aria-pressed={g.symbol === s} style={g.symbol === s ? { color: goalColor(g) } : undefined} onClick={() => set({ symbol: s })}><Icon name={s} size={20} /></button>)}</div></Row></Section>
    {!isNew && <Delete title="Удалить цель" run={() => store.deleteGoal(g.id)} />}</Page>
}
function editGoal(goal?: SavingsGoal) {
  const g = goal ?? { id: uuid(), title: '', symbol: 'star.fill', target: 0, saved: 0, deadline: addMonths(clock.now(), 6), colorIndex: 0 }
  nav.sheet(() => <GoalEditor goal={g} isNew={!goal} />)
}
export function GoalsSection({ header = 'Цели' }: { header?: string }) {
  const need = goalsMonthly(store)
  return <Section header={header} warn={need > store.incomePlan.savings ? 'orange' : undefined} footer={need > 0 && `Чтобы успеть ко всем срокам, откладывайте ${money(need)} в месяц. В плане сейчас ${money(store.incomePlan.savings)}.`}>
    {store.goals.map(g => {
      const done = goalReached(g), monthly = goalMonthly(g)
      const add = () => nav.sheet(() => <AmountEditor title={g.title} caption="Сколько отложили на эту цель" value={0} onSave={v => store.contribute(v, g.id)} />, true)
      return <Swipe key={g.id} leading={[{ title: 'Пополнить', icon: 'plus', color: 'green', run: add }]} trailing={[deleteAction(() => store.deleteGoal(g.id))]}>
        <Row inset={68} onClick={() => editGoal(g)}><Ring share={goalShare(g)} color={goalColor(g)} size={40} width={5}><Icon name={done ? 'checkmark' : g.symbol} size={14} /></Ring>
          <Lines title={g.title} color={done ? 'green' : undefined} text={done ? 'Цель достигнута' : monthly !== undefined ? `${money(monthly)} в месяц · до ${monthGenitiveYear(g.deadline!)}` : `Осталось ${money(goalLeft(g))}`} />
          <span class="lines end"><span>{money(g.saved)}</span><small>из {money(g.target)}</small></span></Row></Swipe> })}
    <Row button icon="plus.circle.fill" title="Новая цель" onClick={() => editGoal()} />
  </Section>
}
export const Goals = () => <Page title="Цели" large><GoalsSection header="" /></Page>
