import Foundation
import PDFKit
struct State: Encodable { var transactions: [Transaction]; var rules: [CategoryRule]; var imports: [ImportRecord]; var recurring: [RecurringPayment]; var planned: [PlannedExpense]; var limits: [BudgetLimit]; var incomePlan: IncomePlan; var debts: [Debt]; var goals: [SavingsGoal] }
func state(_ s: Store) -> Any {
    let st = State(transactions: s.transactions, rules: s.rules, imports: s.imports, recurring: s.recurring, planned: s.planned, limits: s.limits, incomePlan: s.incomePlan, debts: s.debts, goals: s.goals)
    return try! JSONSerialization.jsonObject(with: JSONEncoder().encode(st))
}
func ts(_ d: Date?) -> Any { d.map { $0.timeIntervalSince1970 * 1000 } ?? NSNull() }
func stats(_ s: MonthStats) -> [String: Any] {
    ["income": s.income.double, "expenses": s.expenses.double, "internalVolume": s.internalVolume.double, "internalCount": s.internalCount,
     "byCategory": s.byCategory.map { [$0.category.rawValue, $0.amount.double, $0.count] as [Any] },
     "byGroup": Dictionary(uniqueKeysWithValues: s.byGroup.map { ($0.key.rawValue, $0.value.double) }),
     "byBank": Dictionary(uniqueKeysWithValues: s.byBank.map { ($0.key.rawValue, $0.value.double) })]
}
func rec(_ r: RecurringPayment) -> [String: Any] { ["title": r.title, "amount": r.amount.double, "category": r.category.rawValue, "match": r.match, "next": ts(r.nextDate()), "monthly": r.monthly.double] }
func analysis(_ store: Store, _ now: Date) -> [String: Any] {
    let all = store.transactions
    var o: [String: Any] = ["month": ts(store.month), "stats": stats(Analytics.stats(all, month: store.month))]
    for k in Span.Kind.allCases {
        let sp = Analytics.span(k, month: store.month, all: all)
        o["span_\(k)"] = [ts(sp.range.lowerBound), ts(sp.range.upperBound), sp.previous.map { [ts($0.lowerBound), ts($0.upperBound)] }]
        o["insights_\(k)"] = Analytics.insights(all, span: sp, reserved: store.plannedReserve()).map { [$0.title, $0.text, $0.symbol, "\($0.tone)"] }
        o["cashback_\(k)"] = store.cashbackTotal(in: sp.range).double
    }
    if let f = store.forecast() { o["forecast"] = [f.spent.double, f.projected.double, f.daysLeft, f.perDayLeft.double] as [Any] }
    o["subs"] = Analytics.subscriptions(all).map { [$0.name, $0.amount.double, $0.category.rawValue, $0.months] as [Any] }
    o["merchants"] = Analytics.topMerchants(all, month: store.month).map { [$0.name, $0.amount.double, $0.count] as [Any] }
    let p = store.planSummary()
    o["plan"] = [p.income.double, p.incomeIsExpected, p.recurring.double, p.debts.double, p.limits.double, p.savings.double, p.planned.double, p.debtLoad, p.free.double] as [Any]
    o["avgIncome"] = store.averageIncome().double; o["avgSpending"] = store.averageSpending().double
    o["recurring"] = store.recurring.map(rec); o["suggestedRecurring"] = store.suggestedRecurring().map(rec)
    o["recurringPaid"] = store.recurring.map { $0.isPaid(in: store.month, transactions: all) }
    let sp = store.suggestedPlan(); o["suggestedPlan"] = [sp.limits.map { [$0.category.rawValue, $0.amount.double] as [Any] }, sp.savings.double] as [Any]
    o["debts"] = store.debts.map { d -> [String: Any] in
        let a = store.creditActivity(d, month: store.month)
        return ["title": d.title, "left": d.paymentsLeft ?? -1, "payoff": ts(d.payoffDate), "interestLeft": d.interestLeft.double, "monthlyInterest": d.monthlyInterest.double, "summary": d.summary, "ring": d.ringShare, "upcoming": ts(d.upcomingPayment()), "paid": d.isPaid(in: store.month, transactions: all), "payments": d.payments(in: all).count, "activity": [a.purchases.double, a.repayments.double, a.items.count] as [Any],
                "advice": d.isCard ? ([0, 5000, 60000, 500000] as [Decimal]).map { q -> [Any] in let v = store.cardAdvice(for: d, purchase: q); return ["\(v.level)", v.title, v.text, v.safeAmount.double, v.monthlySurplus.double, v.interestPerMonth.double] } : []]
    }
    o["suggestedDebts"] = store.suggestedDebts().map { [$0.kind.rawValue, $0.title, $0.lender, $0.monthlyPayment.double, ts($0.nextPayment), $0.match] as [Any] }
    var pay: [Any] = []
    for st in PayoffStrategy.allCases { for e in [0, 5000, 20000] { let r = Payoff.simulate(store.debts, extra: Decimal(e), strategy: st); pay.append([r.months, r.interest.double, r.feasible, store.debts.map { r.closedAfter[$0.id] ?? -1 }] as [Any]) } }
    o["payoff"] = pay
    o["tax"] = store.taxYears.map { y -> [Any] in let r = store.taxReport(year: y); return [y, r.eligible.double, r.refund.double, r.taxPaid.double, r.groups.map { [$0.kind.rawValue, $0.amount.double, $0.transactions.count] as [Any] }] }
    let c = store.cashbackReport()
    o["cashbackReport"] = [c.month.total.double, c.month.byKind[.cashback]?.double ?? 0, c.month.byKind[.interest]?.double ?? 0, c.byBank.map { [$0.bank.rawValue, $0.amount.double] as [Any] }, c.history.map { $0.total.double }, c.yearTotal.double, c.transactions.count] as [Any]
    let r = store.recap(for: store.month)
    o["recap"] = [r.income.double, r.expenses.double, r.saved.double, r.debtPaid.double, r.topCategory?.category.rawValue ?? "", r.bestCut?.0.rawValue ?? "", r.bestCut?.1.double ?? 0, r.daysWithoutSpending, r.operations, r.balance.double] as [Any]
    o["goals"] = store.goals.map { [$0.monthsLeft ?? -1, $0.monthlyNeeded?.double ?? -1, $0.share] as [Any] }; o["goalsNeed"] = store.goalsMonthlyNeeded.double
    o["plannedPaid"] = store.planned.map { $0.isPaid(transactions: all) }; o["reserve"] = store.plannedReserve().double; o["upcoming"] = store.upcomingPlanned.map(\.title)
    let m = FinanceTools.monthFormatter.string(from: store.month)
    let calls: [(String, String)] = [("spending", "{\"from\":\"\(m)-01\",\"to\":\"\(m)-28\"}"), ("spending", "{\"from\":\"\(m)-01\",\"to\":\"\(m)-28\",\"category\":\"cafe\"}"), ("income", "{\"from\":\"\(m)-01\",\"to\":\"\(m)-28\"}"),
        ("compare", "{\"first_from\":\"2026-10-01\",\"first_to\":\"2026-10-31\",\"second_from\":\"2026-11-01\",\"second_to\":\"2026-11-30\"}"), ("merchants", "{\"from\":\"\(m)-01\",\"to\":\"\(m)-28\",\"limit\":4}"),
        ("transactions", "{\"from\":\"\(m)-01\",\"to\":\"\(m)-28\",\"text\":\"ozon\"}"), ("month_review", "{\"month\":\"\(m)\"}"), ("unclear_operations", "{\"month\":\"\(m)\"}"), ("savings_facts", "{}"), ("spending", "{\"from\":\"xx\"}")]
    let tools = FinanceTools(store: store)
    o["tools"] = calls.map { n, a -> [Any] in let r = tools.run(n, arguments: a); return [n, a, (try? JSONSerialization.jsonObject(with: Data(r.json.utf8))) ?? "", r.lines, r.sources.count, r.numbers.sorted()] }
    return o
}
var out: [String: Any] = [:]
let now = Date(); out["now"] = now.timeIntervalSince1970 * 1000
let demo = Store(demo: true)
out["demo"] = state(demo)
var an: [Any] = []
for _ in 0..<3 { an.append(analysis(demo, now)); demo.shiftMonth(-1) }
out["analysis"] = an
out["rawFingerprint"] = ["123.50", "-5000.00", "0.10", "100", "-1234567.89", "7.05"].map { "\(StatementParser.parseAmount($0)!)" }
let dir = CommandLine.arguments[1]
var parsed: [String: Any] = [:]
func dump(_ r: ParseResult) -> [String: Any] { ["bank": r.bank.rawValue, "skipped": r.skipped, "owner": r.owner ?? "", "rows": r.rows.map { [$0.date.timeIntervalSince1970, $0.amount.double, $0.currency, $0.card, $0.title, $0.bankCategory, $0.mcc] as [Any] }] }
let st = Store(demo: true); st.transactions = []; st.rules = []; st.imports = []; st.recurring = []; st.planned = []; st.limits = []; st.incomePlan = IncomePlan(); st.debts = []; st.goals = []
var imports: [Any] = []
for f in try! FileManager.default.contentsOfDirectory(atPath: dir).sorted() where ["pdf", "csv"].contains((f as NSString).pathExtension) {
    let r = try! StatementParser.parse(url: URL(fileURLWithPath: dir + "/" + f)); parsed[f.precomposedStringWithCanonicalMapping] = dump(r)
    let i = st.add(r, fileName: f.precomposedStringWithCanonicalMapping); imports.append([i.fileName, i.added, i.duplicates, i.internalFound] as [Any])
    let again = st.add(r, fileName: f); imports.append([again.fileName.precomposedStringWithCanonicalMapping, again.added, again.duplicates, again.internalFound] as [Any])
}
st.imports = []
out["parsed"] = parsed; out["imports"] = imports; out["imported"] = state(st); out["importedAnalysis"] = analysis(st, now)
let strings = try! JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[2]))) as! [String: Any]
out["normalize"] = (strings["normalize"] as! [String]).map { [$0, Transaction.normalize($0)] }
out["categorize"] = (strings["categorize"] as! [[Any]]).map { a -> [Any] in a + [Categorizer.category(title: a[0] as! String, bankCategory: a[1] as! String, mcc: a[2] as! String, amount: Decimal((a[3] as! NSNumber).doubleValue), rules: []).rawValue] }
out["dates"] = (strings["dates"] as! [String]).map { [$0, StatementParser.parseDate($0).map { $0.timeIntervalSince1970 as Any } ?? NSNull()] as [Any] }
out["amounts"] = (strings["amounts"] as! [String]).map { [$0, StatementParser.parseAmount($0).map { $0.double as Any } ?? NSNull()] as [Any] }
out["money"] = (strings["money"] as! [Double]).map { [$0, Fmt.money(Decimal($0)), Fmt.exact(Decimal($0), sign: true), Fmt.compact(Decimal($0))] as [Any] }
out["fmtDates"] = [now, Store.startOfMonth(now)].map { [ts($0), Fmt.month($0), Fmt.monthGenitive($0), Fmt.monthGenitiveOnly($0), Fmt.day($0).capitalized, Fmt.dateTime($0), $0.formatted(.dateTime.day().month(.wide)), $0.formatted(.dateTime.month(.wide).year()), $0.formatted(.dateTime.day().month(.wide).year()), $0.formatted(.dateTime.month(.abbreviated).year()), $0.formatted(.dateTime.day().month(.abbreviated)), $0.formatted(.dateTime.day().month(.wide).hour().minute())] as [Any] }
out["tokens"] = (strings["tokens"] as! [String]).map { [$0, AnswerCheck(facts: [1234, 50, 45300, 2_500_000], question: "за 7 дней").unknownNumbers(in: $0)] as [Any] }
print(String(data: try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]), encoding: .utf8)!)
