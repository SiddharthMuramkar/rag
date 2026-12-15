"""Authored clinic exercises and transfer questions, indexed by existing concept step IDs."""

from __future__ import annotations

from dataclasses import dataclass

from ragbot.finance.math_engine import compute_balance_sheet, compute_cash_flow_statement, compute_income_statement


@dataclass(frozen=True)
class CaseQuestion:
    prompt: str
    options: tuple[str, str, str]
    correct_index: int
    explanation: str


@dataclass(frozen=True)
class GuidedCase:
    hook: str
    term: str
    definition: str
    prerequisite_step_id: str
    practice: CaseQuestion
    transfer: CaseQuestion


@dataclass(frozen=True)
class ClinicInvoice:
    opening_cash: int = 100_000
    cash_sales: int = 10_000
    invoice_amount: int = 20_000
    operating_costs: int = 12_000
    equipment_spending: int = 15_000


@dataclass(frozen=True)
class ClinicInvoiceSnapshot:
    profit: float
    receivables: float
    operating_cash_flow: float
    investing_cash_flow: float
    closing_cash: float
    assets: float
    equity: float


CLINIC_INVOICE_STEP_ID = "acc-02-cash-vs-profit--s1"
CLINIC_INVOICE = ClinicInvoice()


def clinic_invoice_snapshot(paid: bool) -> ClinicInvoiceSnapshot:
    """Close the same month with or without the one outstanding invoice paid."""
    invoice = CLINIC_INVOICE
    receivables = 0 if paid else invoice.invoice_amount
    earnings = compute_income_statement(
        invoice.cash_sales + invoice.invoice_amount, 0, sga=invoice.operating_costs, tax_rate=0
    )
    cash_flow = compute_cash_flow_statement(
        earnings.net_income, delta_ncwc=receivables, capex=invoice.equipment_spending
    )
    closing_cash = invoice.opening_cash + cash_flow.change_in_cash
    position = compute_balance_sheet(
        cash=closing_cash,
        accounts_receivable=receivables,
        ppe_net=invoice.equipment_spending,
        book_equity=invoice.opening_cash + earnings.net_income,
    )
    return ClinicInvoiceSnapshot(
        earnings.net_income,
        receivables,
        cash_flow.operating_cash_flow,
        cash_flow.investing_cash_flow,
        closing_cash,
        position.total_assets,
        position.book_equity,
    )


def case_question(prompt: str, answer: str, distractors: tuple[str, str], explanation: str) -> CaseQuestion:
    # Vary where the answer appears while keeping authored previews reproducible.
    position = sum(prompt.encode("utf-8")) % 3
    if position == 0:
        options = (answer, *distractors)
    elif position == 1:
        options = (distractors[0], answer, distractors[1])
    else:
        options = (*distractors, answer)
    return CaseQuestion(prompt, options, position, explanation)


_CASES: dict[str, GuidedCase] = {
    # Accounting
    "acc-01-financial-statements-overview--s3": GuidedCase(
        "Your clinic needs to know what it owns and owes before renewing its lease.",
        "balance sheet",
        "A snapshot of what a business owns and owes on a particular date.",
        "",
        case_question(
            "Where would the clinic find debt still owed at month end?",
            "Balance sheet",
            ("Income statement", "Cash flow statement"),
            "The question is about a balance on one date.",
        ),
        case_question(
            "A garage receives a loan in May. Where does its remaining debt appear on June 30?",
            "Balance sheet",
            ("May sales report", "May cash flow statement"),
            "The remaining amount is a liability on June 30. The receipt of loan cash was a separate event.",
        ),
    ),
    CLINIC_INVOICE_STEP_ID: GuidedCase(
        "The clinic earned $18,000 this month, yet its bank balance fell to $83,000.",
        "accounts receivable",
        "Money customers still owe for work already delivered.",
        "acc-01-financial-statements-overview--s3",
        case_question(
            "If the customer pays the $20,000 invoice this month, what changes?",
            "Bank cash rises by $20,000. Profit stays at $18,000.",
            ("Bank cash and profit both rise by $20,000.", "Profit rises, and bank cash stays at $83,000."),
            "The work was recorded when it was delivered. Receiving payment swaps the amount owed for bank cash.",
        ),
        case_question(
            "A repair shop earns $6,000 on a job and spends $2,000 in cash. The customer pays next month. "
            "What happens this month?",
            "Profit rises $4,000 and bank cash falls $2,000.",
            ("Profit and cash both rise $4,000.", "Profit and cash both fall $2,000."),
            "The shop earned $6,000 and incurred $2,000 of costs. Only the costs changed cash this month.",
        ),
    ),
    "acc-03-income-statement--s2": GuidedCase(
        "A busy month does not guarantee a profitable clinic. The rent and the staff still need paying.",
        "operating profit",
        "What remains after the costs of running the business.",
        "acc-02-cash-vs-profit--s1",
        case_question(
            "The clinic earns $30,000 and has $12,000 in operating costs before financing and tax. What is left?",
            "$18,000 of operating profit",
            ("$12,000 of operating profit", "$30,000 of operating profit"),
            "Subtract the $12,000 cost of running the clinic from its $30,000 revenue.",
        ),
        case_question(
            "A bakery earns $48,000. Ingredients, rent, and wages cost $33,000, and loan interest is $2,000. "
            "What is operating profit?",
            "$15,000",
            ("$13,000", "$46,000"),
            "Operating profit is $48,000 minus $33,000. Subtract interest later for profit after financing.",
        ),
    ),
    "acc-04-balance-sheet--s3": GuidedCase(
        "Insurers pay the clinic slowly while payroll is due now.",
        "non-cash working capital",
        "Money tied up in running the business, outside cash and borrowing.",
        "acc-02-cash-vs-profit--s1",
        case_question(
            "Unpaid clinic invoices rise by $8,000 with everything else unchanged. What happened to money tied up?",
            "It rises by $8,000.",
            ("It falls by $8,000.", "It stays the same until customers pay."),
            "Accounts receivable is an operating asset. More unpaid invoices tie up more money.",
        ),
        case_question(
            "A grocer's stock increases by $7,000 and unpaid supplier bills increase by $2,000. What is the net change?",
            "$5,000 more tied up",
            ("$9,000 more tied up", "$5,000 less tied up"),
            "More stock ties up $7,000. Supplier credit supplies $2,000 of that financing.",
        ),
    ),
    "acc-05-cash-flow-statement--s1": GuidedCase(
        "The clinic pays staff, buys an exam table, and takes a small loan in the same week.",
        "investing cash flow",
        "Cash spent on or received from long-term assets and investments.",
        "acc-04-balance-sheet--s3",
        case_question(
            "Which cash-flow bucket holds the payment for the clinic's durable exam table?",
            "Investing",
            ("Operations", "Financing"),
            "The exam table is equipment the clinic will use over several years.",
        ),
        case_question(
            "A school pays teachers, sells a school bus, and borrows for renovations. Which is an investing inflow?",
            "The money received from selling the bus",
            ("The new loan proceeds", "The payments to teachers"),
            "Selling a long-lived asset brings in investing cash. Borrowing is financing.",
        ),
    ),
    "acc-06-how-statements-connect--s1": GuidedCase(
        "The clinic buys equipment the day before month end and has not started using it.",
        "capital spending",
        "Money paid to acquire or improve a long-lived operating asset.",
        "acc-05-cash-flow-statement--s1",
        case_question(
            "What does the $15,000 equipment purchase do at month end before any depreciation?",
            "Cash falls and equipment rises by $15,000.",
            ("Cash rises and equipment falls by $15,000.", "Profit falls and equipment stays unchanged."),
            "The clinic trades cash for equipment. It will recognize depreciation when it starts using the asset.",
        ),
        case_question(
            "A print shop buys a $9,000 press at period end and starts using it next month. What two lines change now?",
            "Bank cash and equipment",
            ("Sales and wages", "Loans and interest"),
            "Paying in cash reduces the cash asset and creates a new equipment asset.",
        ),
    ),
    "acc-07-fixing-accounting--s3": GuidedCase(
        "A clinic considering a five-year lease wants to compare it with buying its rooms using a loan.",
        "lease obligation",
        "The payments a business has committed to make for an asset it leases.",
        "acc-06-how-statements-connect--s1",
        case_question(
            "Why would a debt comparison include the value today of committed lease payments?",
            "They are contractual payments the clinic must plan to make.",
            ("Leased rooms produce cash on the signing day.", "A signed lease always erases loan debt."),
            "The lease and loan are different contracts, yet both commit the clinic to future payments.",
        ),
        case_question(
            "Two gyms use identical machines. One borrowed to buy. The other leased for five years. What makes the debt comparison fairer?",
            "Consider the lease payment obligation with the second gym's financing.",
            ("Ignore the lease because the gym holds no title.", "Treat the second gym's rent as extra revenue."),
            "Estimate the present value of committed lease payments so the financing burdens can be compared.",
        ),
    ),
    "acc-08-ratios-and-real-filings--s1": GuidedCase(
        "The clinic has valuable equipment, a small bank balance, and impatient suppliers.",
        "liquidity",
        "How readily a business can pay bills due soon.",
        "acc-04-balance-sheet--s3",
        case_question(
            "Which comparison says most about paying this month's bills?",
            "Cash on hand and cash expected before the bills are due",
            ("The total number of exam rooms", "Revenue three years from now"),
            "Paying near-term obligations takes cash available by the due date.",
        ),
        case_question(
            "A grocer owns a warehouse outright but has payroll on Friday. What should you inspect first?",
            "Cash and highly collectible near-term receipts versus payroll",
            ("The original price of the warehouse", "The chain's logo value"),
            "The warehouse may be valuable while still being difficult to turn into payroll cash by Friday.",
        ),
    ),
    # Statistics
    "stat-01-data-and-sampling--s1": GuidedCase(
        "Before hiring a receptionist, check whether the week you measured looks like a normal clinic week.",
        "sample",
        "The smaller group of observations you actually measured.",
        "acc-08-ratios-and-real-filings--s1",
        case_question(
            "To estimate a usual clinic week, which set of appointment counts is most useful?",
            "Dates from across several normal weeks and weekdays",
            ("Only last Monday's morning rush", "The ten busiest days of the year"),
            "Busy periods matter, but the sample for a typical week should also include ordinary and quiet periods.",
        ),
        case_question(
            "A dentist surveys only patients who return every six months. What may be missing?",
            "People who stopped coming back and may have a different experience",
            ("People who filled in the survey", "Records of the office's opening hours"),
            "A survey of people who return can miss reasons other patients left.",
        ),
    ),
    "stat-02-descriptive-statistics--s1": GuidedCase(
        "One unusually busy day can make a normal clinic week sound busier than it is.",
        "median",
        "The middle value when the observations are sorted.",
        "stat-01-data-and-sampling--s1",
        case_question(
            "Five days have 8, 9, 10, 11, and 52 bookings. What is the middle day by bookings?",
            "10 bookings",
            ("18 bookings", "52 bookings"),
            "Ten is third in the sorted list. The 52-booking day pulls the average up to 18.",
        ),
        case_question(
            "Five veterinary bills are $40, $50, $60, $70, and $780. Which number describes the middle bill?",
            "$60",
            ("$200", "$780"),
            "Sort the amounts and take the third bill. The average is $200.",
        ),
    ),
    "stat-03-distributions-and-tails--s3": GuidedCase(
        "The clinic plans for quiet days, normal days, and the occasional day when the waiting room overflows.",
        "tail risk",
        "The chance of an outcome far from the usual range.",
        "stat-02-descriptive-statistics--s1",
        case_question(
            "Why separately plan for days with far more patients than usual?",
            "A rare rush can exceed both staffing and room capacity.",
            ("The average already tells us the busiest day.", "Rare days cancel out and have no operating cost."),
            "An average misses how extreme a busy day can get and whether the clinic can handle it.",
        ),
        case_question(
            "A pharmacy estimates daily demand from an almost symmetric chart. Which new evidence calls for a closer look at the tail?",
            "Far more very-high-order days than the chart predicted",
            ("More days close to the average", "A new title on the chart"),
            "Extreme demand happens more often than the assumed chart suggested. The stockout plan should reflect that.",
        ),
    ),
    "stat-04-correlation-and-regression--s1": GuidedCase(
        "The clinic considers two ways to add revenue. It wants at least one that stays busy on quiet clinic days.",
        "correlation",
        "How strongly two things tend to rise or fall together.",
        "stat-03-distributions-and-tails--s3",
        case_question(
            "Which extra service best reduces swings in total revenue, if the two offers earn about the same on average?",
            "A service that often stays busy when the clinic is quiet",
            ("A service that gets quiet on exactly the same days", "A service with a longer name"),
            "Different demand patterns can offset each other's slow periods.",
        ),
        case_question(
            "Ice cream sales and swimming-pool visits rise together. What could explain both?",
            "Hot weather can drive both.",
            (
                "Ice cream must directly cause all pool visits.",
                "Pool visits and ice cream sales are unrelated by definition.",
            ),
            "Two series can move together because of a shared factor. The observation alone does not prove a direction of cause.",
        ),
    ),
    "stat-05-probability-expected-value--s2": GuidedCase(
        "A short-term Saturday clinic could earn different amounts depending on patient turnout.",
        "expected value",
        "An average in which each possible result is weighted by its chance.",
        "stat-03-distributions-and-tails--s3",
        case_question(
            "A Saturday has a 25% chance of earning $800 and a 75% chance of earning $200. What's the expected earnings?",
            "$350",
            ("$500", "$800"),
            "Multiply each outcome by its chance, then add $200 and $150.",
        ),
        case_question(
            "A caterer has a 50% chance of $900 profit and a 50% chance of a $100 loss. What is the expected profit?",
            "$400",
            ("$500", "$900"),
            "$450 from the profitable outcome and minus $50 from the loss gives $400.",
        ),
    ),
    "stat-06-simulation-and-uncertainty--s1": GuidedCase(
        "The clinic needs a range of plausible appointment counts before choosing how many people to schedule.",
        "scenario",
        "A coherent set of assumptions used to explore one possible future.",
        "stat-05-probability-expected-value--s2",
        case_question(
            "Which forecast is more useful for planning staff coverage across busy and quiet days?",
            "A range with a clear busy-day assumption",
            ("Only the average daily count", "The busiest day treated as a certainty"),
            "A range shows what extra staffing might be needed and what assumption triggers it.",
        ),
        case_question(
            "A courier reports 40, 60, or 90 deliveries in three plausible demand scenarios. What is the best first staffing check?",
            "See whether the team can cover 90 deliveries and what it costs if demand is only 40.",
            ("Hire for exactly 60 without checking the alternatives.", "Assume 90 every day."),
            "Staffing choices have consequences at both ends of the range.",
        ),
    ),
    # Foundations of Finance
    "fin-01-first-steps-business-structure--s2": GuidedCase(
        "The owner must choose whether to buy an ultrasound machine, how to pay for it, and what to do with extra cash.",
        "financing decision",
        "A choice about where the money to fund a business or purchase will come from.",
        "acc-05-cash-flow-statement--s1",
        case_question(
            "Which question is about financing the ultrasound machine?",
            "Will we use a loan or the owners' money?",
            ("Will patients use the new service?", "Should the owners distribute spare cash?"),
            "Choosing the source of funds is financing. Deciding to buy the machine is the investment choice.",
        ),
        case_question(
            "A cafe has decided to buy a roaster. What is the financing decision?",
            "Choose whether to borrow or use owners' funds.",
            ("Estimate how many customers would buy fresh coffee.", "Choose whether to sell dark-roast beans."),
            "The project has been chosen. The financing decision determines how the cafe pays for it.",
        ),
    ),
    "fin-02-understanding-measuring-risk--s4": GuidedCase(
        "The clinic wants to borrow, and the lender asks what the clinic could pay if demand fell.",
        "default risk",
        "The chance a borrower misses a promised payment.",
        "fin-01-first-steps-business-structure--s2",
        case_question(
            "Which fact most directly increases the clinic lender's chance of missing a payment?",
            "On a quiet month the clinic may have too little cash for loan payments.",
            ("The clinic has changed its logo.", "The clinic's statement lists its equipment first."),
            "The lender cares whether the borrower can make each payment when due.",
        ),
        case_question(
            "A storage company promises $90,000 of loan payments next year. In a weak year it can free only $55,000. What does that tell the lender?",
            "The gap raises the risk a promised payment will be missed.",
            (
                "The gap raises the promised coupon without an agreement.",
                "A positive sales forecast guarantees payment.",
            ),
            "Risk comes from the shortfall in cash available when the payment is due.",
        ),
    ),
    "fin-03-time-value-of-money--s2": GuidedCase(
        "A payer offers the clinic $1,050 in a year. The clinic wants to compare it with cash today.",
        "present value",
        "The amount today that is equivalent to a future payment at a chosen rate.",
        "fin-02-understanding-measuring-risk--s4",
        case_question(
            "At a 5% one-year rate, what amount today grows to $1,050?",
            "$1,000",
            ("$1,050", "$1,102.50"),
            "$1,000 multiplied by 1.05 is $1,050. To go back one year, divide by 1.05.",
        ),
        case_question(
            "At a 10% one-year rate, what is a promised $660 in one year worth today?",
            "$600",
            ("$660", "$726"),
            "Divide the future payment by 1.10 to reverse one year of growth.",
        ),
    ),
    "fin-04-valuing-bonds-and-yields--s1": GuidedCase(
        "The clinic owner looks at a savings option that makes promised payments on scheduled dates.",
        "bond",
        "A loan investors make to a borrower in exchange for promised payments.",
        "fin-03-time-value-of-money--s2",
        case_question(
            "A $1,000 bond pays $50 at the end of each year and returns principal in year three. What is promised in year three?",
            "$1,050",
            ("$50", "$1,000"),
            "The last coupon and the return of the $1,000 principal arrive together.",
        ),
        case_question(
            "A $5,000 bond pays $200 each year and returns principal in year five. What is promised at the end of year four?",
            "$200",
            ("$5,000", "$5,200"),
            "Principal is returned only at maturity. Year four has the ordinary $200 coupon.",
        ),
    ),
    "fin-05-equity-and-option-basics--s3": GuidedCase(
        "The clinic can pay a small fee today for the choice to rent the next room later.",
        "option",
        "A right to make a future choice at agreed terms.",
        "fin-03-time-value-of-money--s2",
        case_question(
            "Demand falls and the clinic's option to rent another room expires. What can the owner do?",
            "Let the option expire and lose the fee already paid.",
            ("Rent the room anyway because the fee was paid.", "Reverse every payment made on the current clinic."),
            "The fee buys the right to rent. An option lets the clinic walk away if the room is no longer useful.",
        ),
        case_question(
            "A photographer pays $300 for the right to buy a lens for $2,000. At expiry the same lens costs $1,800 elsewhere. What is sensible?",
            "Let the option expire and buy elsewhere if the lens is still useful.",
            ("Buy through the option because $300 was paid.", "Use the option to collect its $2,000 strike price."),
            "The fee is already paid. At expiry the owner chooses the better available price.",
        ),
    ),
    "fin-06-inflation-rates-currencies--s1": GuidedCase(
        "The clinic's fees can rise with prices even if it treats exactly the same number of patients.",
        "nominal cash flow",
        "A future cash amount stated in the dollars that will be paid at that time.",
        "fin-03-time-value-of-money--s2",
        case_question(
            "A forecast grows the clinic's fees with inflation. Which rate belongs with those cash flows?",
            "A rate in the same currency that also includes inflation",
            ("A rate stripped of the same inflation", "Any rate from a richer country"),
            "Compare amounts and rates on the same basis. A forecast with inflation uses a rate with inflation.",
        ),
        case_question(
            "A farm forecasts next year's proceeds in today's purchasing power. Which rate matches?",
            "A real rate, with inflation taken out",
            (
                "A nominal rate, with inflation included",
                "The farm's average selling-price change regardless of currency",
            ),
            "A real cash flow and a real rate use the same purchasing-power basis.",
        ),
    ),
    # Corporate Finance
    "cf-01-objective-function-governance--s2": GuidedCase(
        "The clinic manager receives a bonus for new rooms opened. Owners care whether the rooms earn enough to justify the cost.",
        "agency conflict",
        "A conflict between the incentives of a decision maker and the people they represent.",
        "fin-01-first-steps-business-structure--s2",
        case_question(
            "Which bonus better aligns the manager with owners evaluating a new room?",
            "Reward the room's results after its costs, over time.",
            ("Reward every signed lease, regardless of demand.", "Reward the total floorspace alone."),
            "The incentive should reflect durable benefits and costs rather than expansion by itself.",
        ),
        case_question(
            "A chain pays managers on sales alone. Managers grant large discounts that erode profit. What would help?",
            "Include margins and continuing customer demand in the incentive.",
            ("Reward each discount offered.", "Make payment faster without changing the sales-only rule."),
            "A better measure connects the action to the benefits and costs owners bear.",
        ),
    ),
    "cf-02-risk-free-rates-erp--s1": GuidedCase(
        "To price risky clinic cash flows in dollars, start with a benchmark in the same currency that approximates a payment without default risk.",
        "risk-free rate",
        "The rate on a payment assumed to be free of default risk, in a stated currency and at a stated horizon.",
        "fin-06-inflation-rates-currencies--s1",
        case_question(
            "Which starting benchmark fits a five-year nominal USD clinic forecast best?",
            "A five-year USD benchmark with minimal default risk",
            ("A euro rate because it is smaller", "The clinic's expensive bank loan rate"),
            "Match the currency and useful horizon. The loan rate also includes a premium for the borrower's risk.",
        ),
        case_question(
            "A business forecasts nominal cash in pesos. Its local government bond yield includes a default spread. What is the better next step?",
            "Estimate the default-free peso rate by taking out the default spread.",
            ("Treat the full bond yield as default-free.", "Use a dollar rate unchanged with nominal peso cash."),
            "The default premium belongs with the risk assessment. The benchmark must still be stated in pesos.",
        ),
    ),
    "cf-03-regression-bottom-up-betas--s1": GuidedCase(
        "The unlisted clinic has no traded stock, so the owner studies businesses whose returns can be compared with a market index.",
        "beta",
        "How sensitive a stock's returns have been to broad market moves, under the measurement used.",
        "stat-04-correlation-and-regression--s1",
        case_question(
            "A comparable share has a market beta of 1.4. What does the estimate describe?",
            "Its fitted return moves about 1.4 points for a one-point market move.",
            ("It earns a guaranteed 1.4% each month.", "Its debt costs exactly 1.4%."),
            "Beta estimates the fitted slope of return against market returns. Actual returns can differ.",
        ),
        case_question(
            "A listed shop has a beta of 0.6. Which conclusion is supported by that estimate alone?",
            "Its fitted sensitivity to the market is below one.",
            ("The shop cannot lose money.", "Its price falls on precisely 60% of trading days."),
            "The slope concerns sensitivity in this sample. It neither sets loss limits nor counts up days.",
        ),
    ),
    "cf-04-cost-of-debt-and-wacc--s3": GuidedCase(
        "Each $100 of estimated clinic financing includes $60 from owners and $40 from lenders.",
        "weighted average cost of capital",
        "An average of owners' required return and after-tax borrowing cost, weighted by how the business is financed.",
        "cf-02-risk-free-rates-erp--s1",
        case_question(
            "Owners require 12%. Debt costs 6% before a 25% tax benefit on interest. What is the weighted cost with 60% equity and 40% debt?",
            "9%",
            ("9.6%", "12%"),
            "The equity contribution is 60% × 12% = 7.2 points. Debt contributes 40% × 4.5% = 1.8 points.",
        ),
        case_question(
            "A logistics firm uses 75% equity at 10% and 25% debt at 8% before 25% tax. What is its weighted cost?",
            "9%",
            ("9.5%", "10%"),
            "After tax, debt costs 6%. Add 75% of 10% and 25% of 6%, which are 7.5 and 1.5 percentage points.",
        ),
    ),
    "cf-05-investment-returns-npv-irr--s3": GuidedCase(
        "The clinic inspects an imaging machine by bringing its future net receipts back to today's dollars.",
        "net present value",
        "What future project cash flows are worth today minus what the project costs today.",
        "fin-03-time-value-of-money--s2",
        case_question(
            "A clinic upgrade costs $10,000 now and its future cash is worth $12,000 today. What is its net present value?",
            "$2,000",
            ("$12,000", "−$2,000"),
            "After bringing the future cash to today's dollars, subtract the $10,000 paid today.",
        ),
        case_question(
            "A print shop pays $8,000 for an upgrade whose future net cash is worth $7,500 today. What does the figure say?",
            "Net present value is −$500 under these assumptions.",
            ("Net present value is $7,500.", "Net present value is $500 because future cash is positive."),
            "At the chosen discount rate, the project is worth $500 less than it costs.",
        ),
    ),
    "cf-06-financing-tradeoff-optimal-mix--s1": GuidedCase(
        "A loan can save some tax, but taking too many loans makes a quiet month harder to survive.",
        "financial distress",
        "Pressure that arises when a borrower may struggle to meet promised payments.",
        "cf-04-cost-of-debt-and-wacc--s3",
        case_question(
            "When can adding more debt be a bad trade for the clinic?",
            "When the extra payment strain outweighs the tax benefit.",
            ("Only if the clinic moves offices.", "Never, because every loan saves some tax."),
            "The benefit of deducting interest can be outweighed by more costly borrowing and possible distress.",
        ),
        case_question(
            "A hotel's lender raises its rate and demands stricter terms after several loans. What does this illustrate?",
            "Additional leverage can make both financing and distress more costly.",
            (
                "The tax deduction guarantees that leverage remains free.",
                "A higher rate automatically raises hotel revenue.",
            ),
            "As the burden grows, lenders can demand more return and tighter protection against missed payments.",
        ),
    ),
    "cf-07-designing-debt-moving-optimal--s1": GuidedCase(
        "The ultrasound machine earns cash over years. A loan repayable next month could fall due before the service earns much.",
        "maturity mismatch",
        "When money is due before the business expects the cash that will pay it.",
        "fin-04-valuing-bonds-and-yields--s1",
        case_question(
            "Which financing schedule is easier to support with a machine earning cash steadily over five years?",
            "Repay in installments that fit the machine's expected cash flow.",
            (
                "Repay the whole loan next month from future sales.",
                "Pick a schedule without checking when the fees arrive.",
            ),
            "Match the timing of expected cash with payments due to reduce the need for refinancing.",
        ),
        case_question(
            "A seasonal camp earns most fees in summer. Which loan design fits its cash receipts better, all else equal?",
            "Larger payments after the busy season",
            ("Largest payments months before the busy season", "Payments based only on staff count"),
            "Paying after the busy season better matches the cash available to the payment dates.",
        ),
    ),
    "cf-08-dividend-policy-returning-cash--s3": GuidedCase(
        "The clinic has spare cash after wages, lender payments, and work it must do to keep operating.",
        "distribution",
        "Cash a business returns to its owners.",
        "cf-05-investment-returns-npv-irr--s3",
        case_question(
            "A clinic wants to return cash and has an expansion worth more than it costs. What should it compare first?",
            "Cash needed for the worthwhile expansion and other obligations versus cash available to return",
            ("The number of signatures on the bank account", "This month's profit divided by room count"),
            "Use the available cash wisely. A distribution competes with business needs and worthwhile investment.",
        ),
        case_question(
            "A shop has cash left after its obligations, a buffer, and its worthwhile projects. What is a reasonable option?",
            "Consider returning part of the remaining cash to owners.",
            (
                "Build a project even when the cash it earns is worth less than it costs.",
                "Distribute the separate cash set aside for payroll.",
            ),
            "When cash is surplus to obligations and valuable projects, it can be returned.",
        ),
    ),
    # Valuation
    "val-01-intrinsic-value-narrative-numbers--s2": GuidedCase(
        "The clinic wants to grow by serving more patients. Start by writing down how many rooms and hours it would take.",
        "valuation driver",
        "An assumption such as growth or margin that materially changes the estimate.",
        "cf-05-investment-returns-npv-irr--s3",
        case_question(
            "Which forecast makes the story 'more patients' easiest to test?",
            "More available appointments, expected fill rate, and price per visit",
            ("Higher value because the owner likes the plan", "A growth percentage left unchanged in every scenario"),
            "Connect the story to numbers you can challenge. If appointment capacity is capped, growth is capped too.",
        ),
        case_question(
            "A meal service expects subscriptions to double. Which assumptions should an analyst check?",
            "New customers, cancellations, and the kitchen's production capacity",
            ("The color of boxes and the founders' names", "Only next month's rent"),
            "Subscriber growth comes from additions less cancellations, and capacity determines whether the business can deliver.",
        ),
    ),
    "val-02-discount-rates-country-risk--s2": GuidedCase(
        "A clinic chain may share a legal address, yet its patients and costs can be in very different markets.",
        "country risk premium",
        "Extra return investors may require for risk tied to a country beyond a mature-market benchmark.",
        "cf-02-risk-free-rates-erp--s1",
        case_question(
            "Two clinic chains share a registered office. What helps distinguish their exposure to country risk?",
            "Where they operate and earn their cash",
            ("Only the mailing address", "Only the currency used to draw a chart"),
            "The markets that generate revenue and bear costs matter because that is where operations face risk.",
        ),
        case_question(
            "A Portugal-listed company earns most operating cash in distant markets. Which approach better captures operational country risk?",
            "Inspect where the cash is earned and how vulnerable those activities are.",
            (
                "Use Portugal alone because that is where it is listed.",
                "Treat all operations as risk-free because the stock trades publicly.",
            ),
            "Place of listing does not determine operational exposure. The business activities and cash flows carry that exposure.",
        ),
    ),
    "val-03-free-cash-flows-reinvestment--s3": GuidedCase(
        "A later version of the clinic earns $160,000 before financing and taxes, and some of the cash must go back into the business.",
        "free cash flow to the firm",
        "Cash from operations after tax and reinvestment that is available to lenders and owners.",
        "acc-04-balance-sheet--s3",
        case_question(
            "Operating profit is $160k, tax is 25%, depreciation is $12k, equipment costs $32k, and operating money tied up rises $10k. What cash is left for funders?",
            "$90k",
            ("$120k", "$110k"),
            "After tax, $120k remains. Add back $12k of depreciation and subtract the $32k equipment and $10k tied up.",
        ),
        case_question(
            "A workshop earns $100k in operating profit before 20% tax. Depreciation is $8k, new equipment is $18k, and operating money tied up rises $5k. What FCFF remains?",
            "$65k",
            ("$80k", "$75k"),
            "$100k × 80% + $8k − $18k − $5k leaves $65k for the funders.",
        ),
    ),
    "val-04-fundamental-growth-terminal-value--s4": GuidedCase(
        "Keep the clinic's future cash estimates fixed and change how much return funders require.",
        "discount rate",
        "The rate used to translate future cash into an equivalent amount today.",
        "fin-03-time-value-of-money--s2",
        case_question(
            "The required return rises from 9% to 10%. Growth and future positive cash stay the same. What happens to today's value?",
            "It falls.",
            ("It rises.", "It stays the same because cash stays the same."),
            "Each future receipt is divided by a larger factor, and the stable-growth value falls too.",
        ),
        case_question(
            "A shop is expected to generate $110 in one year. How does its present value change if the rate rises from 10% to 25%?",
            "It falls from $100 to $88.",
            ("It rises from $100 to $125.", "It stays at $110."),
            "Divide $110 by 1.10 and then by 1.25. A higher required return means a smaller value today.",
        ),
    ),
    "val-05-loose-ends-cash-options-distress--s1": GuidedCase(
        "The clinic's operating activities have value. Owners also have excess bank cash and owe money to the lender.",
        "equity value",
        "The value left for owners after accounting for financing claims and non-operating assets.",
        "val-04-fundamental-growth-terminal-value--s4",
        case_question(
            "Operating value is $1,594k, excess cash is $60k, and debt is $200k. What is owner value in this case?",
            "$1,454k",
            ("$1,594k", "$1,854k"),
            "Add the cash outside operating value, then subtract the lenders' claim: $1,594k + $60k − $200k.",
        ),
        case_question(
            "A laundry business has $900k in operating value, $50k excess cash, and $260k debt. What belongs to owners?",
            "$690k",
            ("$1,110k", "$640k"),
            "$900k + $50k − $260k gives $690k. The excess cash belongs to owners, and debt has a prior claim.",
        ),
    ),
    "val-06-relative-valuation-multiples--s3": GuidedCase(
        "A buyer asks how many dollars a clinic is priced at for each dollar owners earned.",
        "price-to-earnings ratio",
        "How many dollars investors pay for one dollar of earnings that belong to owners.",
        "val-05-loose-ends-cash-options-distress--s1",
        case_question(
            "A clinic is priced at $600k for its equity and earned $50k after interest and taxes. What is its price-to-earnings ratio?",
            "12 times",
            ("0.083 times", "8 times"),
            "Divide equity price by earnings to equity: $600k divided by $50k equals 12.",
        ),
        case_question(
            "Two profitable firms trade at 10 and 20 times earnings. Which is a sound next step before calling one cheaper?",
            "Check whether their risk, growth, and earnings quality are comparable.",
            (
                "Buy the lower ratio without looking at either firm.",
                "Use operating profit for the lower ratio and net income for the other.",
            ),
            "A low multiple can reflect lower growth or higher risk. Use comparable earnings and check what drives the difference.",
        ),
    ),
    "val-07-young-cyclical-private-firms--s2": GuidedCase(
        "Demand surged one year at the clinic during a local shortage. That year may be a poor starting point for ordinary sales.",
        "normalized earnings",
        "An estimate of sustainable earnings after adjusting for temporary highs or lows.",
        "stat-02-descriptive-statistics--s1",
        case_question(
            "The clinic's unusually high earnings relied on a competitor closing for repairs. What should the base forecast do?",
            "Estimate a sustainable level after the competitor reopens.",
            ("Project the peak every year.", "Set all future earnings to zero."),
            "A temporary shock can distort the base. Make a stated adjustment and check a scenario where some gain persists.",
        ),
        case_question(
            "A lumber mill's latest earnings reflect a short-lived price spike. What is a stronger starting point?",
            "Estimate margins across ordinary parts of the cycle and explain how they differ from the spike.",
            ("Use the latest earnings unchanged forever.", "Use only the worst day the mill has ever had."),
            "A representative level of earnings gives cyclical businesses a better starting point.",
        ),
    ),
    "val-08-real-options-synergy-acquisitions--s2": GuidedCase(
        "Two clinics might combine billing teams and save money. Add those savings to the analysis once.",
        "synergy",
        "Extra value possible because two businesses operate together.",
        "val-05-loose-ends-cash-options-distress--s1",
        case_question(
            "The combined forecast already includes $40k of annual billing savings. How should you account for those same savings?",
            "Count them in the combined cash forecast only.",
            ("Add them again as a separate synergy premium.", "Subtract the full $40k from pre-deal clinic revenue."),
            "The effect on value comes through the combined cash forecast. A separate premium repeats the same benefit.",
        ),
        case_question(
            "Two delivery companies expect to save fuel by merging routes. What should an acquirer check before paying for the savings?",
            "Credible timing, integration costs, and whether the savings are already included in the model",
            (
                "Only the purchase price written in the press release",
                "Whether the target spent the same amount on branding",
            ),
            "Combined value depends on the savings actually attainable, net of the costs and effort to realize them.",
        ),
    ),
    # Investment Philosophies
    "inv-01-risk-trading-costs-efficiency--s2": GuidedCase(
        "The clinic keeps an investment reserve. A strategy that trades frequently needs to earn enough to cover each trade.",
        "bid-ask spread",
        "The difference between the price someone will pay and the price someone will sell for now.",
        "val-06-relative-valuation-multiples--s3",
        case_question(
            "A share is offered at $101 and can be sold immediately for $99. Before other costs, what is lost buying and immediately selling one share?",
            "$2",
            ("$0", "$101"),
            "You buy at the higher ask and sell at the lower bid. The $2 difference is the spread cost.",
        ),
        case_question(
            "A strategy makes $600 before 20 trades, each costing $20. What is left before taxes?",
            "$200",
            ("$400", "$600"),
            "The 20 trades cost $400. Subtract that from the $600 before costs.",
        ),
    ),
    "inv-02-momentum-technical-analysis--s4": GuidedCase(
        "A new trading rule looks attractive before the cost of making every switch.",
        "turnover",
        "How often a portfolio's investments are exchanged over a period.",
        "inv-01-risk-trading-costs-efficiency--s2",
        case_question(
            "A rule beats its benchmark by 1%, before extra trading costs of 1.4%. What is the result after those costs?",
            "It trails by 0.4 percentage points.",
            ("It beats the benchmark by 2.4 points.", "It still beats it by 1 point."),
            "Subtract the extra cost from the gross advantage. Costs can reverse the result.",
        ),
        case_question(
            "A low-trading rule gains 5% gross with 0.2% costs. A high-trading rule gains 6% with 1.8% costs. Which is ahead net?",
            "The low-trading rule, at about 4.8% versus 4.2%.",
            ("The high-trading rule, by one point.", "Both are ahead by the same amount."),
            "A larger gross gain can be more than offset by larger trading costs.",
        ),
    ),
    "inv-03-value-investing-contrarian-activist--s2": GuidedCase(
        "The owner compares two clinic acquisition offers. A low asking price may reflect aging equipment or falling demand.",
        "value trap",
        "An apparently low-priced investment whose worsening prospects make the discount less attractive.",
        "val-06-relative-valuation-multiples--s3",
        case_question(
            "A clinic sells at five times last year's profit. What evidence most challenges a simple bargain claim?",
            "Its largest contract ended and replacement demand is uncertain.",
            ("The asking price is lower than a year ago.", "Earnings are reported in the same currency as the price."),
            "Last year's profit may no longer represent cash the clinic can earn. Rebuild the forecast before deciding.",
        ),
        case_question(
            "A furniture maker trades below competitors on last year's earnings. Which question comes first?",
            "How much of its reported earnings came from a one-time sale?",
            (
                "Does it have the lowest price per share on the exchange?",
                "Can the ratio be rounded to the nearest integer?",
            ),
            "A one-time gain can make last year's earnings too high to compare with competitors' recurring earnings.",
        ),
    ),
    "inv-04-growth-investing-ipos-garp--s4": GuidedCase(
        "The market price of a fast-growing clinic chain may already include many years of exceptional growth.",
        "growth trap",
        "An investment that looks appealing because it grows fast, even though its price already assumes too much growth.",
        "val-01-intrinsic-value-narrative-numbers--s2",
        case_question(
            "The chain's price assumes doubling profits quickly, but it cannot hire enough clinicians. What should the analyst revise?",
            "The growth and staffing assumptions and the value they support.",
            ("Only the stock ticker.", "Future profit upward because past growth was impressive."),
            "Capacity makes the price's implied story harder to deliver, even for a promising business.",
        ),
        case_question(
            "A popular online tutor expands quickly but refunds and acquisition costs rise. What evidence matters most for a growth investor?",
            "Whether growth can keep producing cash after those costs.",
            ("The number of times its name appears in press reports.", "The first-day share-price jump alone."),
            "Growth can destroy value if pursuing it costs more than it produces.",
        ),
    ),
    "inv-05-information-trading-arbitrage--s3": GuidedCase(
        "Two online markets quote different prices. The owner checks whether the apparent gain can really be locked in.",
        "arbitrage",
        "A gain locked in by offsetting trades without being exposed to a price move between them.",
        "inv-01-risk-trading-costs-efficiency--s2",
        case_question(
            "The gain depends on selling tomorrow at today's quote. What risk is still present?",
            "Tomorrow's selling price can move before the trade is locked in.",
            ("The price is guaranteed because it appeared on screen.", "Holding overnight removes all market risk."),
            "A visible spread differs from a simultaneous, executable trade after costs.",
        ),
        case_question(
            "An apparent $3 gain comes from buying an asset and immediately selling the identical claim. Total fees are $4. What remains?",
            "A $1 loss.",
            ("A $3 gain.", "A $7 gain."),
            "Net proceeds include costs. The $4 friction exceeds the $3 quoted gain.",
        ),
    ),
    "inv-06-market-timing-indexing-alternatives--s3": GuidedCase(
        "The clinic owner's investable reserves, time horizon, and available attention limit which strategies are practical.",
        "investment philosophy",
        "A set of beliefs about where investment opportunities come from and how to act on them.",
        "inv-02-momentum-technical-analysis--s4",
        case_question(
            "An investment rule needs many costly trades and constant monitoring. What should the owner assess before using it?",
            "Whether the expected advantage after costs fits the time and risk they can realistically take.",
            ("Whether the strategy's name sounds sophisticated.", "Whether it was the best performer last week."),
            "A strategy should fit the investor's constraints and survive costs over the intended horizon.",
        ),
        case_question(
            "One strategy needs a decade to play out. The owner expects to need the money next year. What is the relevant mismatch?",
            "The investor's need for cash arrives much sooner than the strategy can reasonably be judged.",
            (
                "The names of the assets are too long.",
                "Shorter holding periods make a long-horizon strategy safer by definition.",
            ),
            "An early need for cash can force a sale before the investment thesis has time to play out.",
        ),
    ),
    # The Corporate Life Cycle
    "clc-01-six-stage-life-cycle-framework--s2": GuidedCase(
        "The clinic needed owners' funding when it opened. Years later the same rooms can generate cash after covering their needs.",
        "life-cycle stage",
        "A phase in how a business earns, reinvests, and funds itself as it changes over time.",
        "acc-05-cash-flow-statement--s1",
        case_question(
            "Which pattern often fits a mature operating clinic rather than a clinic still opening its first sites?",
            "Established operations generate spare cash after normal reinvestment.",
            (
                "Operations depend entirely on fresh owners' money each month.",
                "There are no receipts, wages, or equipment costs.",
            ),
            "The mature pattern reflects operating cash from an established customer base and slower reinvestment needs.",
        ),
        case_question(
            "A bakery opens five locations and its stock and equipment spending exceed cash from daily sales. What might explain that?",
            "The business may be in a growth stage that needs extra financing.",
            (
                "It must be mature because it owns many ovens.",
                "It is funding the expansion entirely from current cash receipts.",
            ),
            "Growing operations can need more investment than their current cash flows can support.",
        ),
    ),
    "clc-02-startups-young-growth-firms--s2": GuidedCase(
        "A new clinic can be promising and still run out of money before it reaches enough patients.",
        "cash runway",
        "How long available cash can cover the expected shortfall before new funds are needed.",
        "stat-06-simulation-and-uncertainty--s1",
        case_question(
            "The clinic has $90k of cash and uses $15k each month net. How long does that cash last at this rate?",
            "Six months",
            ("Three months", "Fifteen months"),
            "At a constant monthly cash use, divide the available $90k by $15k per month.",
        ),
        case_question(
            "A studio has $72k of cash and spends $9k more than it receives each month. How long is its current runway?",
            "Eight months",
            ("Nine months", "Seventy-two months"),
            "The monthly net cash use is $9k, so $72k covers eight months at that rate.",
        ),
    ),
    "clc-03-scaling-transitions-growth-financing--s3": GuidedCase(
        "Adding rooms grows revenue. It matters whether each new room earns enough on the money tied up to add it.",
        "return on invested capital",
        "After-tax operating profit as a share of the capital tied up in operations.",
        "cf-05-investment-returns-npv-irr--s3",
        case_question(
            "The clinic invests $100k and expects an incremental $14k annual after-tax operating profit on that capital. What is the simple return on that investment?",
            "14%",
            ("7.14%", "114%"),
            "Divide $14k of annual operating profit by the $100k capital investment.",
        ),
        case_question(
            "A nursery's marginal projects earn 5% on invested capital, while its capital costs 9%. What should the owner test before expanding?",
            "Whether the projected return can clear the cost of funding under realistic conditions.",
            (
                "Whether opening more locations automatically closes the gap.",
                "Whether the 5% can be relabeled as revenue growth.",
            ),
            "Expansion can consume value if returns on incremental investment do not cover the capital cost.",
        ),
    ),
    "clc-04-mature-cash-cows-dividends--s2": GuidedCase(
        "The mature clinic has strong cash flow and few new locations worth opening.",
        "payout policy",
        "The approach a business uses to choose how much cash to return to owners.",
        "cf-08-dividend-policy-returning-cash--s3",
        case_question(
            "What should be checked before the clinic pays owners from a strong year?",
            "Cash needed for bills, resilience, and worthwhile investment.",
            (
                "Only the size of reported revenue.",
                "The previous owner's highest historical payout, regardless of needs.",
            ),
            "A sound payout uses genuinely surplus cash after commitments and good projects.",
        ),
        case_question(
            "A mature garage has cash left after commitments and valuable projects. It could also build a project expected to lose value. Which policy fits owner value?",
            "Consider distributing spare cash instead of building the value-losing project.",
            (
                "Always build the project because it grows sales.",
                "Return every dollar, including the cash needed for current payroll.",
            ),
            "Cash distribution can make sense when the alternative is investment that earns less than its cost.",
        ),
    ),
    "clc-05-decline-aging-gracefully-capstone--s3": GuidedCase(
        "One clinic location faces a lasting fall in patient demand. The owner can scale back rooms or keep operating at current size.",
        "structural decline",
        "A lasting reduction in demand or profitability that changes what a business can sustain.",
        "val-07-young-cyclical-private-firms--s2",
        case_question(
            "What belongs in a comparison of keeping the site open and selling spare equipment?",
            "Future cash from each plan, transition costs, and the risk of each forecast.",
            (
                "Only the historical price paid for the site.",
                "Only last year's peak revenue under the old demand pattern.",
            ),
            "The decision compares cash consequences from today forward under a grounded demand assumption.",
        ),
        case_question(
            "A travel agency has a lasting drop in walk-ins and a viable online service. Which estimate is more decision-useful?",
            "Compare the cash and risks of downsizing the office while investing selectively online.",
            ("Assume walk-ins return to the peak without evidence.", "Treat all customer demand as permanently zero."),
            "Separate the shrinking activity from the viable one and compare sustainable outcomes under different choices.",
        ),
    ),
}


def guided_case_for(step_id: str) -> GuidedCase | None:
    return _CASES.get(step_id)
