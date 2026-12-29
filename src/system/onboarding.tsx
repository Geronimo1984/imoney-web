import type { ComponentChild, ComponentChildren } from 'preact'
import { useRef, useState } from 'preact/hooks'
import { count } from '../model/fmt'
import { settings } from '../model/storage'
import { look, redraw, store } from '../ui/app'
import { loadCopy, pickStatements, type Outcome } from '../ui/files'
import { Icon } from '../ui/icons'
import { Section, ToggleRow, hue } from '../ui/kit'
import { nav } from '../ui/nav'
import { LookPicker, remindersOn, setReminders } from './accounts'

const Feature = ({ icon, color, title, children }: { icon: string; color: string; title: string; children: ComponentChildren }) => <div class="feature"><Icon name={icon} size={28} color={hue(color)} /><div><b>{title}</b><p>{children}</p></div></div>

/** Знакомство при первом запуске */
export function Onboarding() {
  const box = useRef<HTMLDivElement>(null), [outcome, setOutcome] = useState<Outcome>()
  const next = () => box.current!.scrollBy({ left: box.current!.clientWidth, behavior: 'smooth' })
  const finish = () => { settings.set('onboarded', '1'); nav.close(() => nav.reset(look.design === 'aqua' ? 'overview' : 'summary')) }
  const page = (body: ComponentChild, button = 'Продолжить', run = next) => <section><div class="welcome-body">{body}</div><button class="button wide" onClick={run}>{button}</button></section>
  const added = outcome?.records.reduce((n, r) => n + r.added, 0) ?? 0, empty = !store.transactions.length
  return <div class="welcome" ref={box}>
    {page(<><img src="./icon-512.png" alt="" /><h1>Добро пожаловать<br />в iMoney</h1><p style={{ fontSize: 20, lineHeight: '25px' }}>Все деньги из всех банков — в одном месте. Понятно, куда уходят, и что с этим делать.</p></>)}
    {page(<><h1>Что умеет iMoney</h1><div class="features">
      <Feature icon="building.columns.fill" color="blue" title="Все банки вместе">Т-Банк и Сбер в одной картине, без двойного счёта переводов между своими картами.</Feature>
      <Feature icon="list.bullet.clipboard.fill" color="orange" title="План на месяц">Лимиты, регулярные платежи, кредиты, накопления и цели — и сколько можно тратить сегодня.</Feature>
      <Feature icon="creditcard.fill" color="red" title="Кредиты под контролем">Когда закроется каждый долг, сколько уйдёт на проценты и как погасить быстрее.</Feature>
      <Feature icon="percent" color="green" title="Деньги назад">Налоговый вычет 13%, кэшбэк и проценты на остаток — сколько вернулось за месяц.</Feature></div></>)}
    {page(<><h1>Откуда берутся данные</h1><div class="features">
      <Feature icon="doc.richtext.fill" color="yellow" title="Выписка из банка">Т-Банк: «Справка о движении средств» (PDF) или CSV. Сбер: «Выписка по счёту» (PDF).</Feature>
      <Feature icon="folder.fill" color="teal" title="Через «Файлы»">В приложении банка «Поделиться» → «Сохранить в Файлы», потом «Загрузить выписку» в iMoney. Дублей не будет.</Feature>
      <Feature icon="lock.fill" color="gray" title="Только в этом браузере">Выписки разбираются на вашем устройстве и никуда не отправляются.</Feature>
      <Feature icon="square.and.arrow.up.fill" color="blue" title="Сохраняйте копию">Если удалить иконку или очистить данные сайта, всё пропадёт. Копию в файл можно сохранить {look.design === 'aqua' ? 'в «Выписках»' : 'в «Счетах»'}.</Feature></div></>)}
    {page(<><h1>Оформление</h1><p>Можно поменять в любой момент.</p><LookPicker onPick={d => { look.set(d); redraw() }} /></>)}
    {page(<><h1>Всё готово</h1><p>{!outcome ? empty ? 'Загрузите первую выписку — или начните с демо-данных, чтобы осмотреться.' : 'Можно начинать.' : added ? `Загружено ${count(added, 'операция', 'операции', 'операций')}. Можно начинать.` : outcome.errors[0]?.[1] ?? 'Новых операций нет.'}</p>
      <div class="suggestions" style={{ paddingTop: 20 }}><Section><ToggleRow icon="bell.badge.fill" title="Напоминать о платежах" on={remindersOn()} onChange={setReminders} /></Section>
        <button class="button wide soft" onClick={() => pickStatements(setOutcome)}><Icon name="tray.and.arrow.down.fill" size={17} />Загрузить выписку</button>
        {empty && <><button class="button wide plain" onClick={loadCopy}>Загрузить копию из файла</button><button class="button wide plain" onClick={() => { store.loadDemo(); finish() }}>Посмотреть на демо-данных</button></>}</div></>, empty ? 'Начать без выписки' : 'Начать', finish)}
  </div>
}
