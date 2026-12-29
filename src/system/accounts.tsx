import { useState } from 'preact/hooks'
import { expenseValue, inMonth, incomeValue, monthStats, sum } from '../model/analytics'
import { count, money, month } from '../model/fmt'
import { settings } from '../model/storage'
import { digits } from '../model/text'
import { BANKS, type Bank } from '../model/types'
import { DESIGNS, type Design, look, redraw, store } from '../ui/app'
import { askDeleteAll, lastCopy, loadCopy, pickStatements, saveCopy } from '../ui/files'
import { Icon } from '../ui/icons'
import { BarButton, Lines, Page, Row, Section, Swipe, ToggleRow, TransactionRow, deleteAction } from '../ui/kit'
import { nav, overlay } from '../ui/nav'
import { AISettings, Sparkle } from './ask'
import { HowTo, Rules } from './learn'
import { openTransaction } from './operations'
import { Cashback, Tax } from './reports'

const WalletCard = ({ bank, onClick }: { bank: Bank; onClick?: () => void }) => {
  const spent = monthStats(store.transactions, store.month).byBank[bank] ?? 0, card = digits(store.transactions.find(t => t.bank === bank)?.card ?? '').slice(-4)
  const body = <><span class="wallet-top"><span>{BANKS[bank].title}</span><span class="bank-logo">{BANKS[bank].short}</span></span>
    <span class="wallet-bottom"><span><small>Расходы за месяц</small><strong>{money(spent)}</strong></span>{card && <span style={{ opacity: 0.8 }}>•• {card}</span>}</span></>
  return onClick ? <button class={`wallet-card ${bank}`} onClick={onClick}>{body}</button> : <div class={`wallet-card ${bank}`}>{body}</div>
}
const bankItems = (bank: Bank) => inMonth(store.transactions, store.month).filter(t => t.bank === bank).sort((a, b) => b.date - a.date)
const Figures = ({ bank }: { bank: Bank }) => { const items = bankItems(bank)
  return <div class="figures"><div><small>Пришло</small><b class="green">{money(sum(items, incomeValue))}</b></div><div><small>Ушло</small><b>{money(sum(items, expenseValue))}</b></div><div><small>Операций</small><b class="secondary">{items.length}</b></div></div> }

function BankScreen({ bank }: { bank: Bank }) {
  const items = bankItems(bank)
  return <Page title={BANKS[bank].title}><div class="wallet" style={{ paddingTop: 12 }}><WalletCard bank={bank} /></div><Section><Figures bank={bank} /></Section>
    <Section header={`Операции за ${month(store.month).toLowerCase()}`}>{items.map(t => <TransactionRow key={t.id} t={t} onClick={() => openTransaction(t.id)} />)}{!items.length && <Row title={<span class="secondary">Операций нет</span>} />}</Section></Page>
}

export function Accounts() {
  const [open, setOpen] = useState<Bank>(), banks = (Object.keys(BANKS) as Bank[]).filter(b => store.transactions.some(t => t.bank === b))
  const bank = open && banks.includes(open) ? open : undefined
  const add = <BarButton icon="plus" label="Загрузить выписку" onClick={() => pickStatements()} />
  if (bank) { const items = bankItems(bank)
    return <Page title="Счета" large leading={<button class="text-button bold" onClick={() => setOpen(undefined)}>Готово</button>} trailing={add}>
      <WalletCard bank={bank} onClick={() => setOpen(undefined)} />
      <div class="bank-open" style={{ paddingTop: 14 }}><div class="card list"><Figures bank={bank} />{items.slice(0, 5).map(t => <TransactionRow key={t.id} t={t} onClick={() => openTransaction(t.id)} />)}
        {items.length ? <Row title="Все операции" chevron onClick={() => nav.push(() => <BankScreen bank={bank} />)} /> : <p class="sub" style={{ textAlign: 'center', padding: 14 }}>За {month(store.month).toLowerCase()} операций нет</p>}</div></div>
      <div class="wallet wallet-rest">{banks.filter(b => b !== bank).map(b => <WalletCard key={b} bank={b} onClick={() => setOpen(b)} />)}</div></Page> }
  return <Page title="Счета" large trailing={add}>
    {banks.length > 0 && <div class="wallet">{banks.map(b => <WalletCard key={b} bank={b} onClick={() => setOpen(b)} />)}</div>}
    <Section header="Выписки" footer="PDF или CSV Т-Банка, PDF Сбера. Повторная загрузка той же выписки не создаёт дублей. Файлы разбираются прямо здесь и никуда не отправляются.">
      {store.imports.map(r => { const remove = deleteAction(() => store.deleteImport(r.id))
        return <Swipe key={r.id} trailing={[remove]}><Row inset={54} icon={/pdf$/i.test(r.fileName) ? 'doc.richtext' : 'tablecells'} onClick={e => overlay.openMenu(e.currentTarget, [{ ...remove, title: 'Удалить выписку' }])}>
          <Lines title={r.fileName} text={`${BANKS[r.bank].title} · ${count(r.added, 'операция', 'операции', 'операций')}`} /></Row></Swipe> })}
      <Row button icon="plus.circle.fill" title="Загрузить выписку" onClick={() => pickStatements()} /></Section>
    <Section header="Копия данных" footer={<>{lastCopy()} Данные хранятся только в этом браузере: если удалить иконку с экрана «Домой» или очистить данные сайта, они пропадут. Сохраняйте копию в «Файлы» — из неё всё можно вернуть.</>}>
      <Row button icon="square.and.arrow.up" title="Сохранить копию в файл" onClick={() => void saveCopy()} /><Row button icon="arrow.down.doc" title="Загрузить копию из файла" onClick={loadCopy} /></Section>
    <Section header="Оформление" footer="Глянцевое — в духе iPhone начала 2010-х: выпуклые кнопки, колесо категорий, фон в полоску. Оба оформления сами становятся светлыми или тёмными вместе с телефоном."><Row><LookPicker /></Row></Section>
    <Section><Row chevron before={<span class="row-icon"><Sparkle size={21} /></span>} title="Помощник iMoney" onClick={() => nav.push(() => <AISettings />)} inset={54} /></Section>
    <Section><Row chevron icon="arrow.uturn.backward.circle.fill" title="Кэшбэк и проценты" onClick={() => nav.push(() => <Cashback />)} /><Row chevron icon="percent" title="Налоговый вычет" onClick={() => nav.push(() => <Tax />)} /></Section>
    <Section header="Уведомления" footer={REMINDER_TEXT}><RemindersRow /></Section>
    <Section header="Как выгрузить выписку"><Row chevron icon="doc.richtext" title="Т-Банк — PDF или CSV" onClick={() => nav.push(() => <HowTo bank="tbank" />)} /><Row chevron icon="doc.richtext" title="Сбер — PDF" onClick={() => nav.push(() => <HowTo bank="sber" />)} /></Section>
    <Section><Row chevron icon="person.crop.circle.badge.checkmark" title="Запомненные получатели" value={store.rules.length} onClick={() => nav.push(() => <Rules />)} /></Section>
    <Section>{!store.transactions.length && <Row button title="Загрузить демо-данные" onClick={() => store.loadDemo()} />}<Row red title="Удалить все данные" disabled={!store.transactions.length && !store.debts.length} onClick={askDeleteAll} /></Section>
  </Page>
}

export const REMINDER_TEXT = 'Сайт не может прислать уведомление, поэтому iMoney напомнит, когда вы его откроете: за 2 дня до платежа по кредиту, накануне подписки и разового расхода, за 3 дня до конца льготного периода кредитки и когда превышен лимит.'
export const remindersOn = () => settings.get('reminders') !== '0'
export const setReminders = (on: boolean) => { settings.set('reminders', on ? '1' : '0'); redraw() }
const RemindersRow = () => <ToggleRow icon="bell.badge" title="Напоминания" on={remindersOn()} onChange={setReminders} />

/** После смены дизайна остаёмся на экране с переключателем */
export function switchLook(design: Design) {
  if (look.design === design) return
  look.set(design)
  nav.reset(design === 'aqua' ? 'imports' : 'accounts')
}
export const LookPicker = ({ onPick = switchLook }: { onPick?: (d: Design) => void }) => <div class="looks" style={{ width: '100%' }}>{(Object.keys(DESIGNS) as Design[]).map(d => { const on = look.design === d
  return <button key={d} class={on ? 'on' : ''} aria-pressed={on} aria-label={`Оформление: ${DESIGNS[d]}`} onClick={() => onPick(d)}>
    {d === 'system' ? <span class="look"><b /><p class="bars">{[14, 22, 10, 26, 16, 20].map((h, i) => <i key={i} style={{ height: h }} />)}</p><p /><p /><p /></span> : <span class="look glossy"><i class="look-bar" /><i class="look-wheel" /><p /><p /><i class="look-tabs" /></span>}
    <span>{DESIGNS[d]}</span>{on ? <Icon name="checkmark.circle.fill" size={22} /> : <span class="off" />}</button> })}</div>
