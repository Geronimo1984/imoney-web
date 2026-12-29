import type { Category } from './category'
import type { CategoryRule } from './types'
import { normalize } from './text'

const KEYWORDS: [Category, string[]][] = [
        ['delivery', ["kuper", "купер", "яндекс еда", "yandex eda", "eda.yandex", "delivery club", "деливери", "самокат",
                     "samokat", "кухня на районе", "vkusvill dostavka", "dodo", "додо", "kfc delivery"]],
        ['taxi', ["яндекс такси", "yandex.taxi", "yandex taxi", "yandex go", "uber", "ситимобил",
                 "citymobil", "максим", "taxi"]],
        ['subscriptions', ["vk music", "timeweb", "яндекс плюс", "yandex plus", "кинопоиск", "kinopoisk", "netflix", "spotify",
                          "apple.com", "itunes", "google play", "youtube", "okko", "ivi", "иви",
                          "start.ru", "wink", "vk музыка", "boosty", "patreon", "chatgpt", "openai",
                          "anthropic", "claude", "икс5 пакет", "сберпрайм", "sberprime", "pro подписка"]],
        ['marketplace', ["ozon", "озон", "wildberries", "вайлдберриз", "wb ", "яндекс маркет",
                        "yandex market", "market.yandex", "aliexpress", "мегамаркет", "lamoda", "avito", "авито"]],
        ['groceries', ["minimarket", "минимаркет", "bristol", "krasnoe beloe", "пятерочк", "pyaterochk", "ovoshhi", "frukty", "овощи", "metro store", "магнит", "magnit", "перекресток", "perekrestok",
                      "ашан", "auchan", "лента", "lenta", "вкусвилл", "vkusvill", "дикси", "dixy",
                      "metro cash", "окей", "o'key", "spar", "спар", "азбука вкуса", "globus", "глобус",
                      "верный", "светофор", "fix price", "fixprice", "мария ра", "бристоль", "красное белое"]],
        ['cafe', ["кофе", "coffee", "cofix", "starbucks", "шоколадница", "теремок", "вкусно и точка",
                 "burger", "бургер", "kfc", "ростикс", "rostics", "макдоналдс", "subway", "ресторан",
                 "cafe", "кафе", "пицц", "pizza", " bar ", "pop korn", "konditer", "кондитер", "суши", "sushi", "stars coffee", "surf coffee"]],
        ['transport', ["avtotrans", "метро", "metro moscow", "mosmetro", "тройка", "troika", "мцд", "ржд", "rzd",
                      "аэроэкспресс", "transport", "мосгортранс", "whoosh", "юрент", "urent", "самокаты"]],
        ['car', ["лукойл", "lukoil", "роснефть", "rosneft", "газпромнефть", "gazprom", "shell",
                "татнефть", "tatneft", "азс", "парковк", "parking", "автомойк", "шиномонтаж", "осаго", "каско"]],
        ['housing', ["yandex arenda", "яндекс аренда", "жкх", "жку", "квартплат", "мосэнерго", "энергосбыт", "мосводоканал", "управляющ",
                    "аренда квартиры", "ипотек", "газпром межрегионгаз", "единый платежный документ", "епд"]],
        ['telecom', ["мтс", "mts", "билайн", "beeline", "мегафон", "megafon", "tele2", "теле2", "т2 ",
                    "ростелеком", "rostelecom", "йота", "yota", "дом.ру", "интернет", "т-мобайл"]],
        ['health', ["аптек", "apteka", "36,6", "ригла", "горздрав", "здравсити", "еаптека", "клиник",
                   "стоматолог", "медси", "инвитро", "invitro", "гемотест", "доктор", "medical"]],
        ['beauty', ["барбершоп", "barbershop", "салон красоты", "золотое яблоко", "летуаль", "letu",
                   "рив гош", "маникюр", "косметик"]],
        ['clothes', ["zara", "h&m", "uniqlo", "gloria jeans", "глория джинс", "спортмастер", "sportmaster",
                    "befree", "love republic", "ostin", "остин", "lime", "zolla", "обувь", "familia", "фамилия"]],
        ['home', ["леруа", "leroy", "оби ", "obi ", "икеа", "ikea", "hoff", "хофф", "петрович",
                 "максидом", "castorama", "дом и сад"]],
        ['entertainment', ["фитнес", "fitness", "qtickets", "кино", "cinema", "синема", "театр", "концерт", "яндекс афиша", "afisha",
                          "kassir", "кассир", "музей", "steam", "playstation", "боулинг", "квест"]],
        ['travel', ["авиабилет", "aeroflot", "аэрофлот", "s7", "победа", "pobeda", "утэйр", "utair",
                   "booking", "ostrovok", "островок", "отель", "hotel", "суточно", "tutu", "туту", "aviasales"]],
        ['education', ["курс", "skillbox", "нетология", "netology", "яндекс практикум", "practicum",
                      "geekbrains", "школа", "университет", "учебник", "литрес", "litres"]],
        ['kids', ["детский мир", "detskiy mir", "дочки сыночки", "кораблик", "детск"]],
        ['pets', ["бетховен", "четыре лапы", "зоомагазин", "ветеринар", "petshop", "зоо"]],
        ['gifts', ["цветы", "flowers", "подарок", "gift"]],
        ['taxes', ["налог", "госуслуг", "гибдд", "штраф", "фнс", "пошлин", "nalog"]],
        ['loans', ["погашение кредита", "погашение по кредит", "платеж по кредит", "кредитной карты",
                  "ипотечн", "рассрочк", "долями", "сплит", "split"]],
        ['savings', ["копилк", "накопительный счет", "брокерск", "иис", "инвестиц", "вклад"]],
        ['cash', ["банкомат", "atm", "выдача наличных", "снятие наличных"]]
    ]

const BANK_TABLE: [string, Category][] = [
            ["фастфуд", 'cafe'], ["ресторан", 'cafe'], ["кафе", 'cafe'],
            ["супермаркет", 'groceries'], ["продукт", 'groceries'],
            ["такси", 'taxi'], ["местный транспорт", 'transport'], ["транспорт", 'transport'],
            ["ж/д", 'travel'], ["авиабилет", 'travel'], ["отел", 'travel'], ["турагент", 'travel'], ["путешеств", 'travel'],
            ["топливо", 'car'], ["автоуслуг", 'car'], ["автомобил", 'car'], ["аренда авто", 'car'],
            ["аптек", 'health'], ["медицин", 'health'], ["здоровье", 'health'],
            ["красот", 'beauty'], ["косметик", 'beauty'],
            ["одежд", 'clothes'], ["обувь", 'clothes'],
            ["дом и ремонт", 'home'], ["все для дома", 'home'], ["мебель", 'home'],
            ["маркетплейс", 'marketplace'], ["различные товары", 'marketplace'],
            ["связь", 'telecom'], ["мобильн", 'telecom'], ["телеком", 'telecom'],
            ["коммунальн", 'housing'], ["жкх", 'housing'],
            ["кино", 'entertainment'], ["развлечен", 'entertainment'], ["отдых", 'entertainment'], ["искусств", 'entertainment'],
            ["цифровые товары", 'subscriptions'], ["музыка", 'subscriptions'],
            ["образован", 'education'], ["книги", 'education'],
            ["животн", 'pets'], ["цветы", 'gifts'], ["подарк", 'gifts'],
            ["госуслуг", 'taxes'], ["налог", 'taxes'], ["штраф", 'taxes'],
            ["наличны", 'cash'],
            ["кредит", 'loans'], ["финансы", 'loans'],
            ["инвестиц", 'savings']
        ]

const has = (text: string, words: string[]) => words.some(w => text.includes(w))

/** Категория операции: правила пользователя → ключевые слова → категория банка → MCC */
export function categorize(title: string, bankCategory: string, mcc: string, amount: number, rules: CategoryRule[]): Category {
  const name = normalize(title), bank = bankCategory.toLowerCase().replaceAll('ё', 'е')
  const rule = rules.find(r => r.match && name.includes(r.match))
  if (rule) return rule.category
  if (isInternalMarker(name) || isInternalMarker(bank) || isKubyshka(name, bank)) return 'internalTransfer'
  // Копилка — накопления в обе стороны: возврат из копилки уменьшает отложенное
  if (has(name, ['копилк', 'накопительный счет'])) return 'savings'
  const known = () => keyword(name) ?? fromBank(bank) ?? fromMCC(mcc)
  if (amount > 0) {
    // Отмена покупки или возврат — не доход, а минус к расходам той же категории
    return (has(name, ['отмена операции', 'возврат']) ? known() : undefined) ?? incomeCategory(name + ' ' + bank)
  }
  return known() ?? (isTransfer(name) || isTransfer(bank) ? 'transfersOut' : 'otherExpense')
}

/** Перевод самому себе: в описании имя и отчество владельца счёта */
export function isOwnTransfer(title: string, owner?: string): boolean {
  const parts = normalize(owner ?? '').split(' ').filter(Boolean)
  if (parts.length < 3) return false
  const name = normalize(title)
  return name.includes(parts[1]!) && name.includes(parts[2]!) && isTransfer(name)
}

/** Кубышка Т-Банка — кредитный лимит на дебетовой карте: деньги из неё не доход, погашение не расход */
export const isKubyshka = (name: string, bank = '') => name.includes('кубышк') || bank.includes('кубышк')

const isInternalMarker = (s: string) => has(s, ['между своими', 'между счетами', 'на свой счет', 'на свою карту', 'с моего счета',
  'перевод себе', 'собственных счетов', 'внутренний перевод', 'внутрибанковский перевод с договора'])

export const isTransfer = (s: string) => has(s, ['перевод', 'сбп', 'transfer', 'card2card', 'c2c', 'по номеру телефона', 'пополнение', 'зачисление', 'внесение'])

function incomeCategory(text: string): Category {
  if (has(text, ['зарплат', 'заработн', 'аванс', 'salary', 'оплата труда', 'отпускн', 'премия'])) return 'salary'
  if (has(text, ['кэшбэк', 'кешбэк', 'cashback', 'процент', 'капитализац', 'бонус', 'вознаграждение'])) return 'cashback'
  return isTransfer(text) ? 'transfersIn' : 'otherIncome'
}

const keyword = (name: string) => KEYWORDS.find(([, words]) => has(` ${name} `, words))?.[0]
const fromBank = (c: string) => c ? BANK_TABLE.find(([word]) => c.includes(word))?.[1] : undefined

const MCC: [Category, (number | [number, number])[]][] = [
  ['groceries', [5411, 5422, 5441, 5451, 5462, 5499]],
  ['cafe', [5812, 5813, 5814]],
  ['taxi', [4121]],
  ['transport', [4111, 4112, 4131, 4789]],
  ['car', [5541, 5542, 5172, 7523, [7531, 7549], 5533]],
  ['housing', [4900]],
  ['telecom', [4812, 4814, 4816, 4899]],
  ['health', [5912, [8011, 8099]]],
  ['beauty', [7230, 7298, 5977]],
  ['clothes', [[5611, 5699], 5137, 5139, 5661]],
  ['home', [5200, 5211, 5231, 5251, [5712, 5719], 5722]],
  ['marketplace', [5262, 5300, 5310, 5311, 5331, 5399]],
  ['entertainment', [7832, 7841, 7922, 7929, 7991, 7996, 7999, 5816]],
  ['subscriptions', [5815, 5817, 5818, 4815]],
  ['travel', [[3000, 3350], 4511, 4722, 7011, [3501, 3999]]],
  ['education', [[8211, 8299], 5942, 5943]],
  ['kids', [5641, 5945]],
  ['pets', [5995, 742]],
  ['gifts', [5992, 5947]],
  ['taxes', [9311, 9222, 9399, 9402]],
  ['cash', [6010, 6011]],
]
function fromMCC(mcc: string): Category | undefined {
  if (!/^\d+$/.test(mcc)) return undefined
  const code = Number(mcc)
  return MCC.find(([, codes]) => codes.some(c => Array.isArray(c) ? code >= c[0] && code <= c[1] : c === code))?.[0]
}
