import { monthStats, spentOn, sum } from '../model/analytics'
import { CATEGORY } from '../model/category'
import { debtsTotal } from '../model/debts'
import { count, day, dayYear, money, month, plural } from '../model/fmt'
import { type PlanSummary, isPlannedPaid, isRecurringPaid, monthForecast, monthly, nextDate, planSummary, plannedIn, suggestedRecurring, upcomingPlanned } from '../model/plan'
import { store } from '../ui/app'
import { Icon } from '../ui/icons'
import { Badge, Lines, Num, Page, Progress, Ring, Row, Section, Swipe, deleteAction, hue } from '../ui/kit'
import { DebtRow, loadAdvice, openDebts, openPayoff } from './debts'
import { GoalsSection, editIncome, editLimit, editPlanned, editRecurring, editSavings, showAutoPlan, showSuggestions } from './editors'

export const planParts = (p: PlanSummary): [string, number, string][] => [['Регулярные платежи', p.recurring, hue('blue')], ['Разовые расходы', p.planned, hue('purple')], ['Кредиты', p.debts, hue('red')], ['Лимиты', p.limits, hue('orange')], ['Накопления', p.savings, hue('green')], ['Не распределено', Math.max(p.free, 0), 'var(--gray4)']]
/** Доля накоплений — вместе с тем, что осталось */
export function ruleShares() {
  const s = monthStats(store.transactions, store.month), income = Math.max(s.income, 1)
  return { needs: s.byGroup.needs / income, wants: s.byGroup.wants / income, savings: (s.byGroup.savings + Math.max(s.balance, 0)) / income }
}

export function Plan() {
  const stats = monthStats(store.transactions, store.month), plan = planSummary(store), forecast = monthForecast(store), found = suggestedRecurring(store), title = month(store.month).toLowerCase()
  const planned = upcomingPlanned(store).map(p => ({ p, paid: isPlannedPaid(p, store.transactions) })).sort((a, b) => Number(a.paid) - Number(b.paid))
  const thisMonth = sum(plannedIn(store, store.month), p => p.amount), perMonth = sum(store.recurring, monthly), shares = ruleShares()
  const rings: [string, number, number, string, string][] = [['Обязательное', shares.needs, 0.5, '#fa124f', '#fa124f'], ['Желания', shares.wants, 0.3, '#99fa00', 'light-dark(#5cad00, #99fa00)'], ['Накопления', shares.savings, 0.2, '#00d9f2', 'light-dark(#00a3c4, #00d9f2)']]
  return <Page title="План" large>
    <Section header="Распределение дохода" warn={plan.free < 0 ? 'red' : undefined} footer={plan.free < 0 ? `План больше дохода на ${money(-plan.free)}. Уменьшите лимиты или накопления.` : plan.free > 0 && `Нераспределённые ${money(plan.free)} можно отправить в накопления или задать на них лимиты.`}>
      <Row class="column"><div><p class="caption">{plan.isExpected ? 'Ожидаемый доход' : `Доход за ${title}`}</p><p class="hero"><Num value={plan.income} format={money} /></p></div>
        <div class="distribution">{planParts(plan).map(([name, v, color]) => v > 0 && <i key={name} style={{ flex: `${v} 1 0`, background: color }} />)}</div>
        <div class="parts">{planParts(plan).map(([name, v, color]) => <div key={name}><i style={{ background: color }} /><span>{name}</span><span><Num value={v} format={money} /></span></div>)}</div></Row>
      <Row button icon="wand.and.stars" title="Распределить автоматически" onClick={showAutoPlan} />
      <Row icon="banknote" title="Доход для плана" value={plan.isExpected ? 'Ожидаемый' : 'Фактический'} onClick={editIncome} /></Section>
    {forecast && <Section><Row class="column"><div><p class="caption">Можно тратить сегодня</p><p class={'hero big' + (forecast.perDay > 0 ? '' : ' red')}><Num value={forecast.perDay} format={money} /></p>
      <p class="sub">Чтобы уложиться в доход до конца месяца. {plural(forecast.daysLeft, 'Остался', 'Осталось', 'Осталось')} {count(forecast.daysLeft, 'день', 'дня', 'дней')}.</p></div></Row></Section>}
    <Section header="Кредиты и рассрочки" footer={loadAdvice(plan.debtLoad)}>{store.debts.slice(0, 4).map(d => <DebtRow key={d.id} debt={d} />)}
      {store.debts.some(d => d.balance > 0) && <Row icon="chart.line.downtrend.xyaxis" title="Стратегия погашения" chevron onClick={openPayoff} />}
      <Row icon={store.debts.length ? 'list.bullet' : 'plus.circle.fill'} title={store.debts.length ? 'Все кредиты и рассрочки' : 'Добавить кредит или рассрочку'} value={money(debtsTotal(store))} chevron onClick={openDebts} /></Section>
    <Section header="Лимиты на месяц" footer="Сколько готовы потратить на категорию. Полоса становится оранжевой после 80% и красной, когда лимит превышен.">
      {store.limits.map(l => { const spent = spentOn(stats, l.category), share = spent / l.amount
        return <Swipe key={l.category} trailing={[deleteAction(() => store.setLimit(l.category))]}><Row inset={58} before={<Badge category={l.category} />} onClick={() => editLimit(l.category)}><span class="lines"><span class="category-line"><span class="one-line">{CATEGORY[l.category].title}</span>
          <span class={'sub ' + (share > 1 ? 'red' : '')} style={{ whiteSpace: 'nowrap' }}>{money(spent)} из {money(l.amount)}</span></span><Progress value={share} color={hue(share > 1 ? 'red' : share > 0.8 ? 'orange' : CATEGORY[l.category].color)} /></span></Row></Swipe> })}
      <Row button icon="plus.circle.fill" title="Добавить лимит" onClick={() => editLimit()} /></Section>
    <Section header="Регулярные платежи" footer={`Итого ${money(perMonth)} в месяц, ${money(perMonth * 12)} в год.`}>
      {store.recurring.map(p => { const paid = isRecurringPaid(p, store.month, store.transactions)
        return <Swipe key={p.id} trailing={[deleteAction(() => store.deleteRecurring(p.id))]}><Row inset={58} before={<Badge category={p.category} />} onClick={() => editRecurring(p)}><Lines title={p.title} color={paid ? 'green' : undefined} text={paid ? 'Оплачен в этом месяце' : `Следующий — ${day(nextDate(p))}`} />
          <span class="secondary">{money(p.amount)}</span>{paid && <Icon name="checkmark.circle.fill" size={17} color={hue('green')} />}</Row></Swipe> })}
      {found.length > 0 && <Row button icon="sparkles" title="Найдено в выписках" value={found.length} onClick={showSuggestions} />}
      <Row button icon="plus.circle.fill" title="Добавить платёж" onClick={() => editRecurring()} /></Section>
    <Section header="Разовые расходы" footer={thisMonth > 0 ? `За ${title} — ${money(thisMonth)}. Пока расход не оплачен, его сумма откладывается из «можно тратить сегодня».` : 'Отпуск, подарки, страховка — покупки на определённую дату. Они попадут в план своего месяца.'}>
      {planned.map(({ p, paid }) => <Swipe key={p.id} leading={[{ title: p.done ? 'Не оплачено' : 'Оплачено', icon: 'checkmark', color: 'green', run: () => store.togglePlanned(p.id) }]} trailing={[deleteAction(() => store.deletePlanned(p.id))]}>
        <Row inset={58} before={<Badge category={p.category} />} onClick={() => editPlanned(p)}><Lines title={p.title} color={paid ? 'green' : undefined} text={paid ? 'Оплачено' : dayYear(p.date)} /><span class="secondary" style={paid ? { textDecoration: 'line-through' } : undefined}>{money(p.amount)}</span>
          {paid && <Icon name="checkmark.circle.fill" size={17} color={hue('green')} />}</Row></Swipe>)}
      <Row button icon="plus.circle.fill" title="Добавить расход" onClick={() => editPlanned()} /></Section>
    <Section header="Накопления" footer="Переводы в копилку, на накопительный счёт и вклад. Лучше откладывать сразу в день зарплаты.">
      <Row title="Откладывать в месяц" value={money(plan.savings)} onClick={editSavings} />
      {plan.savings > 0 && <Row class="column"><span class="sub" style={{ color: 'inherit' }}>Отложено {money(stats.byGroup.savings)} из {money(plan.savings)}</span><Progress value={stats.byGroup.savings / plan.savings} color={hue('green')} /></Row>}</Section>
    <GoalsSection />
    <Section header="Правило 50 / 30 / 20" footer="Доля дохода за месяц. Первые два кольца лучше не замыкать, третье — замкнуть."><Row><div class="rings-row"><div class="rings">{rings.map(([name, v, target, color], i) => <Ring key={name} share={v / target} color={color} shade={0.22} size={120 - i * 37.2} width={15.6} />)}</div>
      <div class="rings-legend">{rings.map(([name, v, target, , color]) => <div key={name}><b>{name}</b><strong style={{ color }}>{Math.round(v * 100)}% / {target * 100}%</strong></div>)}</div></div></Row></Section>
  </Page>
}
