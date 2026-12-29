import { useState } from 'preact/hooks'
import { counterparty, expenseValue, groupBy, inMonth, inRange, type Range, sum } from '../model/analytics'
import { CATEGORY, type Category, EXPENSES, INCOMES, isExpense, isIncome, isInternal } from '../model/category'
import { startOfDay } from '../model/dates'
import { count, dateTime, dayTitle, exact, money, month } from '../model/fmt'
import { BANKS, type Transaction } from '../model/types'
import { store } from '../ui/app'
import { Icon } from '../ui/icons'
import { Badge, Done, Empty, Lines, Page, Picker, Row, Section, Swipe, Toggle, TransactionRow, hue } from '../ui/kit'
import { nav, overlay } from '../ui/nav'
import { Ask, Sparkle } from './ask'

export type Filter = 'all' | 'expenses' | 'income' | 'own' | 'unsorted'
export const FILTERS: [Filter, string][] = [['all', 'Все'], ['expenses', 'Расходы'], ['income', 'Доходы'], ['own', 'Переводы себе'], ['unsorted', 'Без категории']]
const matches = (f: Filter, c: Category) => f === 'all' || (f === 'expenses' ? isExpense(c) : f === 'income' ? isIncome(c) : f === 'own' ? isInternal(c) : ['transfersOut', 'transfersIn', 'otherExpense', 'otherIncome'].includes(c))
/** Операции месяца по дням, новые сверху */
export function operationDays(filter: Filter, query: string): [number, Transaction[]][] {
  const q = query.trim().toLowerCase()
  const items = inMonth(store.transactions, store.month).filter(t => matches(filter, t.category) && (!q || t.title.toLowerCase().includes(q) || CATEGORY[t.category].title.toLowerCase().includes(q)))
  return [...groupBy(items.sort((a, b) => b.date - a.date), t => startOfDay(t.date))]
}
export const openTransaction = (id: string) => nav.push(() => <TransactionDetail id={id} />)

export function Operations() {
  const [query, setQuery] = useState(''), [filter, setFilter] = useState<Filter>('all')
  const days = operationDays(filter, query)
  const unclear = inMonth(store.transactions, store.month).filter(t => ['transfersOut', 'otherExpense', 'otherIncome'].includes(t.category) && !t.isManual).length
  return <Page title="Операции" large trailing={<span class="bar-icon" style={{ position: 'relative' }}><Icon name={'line.horizontal.3.decrease.circle' + (filter === 'all' ? '' : '.fill')} size={21} />
    <Picker label="Показать" value={filter} options={FILTERS} onChange={setFilter} /></span>}>
    <label class="search"><Icon name="magnifyingglass" size={15} /><input type="search" enterkeyhint="search" placeholder="Магазин, получатель, категория" aria-label="Поиск" value={query} onInput={e => setQuery(e.currentTarget.value)} />
      {query && <button aria-label="Очистить" onClick={() => setQuery('')}><Icon name="xmark.circle.fill" size={15} /></button>}</label>
    {unclear > 0 && !query && <Section><Row inset={56} onClick={() => nav.sheet(() => <Ask task="unclear" />)}><Sparkle size={26} />
      <Lines title="Разобрать непонятные операции" text={`${count(unclear, 'операция', 'операции', 'операций')} без понятной категории`} /></Row></Section>}
    {days.map(([day, list]) => <Section key={day} header={dayTitle(day)}>{list.map(t => <Swipe key={t.id}
      trailing={[{ title: 'Категория', icon: 'tag', color: 'indigo', run: () => pickCategory(t.id) }]}
      menu={[{ title: 'Изменить категорию', icon: 'tag', run: () => pickCategory(t.id) }, { title: 'Скопировать сумму', icon: 'doc.on.doc', run: () => void navigator.clipboard?.writeText(exact(t.amount)).catch(() => overlay.notify('Браузер не дал скопировать')) }]}>
      <TransactionRow t={t} onClick={() => openTransaction(t.id)} /></Swipe>)}</Section>)}
    {!days.length && (!store.transactions.length ? <Empty icon="tray" title="Нет операций" text="Загрузите выписку на вкладке «Счета»." />
      : query ? <Empty icon="magnifyingglass" title={`Нет результатов: «${query}»`} text="Проверьте, нет ли опечатки, или попробуйте другой запрос." />
        : <Empty icon="tray" title="Нет операций" text={`За ${month(store.month).toLowerCase()} таких операций нет.`} />)}
  </Page>
}
const pickCategory = (id: string) => nav.sheet(() => <CategoryPicker id={id} closeOnPick />, true)

export function TransactionDetail({ id }: { id: string }) {
  const t = store.transactions.find(x => x.id === id)
  if (!t) return <Page title="Операция" />
  const name = counterparty(t), rule = store.rules.find(r => r.match === name)
  return <Page title="Операция">
    <div class="detail-top"><Badge category={t.category} size={64} /><b class="hero big">{exact(t.amount, t.amount > 0)}</b><b>{t.title}</b><span class="sub">{dateTime(t.date)}</span></div>
    <Section footer={`Операции от «${name}» будут сами попадать в эту категорию, в том числе из новых выписок.`}>
      <Row title="Категория" value={CATEGORY[t.category].title} chevron onClick={() => nav.push(() => <CategoryPicker id={id} />)} />
      <Row title="Применять к будущим"><Toggle label="Применять к будущим" on={!!rule} onChange={on => on ? store.setCategory(t.category, id, true) : rule && store.deleteRule(rule.id)} /></Row>
    </Section>
    <Section header="Подробности">
      <Row title="Банк" value={BANKS[t.bank].title} />
      {t.card && <Row title="Карта" value={t.card} />}{t.bankCategory && <Row title="Категория банка" value={t.bankCategory} />}{t.mcc && <Row title="MCC" value={t.mcc} />}
    </Section>
  </Page>
}

export function CategoryPicker({ id, closeOnPick }: { id: string; closeOnPick?: boolean }) {
  const t = store.transactions.find(x => x.id === id)
  if (!t) return <Page title="Категория" />
  const row = (c: Category) => <Row key={c} inset={58} before={<Badge category={c} />} title={CATEGORY[c].title} onClick={() => {
    const set = () => store.setCategory(c, id, store.rules.some(r => r.match === counterparty(t)))
    if (closeOnPick) nav.close(set); else set()
  }}>{c === t.category && <Icon name="checkmark" size={16} color={hue('blue')} />}</Row>
  return <Page title="Категория" trailing={closeOnPick && <Done />}>
    <Section>{(t.amount < 0 ? EXPENSES : INCOMES).map(row)}</Section>
    <Section footer="Переводы между своими картами не считаются ни расходом, ни доходом.">{row('internalTransfer')}</Section>
  </Page>
}

/** Операции одной категории за период сводки */
export function CategoryDetail({ category, range, subtitle }: { category: Category; range: Range; subtitle: string }) {
  const items = store.transactions.filter(t => t.category === category && inRange(t.date, range)).sort((a, b) => b.date - a.date)
  return <Page title={CATEGORY[category].title} large>
    <Section><Row><Badge category={category} size={52} /><span class="lines"><b style={{ fontSize: 28, lineHeight: '34px', fontWeight: 700 }}>{money(sum(items, expenseValue))}</b>
      <span class="sub">{count(items.length, 'операция', 'операции', 'операций')} · {subtitle}</span></span></Row></Section>
    {items.length > 0 && <Section header="Операции">{items.map(t => <TransactionRow key={t.id} t={t} onClick={() => openTransaction(t.id)} />)}</Section>}
  </Page>
}
