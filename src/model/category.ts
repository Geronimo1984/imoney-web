export type SpendGroup = 'needs' | 'wants' | 'savings' | 'none'
export type Hue = 'red' | 'orange' | 'yellow' | 'green' | 'mint' | 'teal' | 'cyan' | 'blue' | 'indigo' | 'purple' | 'pink' | 'brown' | 'gray'

export const GROUPS: Record<SpendGroup, { title: string; target: number }> = {
  needs: { title: 'Обязательное', target: 0.5 },
  wants: { title: 'Желания', target: 0.3 },
  savings: { title: 'Накопления и долги', target: 0.2 },
  none: { title: 'Прочее', target: 0 },
}

/** Единый справочник категорий — общий для всех банков. Ключи и порядок те же, что в iOS */
const table = {
  groceries: { title: 'Продукты', symbol: 'cart.fill', color: 'green', group: 'needs' },
  cafe: { title: 'Кафе и рестораны', symbol: 'cup.and.saucer.fill', color: 'orange', group: 'wants' },
  delivery: { title: 'Доставка еды', symbol: 'takeoutbag.and.cup.and.straw.fill', color: 'red', group: 'wants' },
  transport: { title: 'Транспорт', symbol: 'tram.fill', color: 'blue', group: 'needs' },
  taxi: { title: 'Такси', symbol: 'car.side.fill', color: 'yellow', group: 'wants' },
  car: { title: 'Авто и топливо', symbol: 'fuelpump.fill', color: 'indigo', group: 'needs' },
  housing: { title: 'Жильё и ЖКХ', symbol: 'house.fill', color: 'teal', group: 'needs' },
  telecom: { title: 'Связь и интернет', symbol: 'wifi', color: 'cyan', group: 'needs' },
  health: { title: 'Здоровье', symbol: 'cross.case.fill', color: 'pink', group: 'needs' },
  beauty: { title: 'Красота', symbol: 'sparkles', color: 'pink', group: 'wants' },
  clothes: { title: 'Одежда и обувь', symbol: 'tshirt.fill', color: 'purple', group: 'wants' },
  home: { title: 'Дом и ремонт', symbol: 'hammer.fill', color: 'brown', group: 'wants' },
  marketplace: { title: 'Маркетплейсы', symbol: 'shippingbox.fill', color: 'purple', group: 'wants' },
  entertainment: { title: 'Развлечения', symbol: 'ticket.fill', color: 'mint', group: 'wants' },
  subscriptions: { title: 'Подписки', symbol: 'repeat.circle.fill', color: 'red', group: 'wants' },
  travel: { title: 'Путешествия', symbol: 'airplane', color: 'cyan', group: 'wants' },
  education: { title: 'Образование', symbol: 'book.fill', color: 'indigo', group: 'needs' },
  kids: { title: 'Дети', symbol: 'figure.and.child.holdinghands', color: 'orange', group: 'needs' },
  pets: { title: 'Животные', symbol: 'pawprint.fill', color: 'brown', group: 'wants' },
  gifts: { title: 'Подарки', symbol: 'gift.fill', color: 'pink', group: 'wants' },
  transfersOut: { title: 'Переводы людям', symbol: 'arrow.up.forward.circle.fill', color: 'gray', group: 'none' },
  cash: { title: 'Наличные', symbol: 'banknote.fill', color: 'green', group: 'none' },
  loans: { title: 'Кредиты', symbol: 'creditcard.fill', color: 'red', group: 'savings' },
  savings: { title: 'Накопления', symbol: 'banknote', color: 'mint', group: 'savings' },
  taxes: { title: 'Налоги и госуслуги', symbol: 'building.columns.fill', color: 'gray', group: 'needs' },
  otherExpense: { title: 'Другое', symbol: 'ellipsis.circle.fill', color: 'gray', group: 'none' },
  salary: { title: 'Зарплата', symbol: 'briefcase.fill', color: 'green', group: 'none' },
  transfersIn: { title: 'Переводы от людей', symbol: 'arrow.down.backward.circle.fill', color: 'blue', group: 'none' },
  cashback: { title: 'Кэшбэк и проценты', symbol: 'percent', color: 'yellow', group: 'none' },
  otherIncome: { title: 'Прочие доходы', symbol: 'plus.circle.fill', color: 'teal', group: 'none' },
  internalTransfer: { title: 'Между своими счетами', symbol: 'arrow.left.arrow.right.circle.fill', color: 'gray', group: 'none' },
} satisfies Record<string, { title: string; symbol: string; color: Hue; group: SpendGroup }>

export type Category = keyof typeof table
export const CATEGORY: Record<Category, { title: string; symbol: string; color: Hue; group: SpendGroup }> = table
export const CATEGORIES = Object.keys(table) as Category[]

export const isInternal = (c: Category) => c === 'internalTransfer'
export const isIncome = (c: Category) => c === 'salary' || c === 'transfersIn' || c === 'cashback' || c === 'otherIncome'
export const isExpense = (c: Category) => !isIncome(c) && !isInternal(c)
export const EXPENSES = CATEGORIES.filter(isExpense)
export const INCOMES = CATEGORIES.filter(isIncome)

// Похожие оттенки — одна группа: рядом на графике их не различить
const family: Record<Hue, number> = { green: 0, mint: 0, teal: 2, cyan: 2, blue: 2, indigo: 2, red: 3, pink: 3, purple: 4, orange: 5, yellow: 6, brown: 7, gray: 8 }
const spare: Hue[] = ['blue', 'orange', 'green', 'purple', 'red', 'yellow', 'brown']
// Групп семь; для восьмой категории — оттенок, который всё ещё не спутать с соседями
const extra: Hue[] = ['teal', 'pink', 'indigo', 'mint', 'cyan']

/** Цвета для графика: категория сохраняет свой, если он не похож на цвет категории выше. Серый оставлен для «Другое» */
export function distinctColors(categories: Category[]): Partial<Record<Category, Hue>> {
  const used = new Set([8]), result: Partial<Record<Category, Hue>> = {}
  for (const c of categories) {
    let color = CATEGORY[c].color
    if (used.has(family[color])) color = spare.find(s => !used.has(family[s])) 
      ?? [color, ...extra].find(s => !Object.values(result).includes(s)) ?? color
    used.add(family[color])
    result[c] = color
  }
  return result
}
