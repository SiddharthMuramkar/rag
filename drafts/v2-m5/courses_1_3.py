"""V2-M5 draft: Courses 1-3 (accounting, statistics, foundations-of-finance), transplanted into ragbot/course/catalog.py by the lead.

Plain data with no imports: the builders (_course, _lesson, _step, _exam) are injected by the drafting tool and have
the same signatures as catalog.py's. Every id, title, widget, preset, session list and "# V2-M6:" comment is exactly as
generated from SPEC §5.2; the prose, queries and OPENED_SLIDES are tuned against the real corpus with m5tool.py.
"""

# ACC-101 accounting (Course 1): Slides and lecture transcripts; post-class tests with solutions for 2-6, 2A-6A.
_ACCOUNTING = _course(
    "accounting",
    "ACC-101",
    order=1,
    prerequisite=None,
    track="foundations",
    title="Accounting",
    short_title="Accounting",
    level="Introductory",
    hours="3 hrs",
    tagline="Read income statements, balance sheets and cash flows the way a financial analyst does, not a bookkeeper.",
    outcome=(
        "Turn accrual earnings into cash flows, restate R&D and leases, and judge a company with a few well-chosen "
        "ratios."
    ),
    lessons=(
        _lesson(
            "acc-01-financial-statements-overview",
            "Financial Statements: The Language of Business",
            summary=(
                "Accountants are historians: they record what a business owns, what it owes and what it earned in "
                "three linked financial statements. This lesson shows how those statements fit together, why "
                "accrual income is not the same as cash, and how to read a real company's income statement."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Why Accounting Exists",
                    objective=(
                        "Explain why an accountant acts as a historian who checks, records and reports past "
                        "transactions under consistent rules, and how the statements answer what a business owns, "
                        "what it owes and how much money it made."
                    ),
                    query="accountant historian check record report transactions three questions own owe make",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of the accountant as a historian keeping a diary of the business: click the input "
                        "node (past transactions), follow the arrow labelled consistent rules to the output node "
                        "(statements answering own, owe and made), then click the pitfall node, forecasting the "
                        "future or valuing assets, and follow its arrow back to the analyst's job."
                    ),
                    takeaway=(
                        "Accounting is a record of what has already happened, so its statements tell you what a "
                        "business owns, owes and earned, while forecasting the future and valuing assets are left to "
                        "the analyst."
                    ),
                ),
                _step(
                    "The Three Core Statements",
                    objective=(
                        "Trace how net income from the income statement flows through the statement of cash flows "
                        "and ends as the change in the cash balance on the balance sheet, tying the three statements "
                        "together."
                    ),
                    query=(
                        "balance sheet income statement statement of cash flows interconnections depreciation change "
                        "cash balance"
                    ),
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the Net income bar, add the Depreciation and amortization bar, subtract the "
                        "Increase in working capital and Capital expenditures bars, add the Net new debt bar, and "
                        "watch the running total land on the Change in cash balance that the balance sheet must show."
                    ),
                    takeaway=(
                        "The statements interlock: net income opens the statement of cash flows, depreciation is "
                        "added back as a non-cash charge, and the statement ends with the change in cash that the "
                        "balance sheet reports."
                    ),
                ),
                _step(
                    "Cash vs. Accrual Thinking",
                    objective=(
                        "Distinguish accrual accounting, which records revenues when a sale is made and expenses when "
                        "they are incurred, from cash accounting, which records them only when cash changes hands."
                    ),
                    query="accrual accounting cash accounting checkbook record revenues sold not paid expenses",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Accrual Accounting and Cash Accounting columns on the row for a $150 million "
                        "three-year service contract paid half up front: accrual shows $50 million of revenue this "
                        "year, cash shows the $75 million collected. Then read the row for a sale made on December 30 "
                        "but paid in January."
                    ),
                    takeaway=(
                        "Accrual income measures what a business earned in a period rather than the cash it "
                        "collected, so credit sales and multi-year contracts paid up front make revenues and cash "
                        "diverge."
                    ),
                ),
                _step(
                    "Reading a Real Filing",
                    objective=(
                        "Read a young company's income statement from its prospectus, following revenues down to "
                        "gross profit, operating income and net income, and explain why fast growth can come with "
                        "losses."
                    ),
                    query="Peloton income statement prospectus young company revenues gross profits losing money",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide titled A Young Company: Peloton's Income Statement (2019) in its Prospectus, "
                        "follow revenues that doubled in 2018 and again in 2019 down to a healthy gross profit, then "
                        "find the net loss and the R&D line treated as an operating expense."
                    ),
                    takeaway=(
                        "A young company typically shows high revenue growth and decent gross profits alongside "
                        "operating and net losses, which is what you should expect early in the life cycle rather than "
                        "a sign of a bad business."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("2", "2A"),
                topics=(
                    "Three financial statements",
                    "Accrual versus cash accounting",
                    "Revenues to net income",
                    "Young company income statements",
                ),
            ),
        ),
        _lesson(
            "acc-02-income-statement",
            "The Income Statement: Revenue to Net Income",
            summary=(
                "The income statement starts with revenues and nets out costs layer by layer until it reaches net "
                "income. This lesson covers when revenue is recognized, how expenses are sorted into operating, "
                "financing and capital items, what each margin reveals, and how one-time items can distort earnings."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Revenue Recognition",
                    objective=(
                        "Explain how revenue recognition rules record revenue as promised goods or services are "
                        "delivered, so a multi-year contract paid up front shows partly as revenue and partly as "
                        "deferred revenue."
                    ),
                    query=(
                        "revenue recognition performance obligations software contract deferred revenues real estate "
                        "developer"
                    ),
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of a gym membership paid a year in advance: click the input node (cash collected up "
                        "front), follow the arrow labelled service delivered to the output node (revenue recognized "
                        "month by month), then click the pitfall node, booking it all at once, and follow its arrow "
                        "to deferred revenue."
                    ),
                    takeaway=(
                        "Revenue is recognized as the promised goods or services are delivered, not when cash "
                        "arrives, so cash collected in advance sits as deferred revenue, a current liability, until "
                        "the service is provided."
                    ),
                ),
                _step(
                    "Operating vs. Financing Expenses",
                    objective=(
                        "Classify expenses as operating, financing or capital, and walk the income statement from "
                        "revenues to operating income, then past interest expense and income from minority holdings "
                        "to taxable income and net income."
                    ),
                    query=(
                        "operating expenses financing expenses interest expense operating income taxable income net "
                        "income"
                    ),
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the Revenues bar, subtract the Cost of goods sold and Other operating expenses bars "
                        "to reach the Operating income subtotal, then subtract Interest expense, add Income from "
                        "minority holdings, subtract Taxes, and watch the running total settle on Net income."
                    ),
                    takeaway=(
                        "Operating expenses generate this period's revenues and come before operating income, "
                        "financing expenses such as interest come after it, and capital expenses are spread over the "
                        "years they benefit through depreciation."
                    ),
                ),
                _step(
                    "Gross, Operating & Net Margins",
                    objective=(
                        "Calculate gross, operating and net margins by dividing each level of profit by revenues, and "
                        "read what the gap between gross and operating margins says about fixed costs and economies "
                        "of scale."
                    ),
                    query="gross margin operating margin net margin economies of scale revenues",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Revenues and Operating income chips, then rework the example: revenues of $100 "
                        "million, cost of goods sold of $8 million (a 92% gross margin, like Zoom) and $80 million of "
                        "fixed operating expenses give a 12% operating margin. Double revenues and the operating "
                        "margin jumps to 52%."
                    ),
                    takeaway=(
                        "Gross margin measures the economics of each extra unit sold, operating margin the "
                        "profitability of the whole business, and a high gross margin with a low operating margin "
                        "points to fixed costs that can deliver economies of scale."
                    ),
                ),
                _step(
                    "One-Time Items & Earnings Quality",
                    objective=(
                        "Identify extraordinary items and pro-forma adjustments, and judge whether a charge such as a "
                        "currency loss or a goodwill impairment on an old acquisition really belongs outside operating "
                        "earnings."
                    ),
                    query="extraordinary items one-time expense write offs goodwill impairment pro-forma earnings",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on whether a foreign currency loss that Netflix reports every year "
                        "should be treated as an extraordinary item before you check it, then open the hint to see "
                        "why a charge that recurs every year is part of running the business."
                    ),
                    takeaway=(
                        "An item is extraordinary only if it is truly one-time, so charges that show up year after "
                        "year belong in operating earnings, and pro-forma earnings that strip out expenses deserve the "
                        "same skepticism."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("3", "3A"),
                topics=(
                    "Revenue recognition",
                    "Operating and financing expenses",
                    "Gross, operating and net margins",
                    "Extraordinary items and pro-forma earnings",
                ),
            ),
        ),
        _lesson(
            "acc-03-balance-sheet",
            "The Balance Sheet: Assets, Debt & Equity",
            summary=(
                "A balance sheet lists what a business owns and what it owes at a point in time, with equity as the "
                "difference. This lesson covers the accounting identity, current assets and non-cash working capital, "
                "why book values drift from market values, and why goodwill is the most dangerous intangible."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "The Accounting Identity A = L + E",
                    objective=(
                        "Apply the accounting identity, assets equal liabilities plus equity, and explain why "
                        "shareholders' equity is a plug that measures the difference between what a business owns "
                        "and what it owes."
                    ),
                    query="balance sheet assets liabilities equity plug what you own what you owe",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Assets, Liabilities and Equity chips, then rework the example: $500 million of "
                        "assets and $300 million of liabilities leave $200 million of book equity. Raise liabilities "
                        "to $550 million after years of losses and watch equity turn negative."
                    ),
                    takeaway=(
                        "Because equity is the plug that makes assets equal liabilities plus equity, book equity can "
                        "turn negative when losses or buybacks pile up, as it was for Peloton before its public "
                        "offering."
                    ),
                ),
                _step(
                    "Current Assets & Working Capital",
                    objective=(
                        "Compute non-cash working capital as non-cash current assets minus non-debt current "
                        "liabilities, and explain why rising inventory or receivables use up cash while rising "
                        "accounts payable frees it."
                    ),
                    query=(
                        "non-cash working capital non-cash current assets non-debt current liabilities inventory "
                        "accounts payable"
                    ),
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the Inventory bar, add the Accounts receivable bar to reach the Non-cash current "
                        "assets subtotal, subtract the Accounts payable and Deferred revenue bars, and watch the "
                        "running total land on Non-cash working capital, with cash and short-term debt left out."
                    ),
                    takeaway=(
                        "Non-cash working capital leaves out cash and interest-bearing debt, so an increase in "
                        "inventory or receivables ties up cash while an increase in accounts payable releases it, "
                        "which is why growth can drain cash."
                    ),
                ),
                _step(
                    "Book Value vs. Market Value",
                    objective=(
                        "Distinguish book values, which record what was paid for assets net of depreciation, from "
                        "fair or market values, and explain why book equity cannot measure what a company's equity "
                        "is worth."
                    ),
                    query="book value market value fair value original cost depreciation shareholders equity",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Original Cost and Fair Value columns on the rows for a 20-year-old factory and "
                        "this year's inventory, and see why marking to market moves older and fixed assets far more "
                        "than current assets. Then read the Shareholders' Equity row."
                    ),
                    takeaway=(
                        "Book values record the capital invested in assets, skewed by age, accounting rules and "
                        "buybacks, so book equity has little hope of measuring the intrinsic value of equity, while "
                        "market values reflect what investors will pay today."
                    ),
                ),
                _step(
                    "Goodwill & Intangibles",
                    objective=(
                        "Explain why goodwill, created only when a company makes an acquisition, is a plug equal to "
                        "the price paid minus the target's book value, and why most valuable intangibles never reach "
                        "the balance sheet."
                    ),
                    query="goodwill most dangerous intangible acquisition price paid dressed up book value",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide titled Goodwill: The Most Dangerous Intangible, find the line that measures "
                        "goodwill as the price paid minus the target's dressed-up book value, then read the next "
                        "slide on goodwill impairment and why stock prices barely react to it."
                    ),
                    takeaway=(
                        "Goodwill records the premium paid in past acquisitions rather than an asset that generates "
                        "cash flows, so a large balance tells you about acquisition prices and an impairment is a late "
                        "admission of overpaying."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4", "4A"),
                topics=(
                    "Assets, liabilities and equity",
                    "Non-cash working capital",
                    "Book value versus market value",
                    "Goodwill and intangible assets",
                ),
            ),
        ),
        _lesson(
            "acc-04-cash-flow-statement",
            "The Statement of Cash Flows: Following the Cash",
            summary=(
                "Accounting profit depends on judgment calls, while cash in and cash out does not. This lesson turns "
                "net income into cash flow from operations, sorts cash flows into operating, investing and financing "
                "groups, shows how working capital and capital expenditures drain cash, and builds free cash flow."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Why Profit Is Not Cash",
                    objective=(
                        "Explain why net income differs from cash flow from operations, by adding back non-cash "
                        "charges such as depreciation and subtracting the increase in working capital, and why stock "
                        "options granted to employees are no free add-back."
                    ),
                    query=(
                        "net income operations non-cash charges depreciation working capital stock based compensation"
                    ),
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of a shop that sells on credit and is paid next month: click the input node (net "
                        "income), follow the arrows labelled add back depreciation and subtract working capital "
                        "increase to the output node (cash flow from operations), then click the pitfall node, "
                        "stock-based compensation added back as if it were free."
                    ),
                    takeaway=(
                        "Cash flow from operations starts with net income, adds back non-cash charges and subtracts "
                        "the increase in non-cash working capital, but stock-based compensation is a payment in kind "
                        "and not a free add-back."
                    ),
                ),
                _step(
                    "Operating, Investing & Financing Flows",
                    objective=(
                        "Sort a company's cash flows into operating, investing and financing activities, and read how "
                        "their signs change from a young, cash-burning company to a mature company returning cash."
                    ),
                    query="cash flows operations investing financing change cash balance young mature company",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the Cash flow from operations bar, subtract the Capital expenditures and Cash "
                        "acquisitions bars, add the New debt bar, subtract the Dividends and Buybacks bars, and watch "
                        "the running total settle on the Change in cash balance."
                    ),
                    takeaway=(
                        "Young companies typically show negative operating and investing cash flows funded by "
                        "financing inflows, while mature companies generate operating cash that pays for investing "
                        "and returns the rest through dividends and buybacks."
                    ),
                ),
                _step(
                    "Working Capital & CapEx Cash Impact",
                    objective=(
                        "Show how capital expenditures above depreciation and a growing investment in working capital "
                        "pull a growing company's cash flows below its earnings, and value the timing of those cash "
                        "flows with a discount rate."
                    ),
                    query="capital expenditures depreciation working capital growing company investing cash flows",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Read the timeline: $100 spent today on capital expenditures and working capital, then $30 a "
                        "year for five years. Drag the Discount rate slider from 4% to 12% and watch the "
                        "present-value total fall from about $34 to about $8."
                    ),
                    takeaway=(
                        "Growth has to be paid for: capital expenditures in excess of depreciation and increases in "
                        "working capital are cash outflows, so a fast-growing company can report profits while its "
                        "cash flows stay negative."
                    ),
                ),
                _step(
                    "Free Cash Flow Bridge",
                    objective=(
                        "Calculate free cash flow as after-tax operating income minus reinvestment, the net capital "
                        "expenditures and working capital a business needs to grow, and connect it to the potential "
                        "dividends on the cash flow statement."
                    ),
                    query=(
                        "free cash flow potential dividends capital expenditures depreciation working capital "
                        "reinvestment"
                    ),
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Start with Operating income (EBIT) of 200 and a Marginal tax rate of 25% for NOPAT of 150, "
                        "then raise the Reinvestment rate from 40% to 60% at a 12% Return on capital and watch Free "
                        "cash flow to the firm (FCFF) fall from $90M to $60M while Expected growth rises from 4.8% to "
                        "7.2%."
                    ),
                    takeaway=(
                        "Free cash flow is what is left after taxes and reinvestment, so reinvesting more lowers "
                        "today's free cash flow but raises expected growth, which equals the reinvestment rate times "
                        "the return on capital."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5",),
                topics=(
                    "Cash flow from operations",
                    "Operating, investing and financing cash flows",
                    "Working capital and capital expenditures",
                    "Free cash flow and reinvestment",
                ),
            ),
        ),
        _lesson(
            "acc-05-accounting-inconsistencies",
            "Fixing Accounting: R&D, Operating Leases & Adjustments",
            summary=(
                "Accounting rules treat R&D as an operating expense and, until 2019, kept most leases off the "
                "balance sheet. This lesson capitalizes R&D, converts lease commitments into debt, and restates "
                "operating income, book equity and invested capital so that returns reflect what a business really "
                "invests."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Why R&D Is Really CapEx",
                    objective=(
                        "Explain why R&D, spent to create benefits over many years, is really a capital expense, and "
                        "why the accounting arguments that its benefits are too uncertain or that expensing it is "
                        "conservative fail."
                    ),
                    query="R&D capital expense benefits many years uncertain conservative expensed",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of a student's years of tuition, paid now to earn income for decades: click the input "
                        "node (R&D spending), follow the arrow labelled benefits over many years to the output node "
                        "(a research asset), then click the pitfall node, expensing it because the benefits are "
                        "uncertain."
                    ),
                    takeaway=(
                        "R&D creates benefits over many years, so it is a capital expense, and treating it as an "
                        "operating expense understates what a company invests and keeps its biggest asset off the "
                        "balance sheet."
                    ),
                ),
                _step(
                    "Capitalizing R&D Effect on EBIT & Equity",
                    objective=(
                        "Capitalize R&D by choosing an amortizable life, adding back the current R&D expense and "
                        "subtracting the amortization of past R&D, and trace the effects on operating income and book "
                        "equity."
                    ),
                    query=(
                        "capitalizing R&D amortizable life amortization unamortized research asset Amgen operating "
                        "income"
                    ),
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at Amgen's Stated operating income bar, add the R&D expense bar of $3.03 billion, "
                        "subtract the Amortization of past R&D bar of $1.694 billion, and watch the running total "
                        "land about $1.34 billion higher on Adjusted operating income."
                    ),
                    takeaway=(
                        "Capitalizing R&D adds back the current expense, subtracts amortization of past R&D and "
                        "moves unamortized R&D onto the balance sheet, which for Amgen raised operating income by "
                        "about $1.34 billion and book equity by $13.3 billion."
                    ),
                ),
                _step(
                    "Operating Leases as Debt",
                    objective=(
                        "Explain why lease commitments are contractual payments like debt, and how discounting them at "
                        "the pre-tax cost of debt changes reported debt, assets, operating income and net income."
                    ),
                    query="operating leases debt lease commitments present value pre-tax cost debt Nordstrom",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Before and After columns of Nordstrom's 2019 lease conversion, where lease "
                        "commitments discounted at a 4.7% pre-tax cost of debt became about $2.1 billion of debt, and "
                        "check the rows for debt, assets, operating income, net income and taxes."
                    ),
                    takeaway=(
                        "Converting leases to debt adds the present value of lease commitments to both debt and "
                        "assets, generally raises operating income, and leaves net income and taxes unchanged."
                    ),
                ),
                _step(
                    "Adjusted Book Capital & Earnings",
                    objective=(
                        "Recompute invested capital as book equity plus debt minus cash, adjusted for capitalized R&D "
                        "and lease debt, and recompute the return on invested capital with adjusted after-tax "
                        "operating income."
                    ),
                    query=(
                        "adjusted operating income invested capital book equity unamortized R&D lease debt return"
                    ),
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Book equity, Debt and Cash chips, then rework the example: $10 billion of equity "
                        "plus $4 billion of debt minus $2 billion of cash is $12 billion of invested capital. Add $3 "
                        "billion of unamortized R&D and watch a 15% return on $1.8 billion of after-tax operating "
                        "income fall to 12%."
                    ),
                    takeaway=(
                        "Book values measure the capital invested in existing assets, so both invested capital and "
                        "operating income should be adjusted for R&D and leases before a return on invested capital "
                        "can be trusted."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5", "6"),
                topics=(
                    "R&D as a capital expense",
                    "Capitalizing R&D",
                    "Leases as debt",
                    "Invested capital and return on capital",
                ),
            ),
        ),
        _lesson(
            "acc-06-financial-ratios-roic",
            "Financial Ratios, Profitability & Return on Capital",
            summary=(
                "Ratios scale profits, investment and debt so that companies of different sizes can be compared. "
                "This lesson measures liquidity and default risk, contrasts return on equity with return on invested "
                "capital, splits returns into margin and turnover, and pulls the course together across the life "
                "cycle."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Liquidity & Solvency Ratios",
                    objective=(
                        "Compare liquidity ratios, current and quick, with coverage and debt ratios such as interest "
                        "coverage and debt to EBITDA, and explain why average operating income over time gives a "
                        "truer buffer for volatile companies."
                    ),
                    query="current ratio quick ratio interest coverage ratio debt EBITDA liquidity credit risk",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Interest coverage and Debt to EBITDA rows with the Current ratio and Quick ratio "
                        "rows: $100 of operating income against $20 of interest expense gives coverage of 5, while the "
                        "quick ratio strips inventory out of current assets."
                    ),
                    takeaway=(
                        "Coverage ratios and debt to EBITDA measure the buffer a company has against default, best "
                        "computed with average income over time when earnings are volatile, while current and quick "
                        "ratios are weak guides to risk."
                    ),
                ),
                _step(
                    "ROE vs. ROIC",
                    objective=(
                        "Calculate return on equity as net income over book equity and return on invested capital as "
                        "after-tax operating income over debt plus equity minus cash, keeping numerator and "
                        "denominator consistent."
                    ),
                    query=(
                        "return on equity return on invested capital net income after-tax operating income consistency"
                    ),
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Net income and Book equity chips, then the After-tax operating income and Invested "
                        "capital chips, and rework the example: $150 million on $1,000 million of capital is a 15% "
                        "return on invested capital, and after $20 million of after-tax interest, $130 million on "
                        "$600 million of equity is a 21.7% return on equity."
                    ),
                    takeaway=(
                        "Return on equity matches net income to the equity investors' book capital and return on "
                        "invested capital matches after-tax operating income to all capital invested, so mixing the "
                        "two breaks the consistency rule."
                    ),
                ),
                _step(
                    "Margin vs. Turnover Drivers",
                    objective=(
                        "Decompose return on invested capital into after-tax operating margin times sales to invested "
                        "capital, and see how a thin-margin, high-turnover business can earn the same return as a "
                        "high-margin, slow-turnover one."
                    ),
                    query="sales to invested capital turnover operating margin return on capital efficiency ratios",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Find the cell for a 10% after-tax operating margin and a sales to invested capital ratio of "
                        "1.5, a 15% return on capital, then move along that row to a ratio of 3.0 and down the 3.0 "
                        "column to a 5% margin, where the return is back at 15%."
                    ),
                    takeaway=(
                        "Return on invested capital equals after-tax operating margin times sales to invested capital, "
                        "so high turnover can make up for thin margins, and the sales to capital ratio also shows how "
                        "much a company must reinvest to grow."
                    ),
                ),
                _step(
                    "Putting Accounting Together",
                    objective=(
                        "Combine margins, accounting returns and debt ratios to place a company in its life cycle, "
                        "explaining why a young company can show a healthy gross margin with negative operating "
                        "margins and returns."
                    ),
                    query=(
                        "financial ratios life cycle young companies negative margins accounting returns competitive "
                        "advantages"
                    ),
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on whether Peloton's return on equity of minus 79% proves it is a bad "
                        "business before you check it, then open the hint on why young companies show positive gross "
                        "margins but negative operating margins and returns."
                    ),
                    takeaway=(
                        "Ratios are tools for telling a company's story about the future: young companies show "
                        "positive gross margins with negative operating margins and returns, mature companies with "
                        "competitive advantages earn high returns, and debt ratios should fall in decline."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("6",),
                topics=(
                    "Liquidity and coverage ratios",
                    "Return on equity and return on invested capital",
                    "Margins and turnover",
                    "Ratios across the life cycle",
                ),
            ),
        ),
    ),
)


# STAT-102 statistics (Course 2): Slides and lecture transcripts; post-class tests with solutions for 1-6 and 2A-6B.
_STATISTICS = _course(
    "statistics",
    "STAT-102",
    order=2,
    prerequisite="accounting",
    track="foundations",
    title="Statistics",
    short_title="Statistics",
    level="Introductory",
    hours="3 hrs",
    tagline="Summarize, chart and relate noisy financial data, then reason about uncertainty with probabilities.",
    outcome=(
        "Read averages, spreads, distributions and regressions critically, and turn point estimates into ranges of "
        "outcomes."
    ),
    lessons=(
        _lesson(
            "stat-01-data-and-sampling",
            "Data, Samples & Bias in Financial Markets",
            summary=(
                "Statistics turns raw, noisy data into information you can act on, but almost every data set in "
                "finance is a sample rather than the whole population. This lesson shows how samples are drawn, how "
                "bias creeps in through survivorship and selection, and how time-series data differ from "
                "cross-sectional data."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Population vs. Sample",
                    objective=(
                        "Distinguish a population, the universe of everything you want to study, from a sample, the "
                        "subset of data you actually collect, and explain why practicality, cost and time make "
                        "sampling the rule."
                    ),
                    query="population sample sampling statistics estimate population parameters random sample",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of tasting one spoonful to judge a whole pot of soup: click the input node (a random "
                        "sample), follow the arrow labelled extrapolate to the output node (conclusions about the "
                        "population), then click the pitfall node, a biased sample, and follow its arrow to findings "
                        "you cannot extrapolate."
                    ),
                    takeaway=(
                        "A sample supports conclusions about a population only if it is representative, and even an "
                        "unbiased sample carries sampling noise that shrinks as the sample size grows."
                    ),
                ),
                _step(
                    "Survivorship & Selection Bias",
                    objective=(
                        "Identify the sampling biases that distort financial studies, from exclusion and "
                        "self-selection to survivorship bias in databases that keep only the funds and companies "
                        "that survived."
                    ),
                    query="survivorship bias selection bias sampling bias hedge funds mutual funds database",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Survivors Only and All Funds at the Start columns for hedge funds studied from "
                        "2010 to 2020: the survivors-only sample drops the funds that failed, and their awful "
                        "returns, so its average looks far better. Then read the Self-selection and Non-response rows."
                    ),
                    takeaway=(
                        "Starting a study with the funds or companies still around today and working backwards drops "
                        "the failures, so survivorship bias inflates measured performance unless the sample includes "
                        "everyone alive at the start."
                    ),
                ),
                _step(
                    "Cross-Sectional vs. Time-Series Data",
                    objective=(
                        "Distinguish time-series data, one subject observed over time, from cross-sectional data, "
                        "many subjects observed at one point in time, and recognize which kind a financial question "
                        "needs."
                    ),
                    query="time series versus cross section data observe over time across subjects point in time",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide titled Populations and Sample, find the Time Series versus Cross Section "
                        "definitions, and compare the time series example, stock returns from 1960 to 2021, with the "
                        "cross-sectional one, US companies or companies with market caps above $10 million."
                    ),
                    takeaway=(
                        "Time-series data follow one variable through time, such as a stock's annual returns, while "
                        "cross-sectional data compare many subjects at a point in time, such as PE ratios across "
                        "companies, and both are usually samples."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1",),
                topics=(
                    "Data and information",
                    "Population versus sample",
                    "Sampling bias and survivorship",
                    "Time series and cross sectional data",
                ),
            ),
        ),
        _lesson(
            "stat-02-descriptive-statistics",
            "Averages, Spread & What Typical Really Means",
            summary=(
                "A single number can summarize a whole data set, but only if you pick the right one. This lesson "
                "compares the mean and median when data are skewed, measures spread with the variance and standard "
                "deviation, shows why average returns overstate compounded growth, and deals with outliers."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Mean vs. Median in Skewed Markets",
                    objective=(
                        "Compare the mean and the median as measures of a typical value, and explain why skewness "
                        "pulls the mean toward the long tail, as with the 11.64% average and 14.22% median annual "
                        "return on US stocks."
                    ),
                    query="mean median central tendency skewed outliers stocks median return",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to 11.64%, the average annual US stock return from 1928 to 2020, then drag "
                        "Skewness / Fat Tails to the left and watch the median marker move above the mean, as the "
                        "14.22% median did. Drag it right for the T.Bond pattern, with the mean above the median."
                    ),
                    takeaway=(
                        "When outliers sit mostly on one side, the mean is pulled toward them and the median may "
                        "better describe a typical value, so negatively skewed stock returns have a median above "
                        "their mean."
                    ),
                ),
                _step(
                    "Variance & Standard Deviation",
                    objective=(
                        "Calculate the variance as the sum of squared deviations from the mean divided by n minus one "
                        "for a sample, take its square root for the standard deviation, and turn that into a standard "
                        "error."
                    ),
                    query="variance standard deviation squared differences mean standard error confidence",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Squared deviation and n minus 1 chips, then rework the example: 93 years of US "
                        "stock returns averaging 11.64% give a standard deviation of 19.49%, and dividing by the "
                        "square root of 93 gives a standard error of 2.02%, a 95% range of 7.60% to 15.68%."
                    ),
                    takeaway=(
                        "The standard deviation measures how widely observations spread around the mean, while the "
                        "standard error of the sample mean, the standard deviation over the square root of the "
                        "sample size, shrinks as the sample grows."
                    ),
                ),
                _step(
                    "Arithmetic vs. Geometric Returns",
                    objective=(
                        "Explain why the arithmetic average of annual returns overstates the rate an investor "
                        "actually compounds when returns are volatile, using the 11.64% average and 19.49% standard "
                        "deviation of US stocks."
                    ),
                    query="average annual returns stocks T.Bills T.Bonds 1928 2020 standard deviation",
                    widget="CashFlowTimelineChart",  # V2-M6: CompoundGrowthVisualizer
                    experiment=(
                        "Set Starting Amount to $100 and Years to 10, then compare an Annual Rate (%) of 11.64, the "
                        "arithmetic average for stocks, with 9.7, roughly the compounded rate, and watch Ending Value "
                        "fall from about $301 to about $252 while Doubling Time (~72 / r) stretches from about 6.2 "
                        "to 7.4 years."
                    ),
                    takeaway=(
                        "Volatility drags compounded growth below the simple average, by roughly half the variance, "
                        "so an 11.64% average return with a 19.49% standard deviation compounds at only about 9.7% a "
                        "year."
                    ),
                ),
                _step(
                    "Outliers & Robust Summary Stats",
                    objective=(
                        "Judge when outliers make an average misleading, using PE ratios across US companies in "
                        "January 2021, and choose robust summaries such as the median, percentiles and the "
                        "interquartile range."
                    ),
                    query="PE ratios average median outliers maximum percentiles cross sectional",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on whether the average current PE of 109.79 or the median of 18.15 "
                        "better describes a typical US company in January 2021 before you check it, then open the "
                        "hint on how a few huge PE ratios, up to 36,157, drag the average."
                    ),
                    takeaway=(
                        "A handful of extreme values can drag the average far from the typical observation, so for "
                        "skewed data with outliers the median, percentiles and interquartile range give a more honest "
                        "summary."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("2",),
                topics=(
                    "Mean and median",
                    "Standard deviation and standard error",
                    "Average and compounded returns",
                    "Outliers and percentiles",
                ),
            ),
        ),
        _lesson(
            "stat-03-distributions-and-tails",
            "Distributions, Skewness & Fat Tails",
            summary=(
                "A distribution shows every value a variable can take and how likely each one is. This lesson covers "
                "the normal bell curve and its rules of thumb, how bounded data create skewness, why stock returns "
                "have fatter tails than the normal allows, and how to read a histogram of real returns."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "The Normal Bell Curve",
                    objective=(
                        "Describe the normal distribution, symmetric with no skew and a kurtosis of three, and use its "
                        "standard deviation to say that about two thirds of outcomes fall within one standard "
                        "deviation of the mean."
                    ),
                    query="normal distribution symmetric standard deviation probabilities kurtosis three",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to 11.64% and Spread (σ) to 19.49%, the US stock numbers from 1928 to 2020, keep "
                        "Skewness / Fat Tails at zero, and read the ±1σ band from about -7.9% to 31.1%, where roughly "
                        "two thirds of years should fall."
                    ),
                    takeaway=(
                        "A normal distribution is fully described by its mean and standard deviation, with roughly two "
                        "thirds of outcomes within one standard deviation and 95% within two, which is why finance "
                        "leans on it so heavily."
                    ),
                ),
                _step(
                    "Skewness & Asymmetric Payoffs",
                    objective=(
                        "Explain how a lower bound with no upper bound, such as a stock price that cannot fall below "
                        "zero, creates positive skewness, and contrast that lognormal shape with negatively skewed "
                        "data."
                    ),
                    query="bounded data lower bound upper bound asymmetry positive skew stock prices",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Drag Skewness / Fat Tails to the right, as for a stock price that cannot fall below zero but "
                        "has no upper limit, and watch a long right tail form with the mean marker pulled above the "
                        "median. Then drag it left for the negatively skewed shape of annual stock returns."
                    ),
                    takeaway=(
                        "Data bounded on one side and unbounded on the other are almost always skewed, so stock prices "
                        "are positively skewed, closer to lognormal, with the mean pulled above the median by the long "
                        "right tail."
                    ),
                ),
                _step(
                    "Fat Tails & Market Crashes",
                    objective=(
                        "Explain fat tails, measured by kurtosis rather than variance, and why daily and "
                        "individual-stock returns deliver moves of four, five or six standard deviations that a normal "
                        "distribution says should almost never happen."
                    ),
                    query="fat tails daily returns S&P 500 normal distribution extreme outcomes standard deviations",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the S&P 500 Annual Returns and S&P 500 Daily Returns columns on the normality-test "
                        "row: none of the tests reject normality for annual returns from 1928 to 2020, while daily "
                        "returns from 2016 to 2020, with a far higher peak and extreme days out in the tails, fail "
                        "nearly all of them."
                    ),
                    takeaway=(
                        "Kurtosis measures how often extreme values occur, and because short-term and individual-stock "
                        "returns have fat tails, a risk system built on the normal distribution will be blindsided by "
                        "crashes it treats as nearly impossible."
                    ),
                ),
                _step(
                    "Reading Financial Histograms",
                    objective=(
                        "Read a histogram of annual stock returns, from its bins and counts to the shape of its tails, "
                        "and connect it to normality tests that accept or reject the normal distribution."
                    ),
                    query="histogram annual returns Apple distribution testing normality",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide titled Another Individual Stock: Annual Returns on Apple from 1981 to 2020, "
                        "read the bins from -100% to -50% up to 200% and over, then step to the normality tests, where "
                        "six of the nine tests reject the normal distribution for Apple."
                    ),
                    takeaway=(
                        "A histogram turns raw returns into a picture of their distribution, and Apple's annual "
                        "returns, from years down 50% to 70% to years up over 200%, fit a normal distribution far "
                        "worse than the S&P 500's."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("3",),
                topics=(
                    "Normal distribution",
                    "Skewness and bounded data",
                    "Kurtosis and fat tails",
                    "Histograms and normality tests",
                ),
            ),
        ),
        _lesson(
            "stat-04-correlation-and-regression",
            "Covariance, Correlation & Linear Regression",
            summary=(
                "Finance keeps asking how two variables move together, such as a stock and the market or earnings "
                "yields and interest rates. This lesson measures co-movement with covariance and correlation, fits a "
                "best-fit line by ordinary least squares, and flags the traps that make regressions look better than "
                "they are."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Co-Movement & Diversification",
                    objective=(
                        "Explain how covariance and correlation capture whether two variables move together, "
                        "inversely or not at all, and why the risk that matters to a diversified investor is how an "
                        "investment moves with the market."
                    ),
                    query=(
                        "co-movement move together market portfolio diversified investor risk covariance correlation"
                    ),
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of an umbrella stand and an ice-cream stand whose sales move in opposite directions: "
                        "click the input node (returns on two investments), follow the arrow labelled co-movement to "
                        "the output node (the risk added to a diversified portfolio), then click the pitfall node, "
                        "assuming past correlations will hold."
                    ),
                    takeaway=(
                        "Co-movement, measured by covariance and correlation, determines how much risk an investment "
                        "adds to a diversified portfolio, which is why the CAPM measures risk by how a stock moves "
                        "with the market."
                    ),
                ),
                _step(
                    "Correlation Coefficient & R-Squared",
                    objective=(
                        "Calculate the correlation coefficient by standardizing the covariance to a value between "
                        "minus one and plus one, and square it to get R squared, the share of the variation a "
                        "regression explains."
                    ),
                    query="correlation coefficient covariance R squared Disney S&P 500 bounded",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Covariance chip and the two Standard deviation chips, then rework Disney against "
                        "the S&P 500 from 2008 to 2013: a covariance of 0.00337 standardizes to a correlation of "
                        "0.857, and squaring that gives an R squared of 0.734."
                    ),
                    takeaway=(
                        "Covariance tells you only the direction of co-movement, the correlation standardizes it "
                        "between minus one and plus one, and R squared, the squared correlation, measures how well the "
                        "best-fit line explains the data."
                    ),
                ),
                _step(
                    "Ordinary Least Squares Slope & Intercept",
                    objective=(
                        "Interpret the intercept and slope of an ordinary least squares regression, the line that "
                        "minimizes the squared distances of the points from it, and use them to predict one variable "
                        "from another."
                    ),
                    query="fit line slope intercept ordinary least squares earnings yield T.Bond rate predicted",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Find the cell for a 2% T.Bond rate and the 0.53 slope, a predicted earnings yield of 4.52% "
                        "on the 3.46% intercept, then move along the row to a 4% T.Bond rate (5.58%) and compare both "
                        "with the actual 3.68% earnings yield on January 1, 2021."
                    ),
                    takeaway=(
                        "The intercept is the predicted value when the independent variable is zero and the slope is "
                        "the change per unit, so the regression predicted a 4.52% earnings yield at a 2% T.Bond rate "
                        "against an actual 3.68%."
                    ),
                ),
                _step(
                    "Regression Pitfalls & Spurious Fits",
                    objective=(
                        "Recognize the traps in correlations and regressions, including spurious correlations driven "
                        "by a third variable, mistaking correlation for causation, and assuming past relationships "
                        "will hold in the future."
                    ),
                    query="correlation causation spurious third variable past future data mining",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on whether a strong correlation between buying organic food and being "
                        "wealthy shows that organic food makes people rich before you check it, then open the hint on "
                        "which way the causation runs."
                    ),
                    takeaway=(
                        "Correlation is not causation: two variables can move together because a third variable drives "
                        "both, causation can run the other way, and correlations estimated from past data may not hold "
                        "in the future."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4",),
                topics=(
                    "Covariance and correlation",
                    "R squared",
                    "Regression slope and intercept",
                    "Correlation versus causation",
                ),
            ),
        ),
        _lesson(
            "stat-05-probability-expected-value",
            "Probability, Expected Value & Decision Trees",
            summary=(
                "Probabilities measure how likely an outcome is when you cannot predict it with certainty. This lesson "
                "combines probabilities across independent and dependent events, weighs outcomes into an expected "
                "value, and uses scenarios and decision trees to value choices whose payoffs depend on what happens."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Discrete & Conditional Probabilities",
                    objective=(
                        "Calculate cumulative and conditional probabilities from up and down days on the S&P 500, and "
                        "test whether its 55.69% share of up days is statistically significant or just the noise of a "
                        "50:50 coin toss."
                    ),
                    query="conditional probability cumulative probability up days down days S&P 500",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of the odds of rain, which change once you see dark clouds: click the input node (the "
                        "S&P 500 rose on 55.69% of days from 2016 to 2020), follow the arrow labelled independent days "
                        "to the output node (three up days in a row, 17.27%), then click the pitfall node, multiplying "
                        "dependent events."
                    ),
                    takeaway=(
                        "Probabilities multiply only across independent events, while a conditional probability is the "
                        "chance of an outcome given a prior event, just as a p value is the chance of a result this "
                        "extreme if up and down days were really 50:50."
                    ),
                ),
                _step(
                    "Expected Value vs. Realized Outcomes",
                    objective=(
                        "Calculate an expected value by weighting each outcome by its probability, and explain why the "
                        "outcome you actually realize will usually differ from that expected value."
                    ),
                    query="expected value scenario probabilities easyJet Brexit value per share",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Probability and Value per share chips, then rework easyJet's 2019 Brexit scenarios: "
                        "25% × £12.02 + 50% × £15.70 + 25% × £19.38 = £15.70 per share, even though the value that "
                        "actually plays out will be one scenario, not the average."
                    ),
                    takeaway=(
                        "An expected value weights every outcome by its probability, so it is the right number for "
                        "decisions under uncertainty, but any single realized outcome can land far from it."
                    ),
                ),
                _step(
                    "Risk-Adjusted Payoff Scenarios",
                    objective=(
                        "Compare best-case and worst-case analysis with probability-weighted plausible scenarios, and "
                        "see how the spread and skew of possible payoffs, not just their expected value, describe an "
                        "investment's risk."
                    ),
                    query="scenario analysis best case worst case plausible scenarios probabilities expected value",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to £15.70, easyJet's expected value across its Brexit scenarios, then widen "
                        "Spread (σ) and drag Skewness / Fat Tails to the left, and watch the tail-risk zone stretch "
                        "toward the £12.02 no-deal value as the median marker moves above the mean."
                    ),
                    takeaway=(
                        "Best-case and worst-case analyses rarely help a decision, while plausible scenarios with "
                        "probabilities that cover all outcomes yield both an expected value and a picture of how "
                        "widely payoffs can spread."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5B",),
                topics=(
                    "Conditional and cumulative probabilities",
                    "Expected value",
                    "Decision trees",
                    "Scenario analysis",
                ),
            ),
        ),
        _lesson(
            "stat-06-simulation-and-uncertainty",
            "Monte Carlo Simulation & Living With Uncertainty",
            summary=(
                "Most valuations rest on single best guesses, yet every input is uncertain. This lesson replaces "
                "point estimates with probability distributions, picks distributions for the few inputs that matter "
                "most, reads the distribution of simulated values, and warns against mistaking a precise-looking "
                "number for certainty."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Point Estimates vs. Ranges",
                    objective=(
                        "Explain why a valuation built on point estimates, such as 12% revenue growth and an 8% "
                        "margin, hides the range of possible outcomes, and how a Monte Carlo simulation replaces each "
                        "estimate with a distribution."
                    ),
                    query="point estimates distributions simulation expected value valuation uncertain",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of a weather forecast that gives a 70% chance of rain instead of a flat yes or no: "
                        "click the input node (point estimates for revenue growth and margins), follow the arrow "
                        "labelled draw from distributions to the output node (a distribution of values), then click "
                        "the pitfall node, one number treated as certain."
                    ),
                    takeaway=(
                        "Every input in a valuation is really a distribution around an expected value, so a simulation "
                        "that draws from those distributions thousands of times shows the range of possible values, "
                        "not just the point estimate."
                    ),
                ),
                _step(
                    "Picking Input Distributions",
                    objective=(
                        "Choose which inputs deserve distributions, those with the biggest effect on the output and "
                        "the most uncertainty, and fit each one by asking whether it is discrete or continuous, "
                        "symmetric or skewed, and fat or thin tailed."
                    ),
                    query=(
                        "log normal triangular distribution upside surprises right skewed asymmetric fat thin tailed"
                    ),
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to 1.5%, the revenue growth Damodaran projected for Apple in 2016, then drag "
                        "Skewness / Fat Tails to the right, as in the lognormal distribution he chose because upside "
                        "surprises were more likely, and watch the mean marker move above the median. Then raise "
                        "Spread (σ)."
                    ),
                    takeaway=(
                        "Simulate only the few inputs that matter most and are most uncertain, and fit each "
                        "distribution to the uncertainty, as with a right-skewed lognormal for Apple's revenue growth "
                        "and a capped triangular distribution for its margins."
                    ),
                ),
                _step(
                    "Interpreting Simulation Output",
                    objective=(
                        "Read the output of a simulation, the median and percentiles of the value distribution, and "
                        "compare it with the market price to judge how likely an investment is to be undervalued."
                    ),
                    query="Apple Monte Carlo simulations value per share median decile undervalued",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Find the cell for 1.5% revenue growth and a 25% operating margin, Apple's base case with a "
                        "value near $126 a share, then move along the margin row toward the 15% floor and 35% cap, and "
                        "compare that spread with the simulated 10th to 90th percentile range of $99 to $157."
                    ),
                    takeaway=(
                        "A simulated distribution of values, with Apple's median near $123 and its $93 price at about "
                        "the 7th percentile, shows how likely a stock is to be undervalued and replaces many what-if "
                        "and scenario analyses."
                    ),
                ),
                _step(
                    "Avoiding False Precision",
                    objective=(
                        "Recognize false precision, a single precise-looking value that hides wide uncertainty, and "
                        "explain why reporting a range of values makes a valuation more honest without making it less "
                        "useful."
                    ),
                    query="point estimate base case Apple value range percentiles uncertainty simulation",
                    widget="LectureVideoCard",
                    experiment=(
                        "Play the clip where Damodaran reads his Apple simulation output and note the 10th to 90th "
                        "percentile range of $99 to $157 around his $126 point estimate, and his advice to look "
                        "uncertainty in the face rather than hide from it."
                    ),
                    takeaway=(
                        "A precise-looking point estimate is still one draw from a wide distribution, so showing the "
                        "range of values, such as $99 to $157 for Apple, faces uncertainty honestly instead of hiding "
                        "it behind false precision."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("6", "6B"),
                topics=(
                    "Point estimates versus distributions",
                    "Choosing input variables and distributions",
                    "Reading simulation output",
                    "Decision trees and scenario analysis",
                ),
            ),
        ),
    ),
)


# FIN-103 foundations-of-finance (Course 3): Slides and lecture transcripts; post-class tests with solutions for 2-12.
_FOUNDATIONS_OF_FINANCE = _course(
    "foundations-of-finance",
    "FIN-103",
    order=3,
    prerequisite="statistics",
    track="foundations",
    title="Foundations of Finance",
    short_title="Foundations",
    level="Introductory",
    hours="3 hrs",
    tagline="Price time, risk and inflation from first principles, then value bonds, stocks and options as cash flows.",
    outcome=(
        "Discount any cash flow at a rate that reflects time, risk and inflation, and value bonds, stocks, options and "
        "foreign cash flows consistently."
    ),
    lessons=(
        _lesson(
            "fin-01-first-steps-business-structure",
            "First Steps in Finance & Business Decisions",
            summary=(
                "Finance sees every business as the investments it has already made and the ones it is expected to "
                "make, funded in only two ways, with debt or with equity. This lesson builds that financial balance "
                "sheet, follows earnings down to the cash flow left for the owners, and compares the claim of a sole "
                "owner with that of a public stockholder."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "The Financial Balance Sheet View",
                    objective=(
                        "Describe a business through its financial balance sheet, with assets in place and growth "
                        "assets on one side and debt and equity on the other, and explain what drives the value of "
                        "each."
                    ),
                    query="financial balance sheet assets in place growth assets debt equity",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of an orchard, where the trees already bearing fruit are assets in place and the "
                        "saplings you plan to plant are growth assets: click the input node (new investments), follow "
                        "the arrow labelled excess returns to the output node (the value of growth assets), then click "
                        "the pitfall node, growth that earns less than it costs."
                    ),
                    takeaway=(
                        "Assets in place are worth what past investments will generate in the future, growth assets "
                        "are worth the excess returns on investments still to come, and both are funded in only two "
                        "ways, with debt or with equity."
                    ),
                ),
                _step(
                    "Investment, Financing & Dividend Decisions",
                    objective=(
                        "Trace how a company's investment, financing and dividend decisions turn its accounting "
                        "earnings into the residual cash flow left for its owners, the cash flow after taxes, "
                        "reinvestment and debt payments."
                    ),
                    query=(
                        "earnings cash flows non-cash expenses capital expenses working capital debt payments residual"
                    ),
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the Net income bar, add back the Depreciation bar, subtract the Capital expenditures "
                        "and Increase in working capital bars (the investment decision), subtract the Net debt repaid "
                        "bar (the financing decision), and watch the running total land on the residual cash flow "
                        "that could be paid out as dividends."
                    ),
                    takeaway=(
                        "Earnings become cash flow once you add back non-cash expenses and subtract capital expenses "
                        "and working capital needs, and what remains after debt payments is the residual cash flow "
                        "that managers can pay out as dividends or hold back."
                    ),
                ),
                _step(
                    "Sole Proprietorship vs. Corporation",
                    objective=(
                        "Compare the sole owner of a private business, who claims the residual cash flow directly, "
                        "with a stockholder in a publicly traded company, whose dividends are set by managers and "
                        "whose price is set by diversified marginal investors."
                    ),
                    query=(
                        "sole owner residual claim publicly traded company managers dividends marginal investor "
                        "diversified"
                    ),
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Sole Owner and Public Stockholder columns on the Cash flow received row, the "
                        "whole residual cash flow versus the dividends managers choose to pay, then read the Who sets "
                        "the price row, where a diversified marginal investor who trades often stands in for the owner."
                    ),
                    takeaway=(
                        "A sole owner keeps whatever cash flow is left after lenders and reinvestment needs are met, "
                        "while a public stockholder receives the dividends managers decide to pay, a smoothed version "
                        "of that residual cash flow that can be more or less than it."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("2", "3"),
                topics=(
                    "Financial balance sheet",
                    "Assets in place and growth assets",
                    "Debt and equity",
                    "Earnings versus cash flows",
                    "Residual cash flows and dividends",
                ),
            ),
        ),
        _lesson(
            "fin-02-understanding-measuring-risk",
            "What Is Risk? Diversification & Risk Models",
            summary=(
                "Risk in finance is two-sided, the chance of good outcomes as well as bad ones, and because investors "
                "are risk averse they demand a premium for bearing it. This lesson shows why diversification removes "
                "firm-specific risk but not market risk, how the CAPM turns market risk into an expected return, and "
                "how lenders price the risk of default."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Risk as Danger + Opportunity",
                    objective=(
                        "Explain why risk in investing is two-sided, a source of both danger and opportunity, and why "
                        "risk-averse investors take risk only when they expect to be rewarded for it."
                    ),
                    query="risk danger hazard positive negative good bad outcomes Knight uncertainty",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of a merchant betting money on a trading ship's safe return: click the input node (an "
                        "uncertain voyage), follow the arrow labelled good and bad outcomes to the output node (a "
                        "bounty or a loss), then click the pitfall node, treating risk only as danger and avoiding it "
                        "altogether."
                    ),
                    takeaway=(
                        "Great businesses grow by seeking out the right risks rather than avoiding risk, and because "
                        "investors are risk averse, they pay less for an uncertain cash flow than for a guaranteed one "
                        "and demand a risk premium as their reward."
                    ),
                ),
                _step(
                    "Firm-Specific vs. Market Risk",
                    objective=(
                        "Distinguish firm-specific risk, which diversification averages away, from market risk, which "
                        "it cannot remove, and show with two stocks why a portfolio can be less volatile than either "
                        "one."
                    ),
                    query="firm specific risk market risk diversification marginal investor diversified",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to 2.50% and Spread (σ) to 15%, Stock 2's average monthly return and standard "
                        "deviation, then set Mean to 2.00% and Spread (σ) to 9.81% for a 50/50 portfolio with Stock 1, "
                        "and watch the ±1σ band and the tail-risk zone shrink as firm-specific risk cancels out."
                    ),
                    takeaway=(
                        "Firm-specific surprises cancel out in a diversified portfolio, so a 50/50 mix of two stocks "
                        "with standard deviations of 10% and 15% has only 9.81%, but market risk remains, and it is "
                        "the only risk a diversified marginal investor is rewarded for."
                    ),
                ),
                _step(
                    "CAPM & Expected Return Intuition",
                    objective=(
                        "Estimate an expected return with the CAPM, the risk-free rate plus beta times the equity risk "
                        "premium, where beta measures the risk an asset adds to the market portfolio."
                    ),
                    query="capital asset pricing model beta market portfolio risk added expected return",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "Set Debt to equity, D/E, to 0% so the beta you choose is the beta you get, set Risk-free "
                        "rate to 4% and Equity risk premium to 5%, then slide Unlevered beta from 0.5 to 1.5 and watch "
                        "the cost of equity rise from 6.5% to 11.5%."
                    ),
                    takeaway=(
                        "In the CAPM, investors hold the market portfolio, so an asset's risk is what it adds to that "
                        "portfolio, measured by beta, and its expected return rises in a straight line with beta, by "
                        "one equity risk premium per unit of beta."
                    ),
                ),
                _step(
                    "Measuring Default Risk",
                    objective=(
                        "Measure default risk, the chance that a borrower fails to make its promised payments, through "
                        "bond ratings and the default spread that lenders add to the risk-free rate."
                    ),
                    query="default risk default spread bond rating corporate bonds riskfree rate",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide titled Default Risk and Default Spreads, read how the 2017 spread on 10-year "
                        "corporate bonds widens from 0.60% for Aaa/AAA to 14.00% for D2/D, then step to Pricing a bond "
                        "with default risk, where a 1.75% spread prices a BBB-rated 3% coupon bond at $899.87."
                    ),
                    takeaway=(
                        "Lenders price default risk by adding a default spread to the risk-free rate, a spread that "
                        "widens as bond ratings fall, so a borrower's bonds lose value when it slips toward distress "
                        "even if market interest rates do not change."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4", "5"),
                topics=(
                    "Risk aversion and the risk premium",
                    "Diversification and market risk",
                    "The marginal investor",
                    "CAPM and beta",
                    "Default risk and default spreads",
                ),
            ),
        ),
        _lesson(
            "fin-03-time-value-of-money",
            "Time Value of Money: Compounding & Discounting",
            summary=(
                "A dollar today is worth more than a dollar tomorrow, and the discount rate measures by how much. "
                "This lesson compounds and discounts single cash flows, values annuities and perpetuities, and "
                "converts stated interest rates into the effective annual rates you actually pay or earn."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Why a Dollar Today Beats a Dollar Tomorrow",
                    objective=(
                        "Explain the three reasons a dollar tomorrow is worth less than a dollar today, a preference "
                        "for current consumption, inflation and uncertainty, and how the discount rate captures all "
                        "three."
                    ),
                    query="dollar tomorrow worth less dollar today present consumption inflation uncertainty",
                    widget="CashFlowTimelineChart",  # V2-M6: CompoundGrowthVisualizer
                    experiment=(
                        "Set Starting Amount to $100 and Annual Rate (%) to 8, the return on your next best "
                        "opportunity, then stretch Years from 1 to 10 and watch Ending Value grow from $108 to $215.89 "
                        "as the Total Growth Multiple passes 2 just after the Doubling Time (~72 / r) of 9 years."
                    ),
                    takeaway=(
                        "A dollar tomorrow is worth less than a dollar today because people prefer current "
                        "consumption, inflation erodes the currency and future cash flows are uncertain, and the "
                        "discount rate, an opportunity cost, prices all three."
                    ),
                ),
                _step(
                    "Present Value & Future Value",
                    objective=(
                        "Calculate the present value of a single future cash flow, CF/(1 + r)^n, and its mirror image, "
                        "the future value CF × (1 + r)^n, and see how sharply both respond to the rate over long "
                        "horizons."
                    ),
                    query="present value future value simple cash flow discount rate compounding",
                    widget="ValuationCalculator",
                    preset="tvm_pv_fv",
                    experiment=(
                        "Set Cash flow to $100 and Years to 10, then slide Discount rate from 4% to 12% and watch the "
                        "present value fall from $67.56 to $32.20 while the future value climbs from $148.02 to "
                        "$310.58."
                    ),
                    takeaway=(
                        "Discounting and compounding are mirror images that move cash flows to the same point in time, "
                        "and over long horizons small changes in the rate move values a great deal, a power that "
                        "analysts consistently underestimate."
                    ),
                ),
                _step(
                    "Annuities & Perpetuities",
                    objective=(
                        "Value an annuity, a constant cash flow for a fixed number of periods, and a perpetuity that "
                        "lasts forever, and see why a growing perpetuity needs a growth rate below the discount rate."
                    ),
                    query="annuity perpetuity growing perpetuity constant cash flow present value",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "On the time line of $1,000 a year for five years, set the Discount rate slider to 10% and "
                        "confirm the $3,791 present value total, then drag it to 5% ($4,329) and 15% ($3,352), and "
                        "compare them with the $10,000 that $1,000 a year forever is worth at 10%."
                    ),
                    takeaway=(
                        "An annuity is worth the sum of its discounted cash flows, a perpetuity its cash flow divided "
                        "by the rate, and a growing perpetuity next year's cash flow divided by (r - g), which works "
                        "only while growth stays below the discount rate."
                    ),
                ),
                _step(
                    "Compounding Frequency & Effective Rates",
                    objective=(
                        "Convert a stated annual interest rate into an effective annual rate, (1 + r/m)^m - 1, for "
                        "semiannual, monthly, daily and continuous compounding."
                    ),
                    query="effective annual rate compounding frequency semiannual monthly daily continuous",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the compounding periods chip (m) in (1 + r/m)^m - 1, then rework the example for a 10% "
                        "stated rate with m set to 1, 2, 12 and 365, and see the effective rate climb from 10.00% to "
                        "10.25%, 10.47% and 10.5156%."
                    ),
                    takeaway=(
                        "The more often a stated rate compounds, the higher its effective annual rate, so 10% "
                        "compounded monthly is really 10.47%, and a money lender charging 1% a week is charging 52% a "
                        "year on paper but 67.77% in effect."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("6", "7"),
                topics=(
                    "Present value and future value",
                    "Discount rate as opportunity cost",
                    "Annuities and perpetuities",
                    "Effective annual rates",
                ),
            ),
        ),
        _lesson(
            "fin-04-valuing-bonds-and-yields",
            "Valuing Bonds, Yields & Interest Rate Risk",
            summary=(
                "A bond is a contractual claim, a promise of fixed coupons and a face value at maturity, so its price "
                "is the present value of those promised cash flows. This lesson prices coupon bonds, solves for the "
                "yield to maturity, shows why longer and lower-coupon bonds swing more when rates move, and adds a "
                "default spread for credit risk."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Anatomy of a Bond",
                    objective=(
                        "Describe a bond as a contractual claim, fixed coupons over its life plus a face value at "
                        "maturity, in contrast with equity's residual claim on the cash flow left after debt payments "
                        "and reinvestment."
                    ),
                    query="contractual claim promised cash flow fixed rate coupon bond face value maturity",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of lending a friend $1,000 in return for $30 a year and your $1,000 back in ten years: "
                        "click the input node (the promised coupons and face value), follow the arrow labelled market "
                        "interest rate to the output node (the bond's price), then click the pitfall node, a promise "
                        "that might not be kept."
                    ),
                    takeaway=(
                        "A conventional bond is an annuity of coupons plus a face value paid at maturity, so it is "
                        "valued as the present value of promised cash flows, unlike equity, which gets only the "
                        "residual cash flow left after debt payments and reinvestment."
                    ),
                ),
                _step(
                    "Pricing Coupon Bonds",
                    objective=(
                        "Price a coupon bond by discounting its coupons and face value at the market interest rate, "
                        "and explain why it trades above par whenever that rate is below its coupon rate."
                    ),
                    query="coupon bond price present value coupons face value market interest rate above par",
                    widget="ValuationCalculator",
                    preset="bond_valuation",
                    experiment=(
                        "Set Face value to $1,000, Coupon rate to 3% and Years to maturity to 10, then slide Yield to "
                        "maturity from 2.5% to 4% and watch the Bond price fall from $1,043.76 through exactly $1,000 "
                        "at 3% to $918.89, while the Current yield climbs from 2.87% to 3.26%."
                    ),
                    takeaway=(
                        "A bond's price is the present value of its coupons and face value, so a 3% coupon, 10-year "
                        "Treasury is worth $1,043.76, above par, when the market interest rate is 2.5%, and falls "
                        "below par once that rate rises above its coupon rate."
                    ),
                ),
                _step(
                    "Yield to Maturity & Price-Yield Sensitivity",
                    objective=(
                        "Solve for a bond's yield to maturity, the rate that makes the present value of its cash flows "
                        "equal its price, and explain why longer-maturity, lower-coupon bonds react more to rate "
                        "changes."
                    ),
                    query="yield to maturity bond price convexity longer maturity lower coupon sensitive",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Find the cell for the 3% coupon, 10-year bond at a 2.5% yield, priced at $1,043.76, then move "
                        "along its row to 3.5% ($958.41, down 8.18%) and to 1.5% ($1,138.33, up 9.06%), and compare a "
                        "longer-maturity row, whose prices swing further."
                    ),
                    takeaway=(
                        "Bond prices move inversely to yields and asymmetrically, gaining 9.06% when rates fall a "
                        "point but losing only 8.18% when they rise one (convexity), and the longer the maturity and "
                        "the lower the coupon, the bigger the swing."
                    ),
                ),
                _step(
                    "Credit Spreads & Duration",
                    objective=(
                        "Price a corporate bond by discounting its promised cash flows at the risk-free rate plus a "
                        "default spread, and see why distant cash flows, which lengthen a bond's duration, lose the "
                        "most value when that rate rises."
                    ),
                    query="default spread bond rating price drops distress duration interest rate risk",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "On the time line of a 10-year bond paying a 3% coupon, $30 a year plus $1,000 at maturity, "
                        "drag the Discount rate slider from 2.5%, the risk-free rate, to 4.25%, adding a 1.75% BBB "
                        "default spread, and watch the present value total fall from $1,043.76 to just under $900, "
                        "with the final $1,030 bar losing the most."
                    ),
                    takeaway=(
                        "A default spread on top of the risk-free rate lowers a corporate bond's price, and the longer "
                        "its duration, the present-value-weighted average time to its cash flows, the more its price "
                        "falls when that rate rises."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("8", "9"),
                topics=(
                    "Bonds as contractual claims",
                    "Coupon bond pricing",
                    "Yield to maturity and convexity",
                    "Default spreads and duration",
                ),
            ),
        ),
        _lesson(
            "fin-05-equity-and-option-basics",
            "Equity Valuation & Option Thinking Basics",
            summary=(
                "Equity is a residual claim, so a stock is worth the present value of the cash flows expected to be "
                "left for its owners, discounted at the cost of equity. This lesson values a stable-growth stock with "
                "the dividend discount model, ties growth to intrinsic value, and shows how options, with their "
                "limited downside, explain why equity itself behaves like a call option."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Dividend Discount Intuition",
                    objective=(
                        "Value a stock as the present value of its expected dividends with the stable growth model, "
                        "next year's dividend divided by the cost of equity minus the growth rate, for Consolidated "
                        "Edison."
                    ),
                    query="stable growth dividend paying stock Consolidated Edison cost of equity value per share",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "On the time line of Con Ed's dividends, $4.08 next year and growing 2% a year, drag the "
                        "Discount rate slider from 8% to 10% and watch every bar's present value shrink, as the "
                        "stable-growth value per share falls from $68.00 to $51.00 against a $70 market price."
                    ),
                    takeaway=(
                        "A stable-growth stock is worth next year's dividend divided by the cost of equity minus the "
                        "growth rate, so Con Ed's $4.00 dividend growing 2% a year at an 8% cost of equity is worth "
                        "$68.00, slightly below its $70 price."
                    ),
                ),
                _step(
                    "Earnings Growth & Intrinsic Value",
                    objective=(
                        "Explain how expected growth in earnings and dividends drives intrinsic value, why growth "
                        "creates value only when it earns excess returns, and how to turn a nominal growth rate into a "
                        "real one."
                    ),
                    query="earnings dividends grow growth assets excess returns value real growth rate",
                    widget="CashFlowTimelineChart",  # V2-M6: CompoundGrowthVisualizer
                    experiment=(
                        "Set Starting Amount to $100 of earnings and Years to 10, then compare an Annual Rate (%) of "
                        "10, a nominal growth rate, with 7.84, the real growth rate after 2% inflation, and watch "
                        "Ending Value fall from about $259 to about $213 while Doubling Time (~72 / r) stretches from "
                        "7.2 to about 9.2 years."
                    ),
                    takeaway=(
                        "Growth adds to intrinsic value only when the investments behind it earn more than they cost, "
                        "and a company growing earnings 10% a year with 2% inflation is growing only about 7.8% a year "
                        "in real terms, (1.10/1.02) - 1."
                    ),
                ),
                _step(
                    "Calls, Puts & Asymmetric Upside",
                    objective=(
                        "Distinguish a call, the right to buy an asset at a fixed strike price, from a put, the right "
                        "to sell at one, and explain why their limited losses make both more valuable as the asset's "
                        "variance rises."
                    ),
                    query="call option put option strike price payoff limited losses unlimited profits variance",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to $45 for a stock trading below a $50 strike price, then widen Spread (σ) and watch "
                        "more of the curve reach past the strike, where a call pays off, and deeper into the left "
                        "tail, where a put pays off more, while the most either option can lose stays the price paid "
                        "for it."
                    ),
                    takeaway=(
                        "Options have limited downside, since the most a holder can lose is the price paid, and "
                        "potentially large upside, so unlike stocks and bonds they become more valuable as the "
                        "variance of the underlying asset increases."
                    ),
                ),
                _step(
                    "Equity as an Option",
                    objective=(
                        "Explain why equity, a residual claim that gets whatever is left after lenders are paid and "
                        "cannot lose more than was invested, has the payoff of a call option on the firm's assets with "
                        "the debt as its strike price."
                    ),
                    query="call option limited losses unlimited profits residual claim equity lenders liquidate",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Commit to an answer on what equity investors get when a business is liquidated before you "
                        "check it, then open the hint on why, like a call holder who walks away when the stock is "
                        "below the $50 strike price, they collect only what is left after the lenders are paid, or "
                        "nothing."
                    ),
                    takeaway=(
                        "Because lenders are paid first and stockholders can lose no more than they invested, equity "
                        "is worth the larger of the firm's value minus its debt or zero, the payoff of a call option, "
                        "so even a troubled firm's equity can have value."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("10", "11"),
                topics=(
                    "Dividend discount model",
                    "Growth and intrinsic value",
                    "Call and put options",
                    "Determinants of option value",
                    "Equity as an option",
                ),
            ),
        ),
        _lesson(
            "fin-06-inflation-rates-currencies",
            "Inflation, Interest Rates & Global Currencies",
            summary=(
                "We earn nominal returns but get to keep real ones, so inflation sits inside every interest rate and "
                "every exchange rate. This lesson converts nominal returns and cash flows into real ones, splits an "
                "interest rate into a real rate and expected inflation, and keeps cash flows and discount rates in "
                "the same currency."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Nominal vs. Real Cash Flows",
                    objective=(
                        "Convert a nominal return or cash flow into real terms by dividing by one plus the inflation "
                        "rate, and explain why simply subtracting inflation is only an approximation."
                    ),
                    query="nominal return real return inflation converting nominal to real cash flows",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the Nominal return and Inflation rate chips, then rework the lecture's example: a 15% "
                        "nominal return with 5% inflation is (1.15/1.05) - 1 = 9.52% in real terms, not the 10% the "
                        "shortcut gives, and a 5% real return with 10% inflation compounds to a 15.5% nominal return."
                    ),
                    takeaway=(
                        "We earn nominal returns but keep real ones, so a 15% return with 5% inflation is a 9.52% real "
                        "return, and a nominal cash flow t years away becomes a real one when divided by (1 + "
                        "inflation)^t."
                    ),
                ),
                _step(
                    "Fisher Equation & Purchasing Power",
                    objective=(
                        "Break a nominal interest rate into a real interest rate and expected inflation with the "
                        "Fisher equation, and measure how inflation erodes the purchasing power of money over time."
                    ),
                    query="Fisher equation nominal interest rate real interest rate expected inflation",
                    widget="CashFlowTimelineChart",  # V2-M6: CompoundGrowthVisualizer
                    experiment=(
                        "Set Starting Amount to $100 and Years to 20, then compare an Annual Rate (%) of 8, a nominal "
                        "return, with 5.88, the real return after 2% inflation, and watch Ending Value fall from about "
                        "$466 to about $314 as Doubling Time (~72 / r) stretches from 9 to about 12 years."
                    ),
                    takeaway=(
                        "The Fisher equation splits a nominal interest rate into a real rate and expected inflation, "
                        "so nominal rates rise with expected inflation, and money earning 8% with 2% inflation grows "
                        "its purchasing power by only about 5.9% a year."
                    ),
                ),
                _step(
                    "Exchange Rates & Currency Consistency",
                    objective=(
                        "Explain why interest rates differ across currencies mainly because of expected inflation, and "
                        "forecast exchange rates with interest rate parity and purchasing power parity so that cash "
                        "flows and discount rates stay in one currency."
                    ),
                    query=(
                        "currency consistency exchange rates expected inflation interest rate parity purchasing power "
                        "parity"
                    ),
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the US Dollar and Egyptian Pound columns on the Expected inflation row, 1.50% versus "
                        "9.70%, see how a 2.27% dollar risk-free rate becomes 10.53% in pounds, 1.0227 × (1.097/1.015) "
                        "- 1, then read the Expected exchange rate row, where the higher-inflation currency "
                        "depreciates."
                    ),
                    takeaway=(
                        "Interest rates differ across currencies mainly because expected inflation differs, so a "
                        "2.27% dollar rate becomes 10.53% in Egyptian pounds, and a valuation stays consistent only if "
                        "its cash flows and discount rate are in the same currency."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("12",),
                topics=(
                    "Nominal and real returns",
                    "The Fisher equation",
                    "Interest rates across currencies",
                    "Exchange rate forecasts and parity",
                ),
            ),
        ),
    ),
)


DRAFT_COURSES = (_ACCOUNTING, _STATISTICS, _FOUNDATIONS_OF_FINANCE)

# Every SlideDeckViewer step -> the slide chunk id its experiment opens (in the step's own top five).
OPENED_SLIDES: dict[str, str] = {
    "acc-01-financial-statements-overview--s4": "01-Accounting-101/slides/session2A.md#0000",
    "acc-03-balance-sheet--s4": "01-Accounting-101/slides/session3.md#0001",
    "stat-01-data-and-sampling--s3": "02-Statistics-101/slides/Session2.md#0000",
    "stat-03-distributions-and-tails--s4": "02-Statistics-101/slides/Session4A.md#0001",
    "fin-02-understanding-measuring-risk--s4": "03-Foundations-of-Finance/slides/session7.md#0002",
}
