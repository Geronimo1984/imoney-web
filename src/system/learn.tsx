import type { Hue } from '../model/category'
import { CATEGORY } from '../model/category'
import type { Bank } from '../model/types'
import { store } from '../ui/app'
import { Badge, Empty, Lines, Page, Row, Section, Swipe, Tile, deleteAction, hue } from '../ui/kit'
import { overlay } from '../ui/nav'
import { Step } from './reports'

export interface Lesson { symbol: string; color: Hue; title: string; text: string }
export const LESSONS: Lesson[] = [
  { symbol: 'lifepreserver.fill', color: 'orange', title: 'Подушка безопасности', text: 'Запас на 3–6 месяцев обязательных трат на отдельном накопительном счёте. Она спасает при потере работы или болезни и избавляет от кредитов на срочные нужды.' },
  { symbol: 'chart.pie.fill', color: 'blue', title: 'Правило 50 / 30 / 20', text: '50% дохода — обязательное (жильё, еда, транспорт), 30% — желания, 20% — накопления и досрочное погашение долгов. Это ориентир, а не закон: главное — чтобы последняя часть не была нулевой.' },
  { symbol: 'creditcard.trianglebadge.exclamationmark', color: 'red', title: 'Рассрочка и кредитка', text: '«Сплит», «долями» и льготный период кажутся бесплатными, но легко копятся. Пропустили платёж или вышли за льготный период — ставка может быть 30–60% годовых.' },
  { symbol: 'arrow.down.to.line', color: 'green', title: 'Сначала заплати себе', text: 'Откладывайте фиксированную сумму в день зарплаты, а не то, что осталось в конце месяца. В конце месяца обычно не остаётся ничего.' },
]
export const LessonPage = ({ lesson }: { lesson: Lesson }) => <Page title=""><div class="lesson"><Tile symbol={lesson.symbol} color={hue(lesson.color)} size={72} /><h2>{lesson.title}</h2><p>{lesson.text}</p></div></Page>

const STEPS: Record<'tbank' | 'sber', string[]> = {
  tbank: ['В приложении Т-Банка закажите «Справку о движении средств» за нужный период — придёт PDF', 'Или в веб-версии tbank.ru: «Операции» → период → выгрузка в CSV',
    'В приложении банка нажмите «Поделиться» → «Сохранить в Файлы»', 'Откройте iMoney, нажмите «Загрузить выписку» и выберите файл — можно несколько сразу'],
  sber: ['СберБанк Онлайн → нужная карта', '«Выписки и справки» → «Выписка по счёту»', 'Выберите период и формат PDF', '«Поделиться» → «Сохранить в Файлы»', 'Откройте iMoney, нажмите «Загрузить выписку» и выберите файл'],
}
export const HowTo = ({ bank }: { bank: Exclude<Bank, 'other'> }) => <Page title={bank === 'tbank' ? 'Выписка Т-Банка' : 'Выписка Сбера'}>
  <Section footer="Названия пунктов в приложении банка могут немного отличаться.">{STEPS[bank].map((s, i) => <Step key={i} n={i + 1}>{s}</Step>)}</Section></Page>

export const Rules = () => <Page title="Получатели" large>
  {store.rules.length ? <Section footer="Операции этих получателей сразу попадают в свою категорию.">{store.rules.map(r => { const remove = deleteAction(() => store.deleteRule(r.id))
    return <Swipe key={r.id} trailing={[remove]}><Row inset={58} before={<Badge category={r.category} />} onClick={e => overlay.openMenu(e.currentTarget, [{ ...remove, title: 'Забыть получателя' }])}><Lines title={r.match} text={CATEGORY[r.category].title} /></Row></Swipe> })}</Section>
    : <Empty icon="person.crop.circle.badge.checkmark" title="Нет запомненных получателей" text="Включите «Применять к будущим» на странице операции." />}</Page>
