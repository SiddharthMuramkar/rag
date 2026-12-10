"""V2-M5 draft: Courses 4-7 (corporate-finance, valuation, investment-philosophies, corporate-life-cycle), transplanted into ragbot/course/catalog.py by the lead.

Plain data with no imports: the builders (_course, _lesson, _step, _exam) are injected by the drafting tool and have
the same signatures as catalog.py's. Every placeholder is filled in; every id, title, widget, preset, session list and
"# V2-M6:" comment is kept exactly as generated from SPEC §5.2.
"""

# CF-201 corporate-finance (Course 4): Online slides plus transcripts of four offerings; post-class tests for 1-35.
_CORPORATE_FINANCE = _course(
    "corporate-finance",
    "CF-201",
    order=4,
    prerequisite="foundations-of-finance",
    track="corporate-finance",
    title="Corporate Finance",
    short_title="Corporate Finance",
    level="Core",
    hours="4 hrs",
    tagline=(
        "Judge every business decision, from what to invest in to how to fund it and how much cash to return, by one "
        "objective: maximizing the value of the business."
    ),
    outcome=(
        "Estimate a hurdle rate, judge projects with NPV and IRR, find the debt mix that minimizes the cost of "
        "capital, and decide how much cash a business should return to its owners."
    ),
    lessons=(
        _lesson(
            "cf-01-objective-function-governance",
            "The Objective Function & Corporate Governance",
            summary=(
                "Corporate finance starts with one question: what should a business be trying to do? Learn why it "
                "picks maximizing the value of the business as its single objective, why public companies narrow that "
                "to the stock price, and how managers, lenders, markets and society can each break the link."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Why Maximize Firm Value",
                    objective=(
                        "Explain why corporate finance gives every decision one objective, maximizing the value of the "
                        "business, and why publicly traded firms narrow it to maximizing the stock price."
                    ),
                    query="objective corporate finance maximize value business end game stock price",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of the objective as a ship's compass that every decision steers by: click the "
                        "investment, financing and dividend nodes and follow their arrows to the output node, value of "
                        "the business, then click the pitfall node to see how a mispriced stock can steer managers off "
                        "course."
                    ),
                    takeaway=(
                        "Corporate finance gives a firm one objective with many constraints, maximizing the value of "
                        "the business; publicly traded firms narrow it to the stock price because it is observable, "
                        "which works only if markets price the firm reasonably well."
                    ),
                ),
                _step(
                    "Managers vs. Stockholders Agency Costs",
                    objective=(
                        "Identify the ways managers can put their own interests ahead of stockholders, from boards "
                        "packed with insiders to greenmail, golden parachutes, poison pills and overpaying on "
                        "acquisitions."
                    ),
                    query="managerial interests stockholder interests greenmail golden parachutes board insiders",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the rows for a captured board, greenmail, golden parachutes, poison pills and "
                        "overpriced acquisitions, and for each one note who gains, who pays, and which check on "
                        "managers failed to stop it."
                    ),
                    takeaway=(
                        "When boards are packed with insiders, as Disney's 17-member board with 8 insiders was in "
                        "1997, managers can use greenmail, golden parachutes, poison pills and overpriced acquisitions "
                        "to protect themselves at stockholders' expense."
                    ),
                ),
                _step(
                    "Bondholders, Markets & Social Costs",
                    objective=(
                        "Describe how a manager who maximizes the stock price at any cost can hurt lenders, mislead "
                        "financial markets and create social costs, and why each conflict weakens the stock price as a "
                        "measure of value."
                    ),
                    query="bondholders minimize credit risk markets society social costs economic pie",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the 'What are the conflicts of interest?' slide, find what lenders want (low credit "
                        "risk, with interest and principal paid) and what society wants (a bigger economic pie without "
                        "social costs), then name one way a manager chasing the stock price could hurt each."
                    ),
                    takeaway=(
                        "Maximizing the stock price serves the whole firm only if lenders are protected, markets get "
                        "honest and timely information, and the firm bears its own social costs; when managers rip off "
                        "bondholders, hide bad news or push costs onto society, the stock price stops tracking value."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1", "2", "3", "4"),
                topics=(
                    "maximizing firm value",
                    "stockholder and manager conflicts",
                    "lender conflicts",
                    "market information and social costs",
                ),
            ),
        ),
        _lesson(
            "cf-02-risk-free-rates-erp",
            "Risk-Free Rates & Equity Risk Premiums",
            summary=(
                "Every hurdle rate starts with a risk-free rate and a price for taking on risk. Learn what makes a "
                "rate truly risk-free, how to estimate the equity risk premium from history or from today's stock "
                "prices, how to add country risk, and how the pieces combine into a cost of equity."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "What Makes an Asset Truly Risk-Free",
                    objective=(
                        "Explain why a risk-free asset must have no default risk and no reinvestment risk, and why the "
                        "risk-free rate has to be in the same currency as the cash flows being discounted."
                    ),
                    query="riskfree rate no default risk no reinvestment risk government bond currency",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Treat the risk-free rate like a promise from a friend who never breaks one: click the default "
                        "risk and reinvestment risk nodes, follow their arrows to the risk-free rate, then click the "
                        "pitfall node to see why a government bond with default risk needs its default spread netted "
                        "out."
                    ),
                    takeaway=(
                        "An investment is risk-free only when its actual return always equals its expected return, "
                        "which rules out default and reinvestment risk; a government bond yield qualifies only after "
                        "any sovereign default spread is removed, as in 4.30% minus 0.80% for the Chinese renminbi."
                    ),
                ),
                _step(
                    "Historical vs. Implied Equity Risk Premium",
                    objective=(
                        "Compare the survey, historical and implied approaches to estimating the equity risk premium, "
                        "and explain why a backward-looking historical average can be a poor guide to the premium "
                        "investors demand today."
                    ),
                    query="equity risk premium survey historical premium implied premium forward looking",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the historical and implied premium columns on what each one uses (past returns or "
                        "today's prices and expected cash flows), how noisy it is and how fast it reacts, then decide "
                        "which you would trust in the middle of a market crisis."
                    ),
                    takeaway=(
                        "Surveys capture hopes rather than expectations, and historical premiums look backward, assume "
                        "mean reversion and carry huge standard errors, so a forward-looking implied premium backed "
                        "out of today's stock prices better reflects what investors demand now."
                    ),
                ),
                _step(
                    "Country Risk Premiums",
                    objective=(
                        "Calculate a country risk premium by scaling a country's sovereign default spread by how much "
                        "more volatile its equity market is than its government bonds."
                    ),
                    query="country risk premium default spread relative standard deviation equity government bond",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the default spread chip and then the relative volatility chip, the standard deviation "
                        "of the equity index over that of the government bond, and rework the example with a 21% "
                        "equity and 15% bond standard deviation to see the spread scaled up by about 1.4 times."
                    ),
                    takeaway=(
                        "A country risk premium starts with the sovereign default spread and scales it by the "
                        "volatility of the country's equities relative to its government bonds, because equity in a "
                        "risky country is riskier than the country's own debt."
                    ),
                ),
                _step(
                    "Building Expected Equity Return",
                    objective=(
                        "Combine a risk-free rate, a beta and an equity risk premium into a CAPM cost of equity, the "
                        "return that equity investors need to break even on a company's stock."
                    ),
                    query="cost of equity Disney Tata Motors riskfree rate beta equity risk premium",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "Set Risk-free rate to 2.8% and Equity risk premium to 5.8%, then set Unlevered beta to 0.9, "
                        "Debt to equity, D/E to 15% and Marginal tax rate to 36%, and check that Levered beta lands "
                        "near 1.0 and Cost of equity (CAPM) near Disney's 8.52%."
                    ),
                    takeaway=(
                        "The CAPM cost of equity is the risk-free rate plus beta times the equity risk premium; for "
                        "Disney in November 2013 that was 2.75% + 1.0013 x 5.76% = 8.52%, the return its stockholders "
                        "needed to break even."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("5", "6", "7", "8"),
                topics=(
                    "risk-free rate and currency",
                    "historical versus implied premiums",
                    "country risk premiums",
                    "CAPM cost of equity",
                ),
            ),
        ),
        _lesson(
            "cf-03-regression-bottom-up-betas",
            "Regression Betas vs. Bottom-Up Betas",
            summary=(
                "Beta measures how much risk an investment adds to a diversified portfolio. Read what a regression of "
                "a stock's returns against the market tells you, see why that beta is so noisy, and build a better "
                "bottom-up beta from the businesses a company is in and how much it borrows."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Reading a Market Regression Beta",
                    objective=(
                        "Read a regression of a stock's returns against a market index, treating the slope as the "
                        "beta, the intercept as a performance measure and the R-squared as the share of risk that "
                        "comes from the market."
                    ),
                    query="regression beta slope intercept Jensen alpha R squared Disney returns market index",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide with Disney's historical beta, find the regression (Return on Disney = 0.0071 "
                        "+ 1.2517 x Return on Market, R-squared 0.73, standard error 0.10), and say what the 1.25 "
                        "slope and the 73% R-squared each tell you about Disney's risk."
                    ),
                    takeaway=(
                        "In a regression of stock returns on market returns the slope is the beta (1.25 for Disney), "
                        "the intercept compared with Rf(1 - b) gives Jensen's alpha, and the R-squared (73%) is the "
                        "share of risk that comes from the market rather than the firm."
                    ),
                ),
                _step(
                    "Why Regression Betas Are Noisy",
                    objective=(
                        "Use a beta's standard error to put 67% and 95% confidence ranges around a regression beta, "
                        "and explain why young or volatile companies have the noisiest beta estimates."
                    ),
                    query="standard error beta huge range true beta young company noisy LinkedIn",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to 1.25 and Spread (σ) to 0.10 to draw Disney's beta estimate and read the ±1σ band "
                        "from 1.15 to 1.35, then set Mean to 1.6 and Spread (σ) to 0.75, LinkedIn's numbers, and watch "
                        "the band swallow almost every plausible beta."
                    ),
                    takeaway=(
                        "A regression beta is an estimate drawn from a distribution, not a fact: Disney's 1.25 with a "
                        "0.10 standard error could be anywhere from 1.05 to 1.45 at 95% confidence, and a young "
                        "company's standard error can be several times larger."
                    ),
                ),
                _step(
                    "Unlevering & Relevering Bottom-Up Betas",
                    objective=(
                        "Calculate a bottom-up beta by unlevering the median beta of comparable firms, removing the "
                        "effect of their cash, and relevering the business beta at the company's own debt to equity "
                        "ratio."
                    ),
                    query="unlever median regression beta gross debt equity ratio cash movie business relever",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the regression beta chip (1.24 for the median movie company) and the debt to equity "
                        "chip (27.06%), follow the worked substitution to an unlevered beta of 1.0668, then see how "
                        "removing the 2.96% cash holding lifts the pure movie business beta to 1.0993."
                    ),
                    takeaway=(
                        "A bottom-up beta averages the betas of many comparable firms, which shrinks the standard "
                        "error, strips out their leverage with unlevered beta = levered beta / (1 + (1 - t) D/E) and "
                        "their cash, then relevers at the firm's own debt to equity ratio."
                    ),
                ),
                _step(
                    "Operating Leverage & Beta Drivers",
                    objective=(
                        "Explain how the kind of product a firm sells, the share of its costs that are fixed and its "
                        "borrowing drive its beta, and measure operating leverage from changes in operating income and "
                        "revenues."
                    ),
                    query="operating leverage percentage change operating income revenues fixed costs beta Disney",
                    widget="ValuationCalculator",
                    preset="capm_beta",
                    experiment=(
                        "Set Unlevered beta to 0.9 for a business with mostly variable costs, then raise it to 1.3 for "
                        "a high fixed cost business like an airline and push Debt to equity, D/E from 0% to 100%, "
                        "watching Levered beta and Cost of equity (CAPM) compound both kinds of leverage."
                    ),
                    takeaway=(
                        "Beta rises with discretionary, cyclical products, with fixed costs that magnify swings in "
                        "revenue (Delta lost 3% of its revenues and 45% of its operating profit), and with debt; "
                        "operating leverage can be proxied by the percent change in operating income over the percent "
                        "change in revenues."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("9", "10", "11", "12"),
                topics=(
                    "reading a beta regression",
                    "standard error of beta",
                    "unlevering and relevering betas",
                    "operating and financial leverage",
                ),
            ),
        ),
        _lesson(
            "cf-04-cost-of-debt-and-wacc",
            "Cost of Debt, Synthetic Ratings & WACC",
            summary=(
                "Borrowing has a cost too, and it depends on how likely the firm is to default. Estimate a synthetic "
                "rating from the interest coverage ratio, turn it into a pre-tax and after-tax cost of debt, weight "
                "debt and equity at market values into a cost of capital, and see how that cost shifts as the firm "
                "borrows more."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Synthetic Ratings from Interest Coverage",
                    objective=(
                        "Estimate a synthetic bond rating by computing the interest coverage ratio, operating income "
                        "divided by interest expense, and looking it up in a table of ratings and default spreads."
                    ),
                    query="interest coverage ratio synthetic rating Disney Vale Bookscape Tata Motors",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the rows for Disney (coverage of 22.57, AAA), Vale (11.67, AA), Tata Motors (4.51, "
                        "A-) and Bookscape (5.16, A-), then explain why Disney's actual A rating sits below its "
                        "synthetic AAA and Vale's actual A- below its synthetic AA."
                    ),
                    takeaway=(
                        "The interest coverage ratio maps to a synthetic rating and default spread; because it rests "
                        "on one ratio and one year of income, it can differ from actual ratings that weigh other "
                        "ratios, normalized earnings and country risk."
                    ),
                ),
                _step(
                    "Pre-Tax vs. After-Tax Cost of Debt",
                    objective=(
                        "Calculate a pre-tax cost of debt as the risk-free rate plus a default spread, then convert it "
                        "to an after-tax cost with the marginal tax rate because interest expenses are tax deductible."
                    ),
                    query="cost of debt riskfree rate default spread after-tax marginal tax rate tax deductible",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the risk-free rate and default spread chips to rebuild Bookscape's 4.05% pre-tax cost "
                        "of debt from its 1.30% A- spread, then click the marginal tax rate chip (40%) and confirm the "
                        "after-tax cost of 4.05% x (1 - 0.40) = 2.43%."
                    ),
                    takeaway=(
                        "The pre-tax cost of debt is the risk-free rate plus the default spread, plus a country spread "
                        "when the rating ignores country risk, and the after-tax cost multiplies it by one minus the "
                        "marginal tax rate, the rate on the last dollar of income."
                    ),
                ),
                _step(
                    "Market Value Weights & WACC",
                    objective=(
                        "Calculate a weighted average cost of capital by weighting the cost of equity and the "
                        "after-tax cost of debt by the market values, not the book values, of equity and debt."
                    ),
                    query=(
                        "Disney cost of capital market value weights divisional costs of capital after-tax cost of debt"
                    ),
                    widget="ValuationCalculator",
                    preset="wacc",
                    experiment=(
                        "Set Risk-free rate to 2.8%, Equity beta to 1.0, Equity risk premium to 5.8%, Pre-tax cost of "
                        "debt to 3.8%, Marginal tax rate to 36% and Debt ratio, D/(D+E) to 12%, and check that WACC "
                        "lands close to Disney's 7.81%."
                    ),
                    takeaway=(
                        "The cost of capital weights each source of funding by its market value: Disney's 8.52% cost "
                        "of equity at 88.4% and its 2.4% after-tax cost of debt at 11.6% give 7.81%, and the weights "
                        "must always add up to 100%."
                    ),
                ),
                _step(
                    "WACC Sensitivity to Leverage",
                    objective=(
                        "Trace how a rising debt ratio pushes up the levered beta, the cost of equity and the cost of "
                        "debt together, and explain why the cost of capital first falls and then rises."
                    ),
                    query="debt ratio rises levered beta cost of equity cost of debt rating",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Find the cell for a 10% debt ratio, then move along the row toward 90% and watch the cost of "
                        "capital stop falling and start climbing as the cost of equity accelerates and the rating, and "
                        "with it the cost of debt, gets worse."
                    ),
                    takeaway=(
                        "As debt rises the levered beta and cost of equity climb ever faster, from about 8% with no "
                        "debt to 38.69% at a 90% debt ratio for Disney, and the rating falls, so cheaper debt lowers "
                        "the cost of capital only up to a point."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("13", "14", "15", "16"),
                topics=(
                    "synthetic ratings and default spreads",
                    "after-tax cost of debt",
                    "market value weights",
                    "cost of capital and leverage",
                ),
            ),
        ),
        _lesson(
            "cf-05-investment-returns-npv-irr",
            "Measuring Investment Returns: NPV, IRR & Hurdle Rates",
            summary=(
                "A project earns its keep only if it returns more than its hurdle rate. Compare accounting returns "
                "with cash flow returns, learn which cash flows belong in the analysis, use NPV and IRR to decide, and "
                "count the side costs and benefits a project creates for the rest of the firm."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Accounting Return vs. Cash Flow Return",
                    objective=(
                        "Contrast a project's accounting return on capital, built on earnings and book capital, with "
                        "its cash flows, by converting operating income into the cash the project actually generates."
                    ),
                    query=(
                        "theme park accounting return on capital earnings cash flows depreciation capex working capital"
                    ),
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the after-tax operating income bar, click depreciation, capital expenditures and the "
                        "change in working capital in turn, and use the running total to explain why a theme park's "
                        "cash flows are deeply negative in the early years, when the big capital expenditures go in."
                    ),
                    takeaway=(
                        "Accounting returns divide earnings by book capital over an arbitrary period, while cash flows "
                        "add back depreciation and subtract capital expenditures and working capital investment, so "
                        "they track when cash actually comes in and goes out, which is what creates value."
                    ),
                ),
                _step(
                    "Incremental Cash Flows & Sunk Costs",
                    objective=(
                        "Identify a project's incremental cash flows by removing sunk costs that are already spent and "
                        "allocated costs that do not change with the decision."
                    ),
                    query="incremental cash flows sunk costs ignore allocated costs project",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Read the year-0 bar knowing that half a billion of the $2.5 billion investment in the theme "
                        "park was already spent and is sunk, then drag the Discount rate slider and watch how the Net "
                        "present value readout depends on the later operating years."
                    ),
                    takeaway=(
                        "Only cash flows that change because of the decision count: ask what happens if you take the "
                        "project and what happens if you don't, and an item that is the same either way, like the half "
                        "billion already spent on the theme park, does not belong in the analysis."
                    ),
                ),
                _step(
                    "NPV vs. IRR Decision Rules",
                    objective=(
                        "Apply the NPV and IRR decision rules to a project and explain why they can rank projects "
                        "differently when the projects differ in scale or in what each rule assumes about "
                        "reinvestment."
                    ),
                    query="NPV IRR internal rate of return decision rule hurdle rate project",
                    widget="ValuationCalculator",
                    preset="npv_irr",
                    experiment=(
                        "Raise Discount rate (hurdle rate) from 5% to 25% and watch Net present value (NPV) cross zero "
                        "where it equals the Internal rate of return (IRR); then double Initial investment and Annual "
                        "cash flow together and see NPV double while IRR stays put."
                    ),
                    takeaway=(
                        "Accept a project when its NPV is positive or its IRR beats the hurdle rate; the rules agree "
                        "on a single project but can rank projects differently, because IRR ignores scale and assumes "
                        "reinvestment at the IRR while NPV assumes reinvestment at the hurdle rate."
                    ),
                ),
                _step(
                    "Side Costs, Synergies & Project Risk",
                    objective=(
                        "Decide when side costs, such as using excess capacity or cannibalizing existing sales, and "
                        "side benefits such as synergy belong in a project's incremental cash flows."
                    ),
                    query="side costs product cannibalization excess capacity side benefits synergy",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on whether a project that uses a plant's excess capacity gets that "
                        "capacity for free, commit to an answer before opening the hint, then use the explanation to "
                        "decide whether the cost belongs in the project's cash flows."
                    ),
                    takeaway=(
                        "Excess capacity is not free if the firm will need it later, lost sales are cannibalization "
                        "only if competitors would not have taken them anyway, and synergies with existing businesses "
                        "are real cash flows to project and value, not afterthoughts."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("17", "18", "19", "20", "21"),
                topics=(
                    "accounting returns versus cash flows",
                    "incremental cash flows and sunk costs",
                    "NPV and IRR decision rules",
                    "side costs and synergies",
                ),
            ),
        ),
        _lesson(
            "cf-06-financing-tradeoff-optimal-mix",
            "The Financing Trade-Off & Optimal Capital Structure",
            summary=(
                "Debt saves taxes and keeps managers disciplined, but it also raises the risk of bankruptcy and "
                "creates conflicts with lenders. Weigh that trade-off, use the cost of capital approach to find the "
                "debt ratio that minimizes the cost of capital and maximizes firm value, and check it against peers."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Debt Tax Shield vs. Bankruptcy Distress",
                    objective=(
                        "Weigh the benefits of borrowing, tax savings and added discipline on managers, against its "
                        "costs, expected bankruptcy costs, conflicts with lenders and lost flexibility."
                    ),
                    query="tax benefit debt interest tax deductible expected bankruptcy costs distress trade off",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of debt as a medicine that helps only in the right dose: click the tax benefit and "
                        "discipline nodes and follow their arrows into firm value, then click the pitfall node, "
                        "expected bankruptcy costs, and trace how volatile earnings make its arrow heavier."
                    ),
                    takeaway=(
                        "Debt's benefits are the interest tax deduction, worth more at higher marginal tax rates, and "
                        "the discipline it imposes on managers; its costs are expected bankruptcy costs, which rise "
                        "with earnings volatility, conflicts with lenders and lost financial flexibility."
                    ),
                ),
                _step(
                    "Cost of Capital Curve Across Debt Ratios",
                    objective=(
                        "Trace a firm's cost of capital across debt ratios from 0% to 90%, as cheaper after-tax debt "
                        "replaces equity while the costs of equity and debt both rise, and find where it bottoms out."
                    ),
                    query="Disney cost of capital schedule debt ratios minimized optimal debt ratio 40%",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Drag the Debt ratio slider from 0% to 90% in 10-point steps, watch the cost of equity and "
                        "after-tax cost of debt curves climb, and stop where the WACC curve bottoms out, noting the "
                        "credit rating readout at that point."
                    ),
                    takeaway=(
                        "At low debt ratios cheaper after-tax debt replaces costly equity and the cost of capital "
                        "falls, but past an inflection point, 40% for Disney, the rising costs of equity and debt push "
                        "it back up, and indirect bankruptcy costs make crossing that point even more dangerous."
                    ),
                ),
                _step(
                    "Minimizing WACC to Maximize Firm Value",
                    objective=(
                        "Explain why, with operating cash flows unchanged, the debt ratio that minimizes the cost of "
                        "capital is the one that maximizes firm value, and measure the value of debt's tax benefit."
                    ),
                    query="lower cost of capital higher firm value optimal debt ratio maximize value",
                    widget="ValuationCalculator",
                    preset="debt_tradeoff",
                    experiment=(
                        "Raise Debt from 0 to 400 with Marginal tax rate at 25% and watch Levered firm value climb by "
                        "the tax rate times the debt, then set Marginal tax rate to 0% and see the advantage of "
                        "borrowing disappear."
                    ),
                    takeaway=(
                        "Firm value is the operating cash flows discounted at the cost of capital, so the debt ratio "
                        "with the lowest cost of capital gives the highest value; the tax benefit alone adds the "
                        "marginal tax rate times the debt, until expected distress costs catch up."
                    ),
                ),
                _step(
                    "Industry & Peer Comparisons",
                    objective=(
                        "Compare a firm's debt ratio with its industry average and with a regression of debt ratios on "
                        "tax rates, earnings volatility and cash flows across peers, as a check on the cost of capital "
                        "approach."
                    ),
                    query="compare debt ratio industry peers sector regression debt ratio comparable firms",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the firm's debt ratio column with the industry average, then apply the adjustments "
                        "for higher tax rates, lower insider ownership, more stable income and more intangible assets "
                        "to decide whether it should borrow more or less than its peers."
                    ),
                    takeaway=(
                        "The safest place for a firm is close to its industry average, adjusted for differences: "
                        "higher tax rates, lower insider ownership and more stable income justify more debt, more "
                        "intangible assets justify less, and a regression across peers puts numbers on those "
                        "adjustments."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("22", "23", "24", "25", "26"),
                topics=(
                    "benefits and costs of debt",
                    "cost of capital approach",
                    "optimal debt ratio and firm value",
                    "comparing debt ratios with peers",
                ),
            ),
        ),
        _lesson(
            "cf-07-designing-debt-moving-optimal",
            "Designing the Right Debt & Moving to Optimal",
            summary=(
                "Knowing how much to borrow is only half the job; you also have to choose what kind of debt and how "
                "fast to change. Match debt to the assets it funds in maturity, currency and fixed or floating rates, "
                "and decide whether to move to the optimal mix gradually or all at once."
            ),
            minutes=25,
            level="Advanced",
            steps=(
                _step(
                    "Matching Debt Cash Flows to Asset Cash Flows",
                    objective=(
                        "Explain why matching the cash flows on debt to the cash flows on the assets it finances "
                        "lowers default risk and increases the amount a firm can borrow."
                    ),
                    query="design debt match debt up to assets cash flows reduce default risk",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Picture a mortgage paid from a salary in the same currency: click the asset cash flow node "
                        "and the debt payment node, follow the arrow labelled matching to the output node, higher debt "
                        "capacity, then click the pitfall node to see what happens when firm value falls but the debt "
                        "does not."
                    ),
                    takeaway=(
                        "When debt payments move with the cash flows of the assets they fund, firm value and debt "
                        "value rise and fall together, lowering the chance that firm value drops below the debt, so "
                        "matched debt reduces default risk and raises debt capacity."
                    ),
                ),
                _step(
                    "Maturity, Currency & Fixed vs. Floating",
                    objective=(
                        "Choose a debt's maturity, currency and fixed or floating rate by asking how long the assets' "
                        "cash flows last, what currency they arrive in and how they respond to inflation."
                    ),
                    query="currency of debt cash flows fixed rate floating rate inflation pricing power maturity",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the maturity, currency and fixed versus floating rows for a firm with 70% of its cash "
                        "flows in US dollars and 30% in euros, and decide what mix of dollar and euro debt, and which "
                        "rate type, best matches those cash flows."
                    ),
                    takeaway=(
                        "Long-lived assets call for long-duration debt, cash flows in several currencies call for debt "
                        "in the same mix (70% dollar cash flows suggests about 70% dollar debt), and floating-rate "
                        "debt suits firms whose cash flows rise with inflation."
                    ),
                ),
                _step(
                    "Gradual vs. Immediate Leverage Shifts",
                    objective=(
                        "Decide whether an underlevered or overlevered firm should move to its optimal debt ratio "
                        "quickly or gradually, and whether to get there by changing its projects or by recapitalizing."
                    ),
                    query="underlevered overlevered move optimal quickly gradually takeover target good projects",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Find the current debt ratio on the WACC curve, then drag the Debt ratio slider toward the "
                        "minimum and decide: a takeover target should make the move in one jump, while a firm with "
                        "good projects can fund them with debt and move gradually."
                    ),
                    takeaway=(
                        "An overlevered firm under bankruptcy threat should cut debt quickly with equity-for-debt "
                        "swaps or asset sales, an underlevered takeover target should borrow and buy back stock "
                        "quickly, and otherwise firms with good projects can move gradually by funding them with debt."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("27", "28", "29", "30"),
                topics=(
                    "matching debt to assets",
                    "debt maturity and duration",
                    "currency and fixed versus floating rates",
                    "speed of moving to the optimal",
                ),
            ),
        ),
        _lesson(
            "cf-08-dividend-policy-returning-cash",
            "Dividend Policy, Buybacks & Returning Cash",
            summary=(
                "When a business cannot find projects that beat its hurdle rate, it should return the cash to its "
                "owners. Compare dividends with buybacks, measure how much a firm could have returned with free cash "
                "flow to equity, and judge whether stockholders should trust managers to hold on to cash."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Dividends vs. Stock Buybacks",
                    objective=(
                        "Compare dividends and stock buybacks as ways of returning cash, and explain why companies "
                        "have shifted toward buybacks when dividends are sticky and follow earnings."
                    ),
                    query="dividends sticky follow earnings buybacks flexible cash returned",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the dividends and buybacks columns on flexibility, investor taxes and what each "
                        "signals, then decide which one a company with volatile earnings should use to return a "
                        "one-time cash windfall."
                    ),
                    takeaway=(
                        "Dividends are sticky and follow earnings, so firms set them at levels they can sustain, while "
                        "buybacks can be scaled up or down each year, which is why companies have shifted much of the "
                        "cash they return from dividends to buybacks."
                    ),
                ),
                _step(
                    "Free Cash Flow to Equity Capacity",
                    objective=(
                        "Measure how much cash a firm could have returned to stockholders by computing free cash flow "
                        "to equity, the cash left after reinvestment and net debt payments."
                    ),
                    query="free cash flow to equity net income depreciation capital expenditures working capital debt",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the net income bar, add depreciation, subtract capital expenditures and the change "
                        "in non-cash working capital, add net new debt, and compare the free cash flow to equity total "
                        "with what the firm actually paid out in dividends and buybacks."
                    ),
                    takeaway=(
                        "Free cash flow to equity is net income plus depreciation, minus capital expenditures and the "
                        "change in non-cash working capital, plus new debt issued minus debt repaid: the cash a firm "
                        "could afford to return to its stockholders."
                    ),
                ),
                _step(
                    "Returning Cash vs. Reinvesting",
                    objective=(
                        "Connect the dividend decision to the investment decision by comparing a firm's return on "
                        "capital with its hurdle rate before deciding how much cash flow to reinvest or return."
                    ),
                    query="cash returned free cash flow to equity good projects bad projects trust management",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Set Return on capital to 12% and raise Reinvestment rate from 20% to 60%, watching Expected "
                        "growth rise while Free cash flow to the firm (FCFF) shrinks; then cut Return on capital to 6% "
                        "and ask whether that growth is worth the cash it consumes."
                    ),
                    takeaway=(
                        "A firm whose projects earn more than its cost of capital creates value by reinvesting, while "
                        "a firm with poor projects should return the cash, because growth bought with returns below "
                        "the hurdle rate destroys value."
                    ),
                ),
                _step(
                    "Assessing Management's Cash Trust",
                    objective=(
                        "Explain why stockholders let some managers build up cash but demand it back from others, "
                        "based on the firm's record of project choices and its future investment opportunities."
                    ),
                    query="trust management cash balance Chrysler Microsoft pressure return cash stockholders",
                    widget="LectureVideoCard",
                    experiment=(
                        "Play the clip where Damodaran contrasts Microsoft in 2001 with Chrysler in 1994, and note how "
                        "each built up its cash balance and why only Chrysler's stockholders, at first, pushed to get "
                        "their cash back."
                    ),
                    takeaway=(
                        "Stockholders trust managers with cash when the firm has a record of good projects, as "
                        "Microsoft had in 2001, and demand it back when they doubt the managers' choices, and that "
                        "trust can vanish quickly, as Microsoft found by 2003."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("31", "32", "33", "34", "35"),
                topics=(
                    "dividends versus buybacks",
                    "free cash flow to equity",
                    "returning versus reinvesting cash",
                    "trusting managers with cash",
                ),
            ),
        ),
    ),
)


# VAL-301 valuation (Course 5): Online slides plus transcripts of four offerings; post-class tests for 1-24 and 19A.
_VALUATION = _course(
    "valuation",
    "VAL-301",
    order=5,
    prerequisite="corporate-finance",
    track="valuation-investing",
    title="Valuation",
    short_title="Valuation",
    level="Core",
    hours="4 hrs",
    tagline=(
        "Value any business by turning its story into cash flows, growth and risk, then check the answer against how "
        "the market prices its peers."
    ),
    outcome=(
        "Build a discounted cash flow valuation from story to value per share, adjust it for cash, options and "
        "distress, and price a company against its peers with multiples."
    ),
    lessons=(
        _lesson(
            "val-01-intrinsic-value-narrative-numbers",
            "Intrinsic Value, Myths & Narrative to Numbers",
            summary=(
                "Valuation is not a search for one true number; it turns a story about a business into cash flows, "
                "growth and risk. Meet the three approaches to valuation, learn to convert a story into the drivers of "
                "value, and test whether that story is possible, plausible and probable."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "Three Approaches to Valuation",
                    objective=(
                        "Distinguish intrinsic valuation, which values an asset from its cash flows and risk, from "
                        "relative valuation, which prices it against comparable assets, and from contingent claim "
                        "valuation, which uses option pricing models."
                    ),
                    query="approaches valuation intrinsic relative contingent claim option pricing models",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of valuing a house three ways, from the rent it brings in, from what the neighbors sold "
                        "for, or as an option to rebuild: click the intrinsic, relative and contingent claim nodes, "
                        "follow each arrow to the inputs it needs, then click the pitfall node to see why the answers "
                        "can differ."
                    ),
                    takeaway=(
                        "Intrinsic valuation discounts expected cash flows at a rate that reflects their risk, "
                        "relative valuation prices an asset off how the market prices similar assets, and contingent "
                        "claim valuation uses option pricing models for assets with option-like payoffs."
                    ),
                ),
                _step(
                    "Turning a Business Story Into Drivers",
                    objective=(
                        "Convert a business story into the drivers of value, from the size of the total market and the "
                        "company's market share to its revenues, operating margin, reinvestment and risk."
                    ),
                    query="Uber story urban car service total market market share revenues operating margin",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the total market bar for an urban car service, apply the market share to reach "
                        "revenues, subtract operating expenses to reach operating income, then subtract taxes and "
                        "reinvestment, and name the part of the Uber story each bar puts a number on."
                    ),
                    takeaway=(
                        "Every part of a story should show up as a number: calling Uber an urban car service sets the "
                        "size of its total market, its competitive edge sets its market share and margins, and its "
                        "business model sets how much it must reinvest and how risky it is."
                    ),
                ),
                _step(
                    "Possible, Plausible & Probable Checks",
                    objective=(
                        "Test a valuation story by asking whether it is possible, plausible and probable, and explain "
                        "why the bias every storyteller brings makes these checks necessary before the story becomes "
                        "numbers."
                    ),
                    query="plausible probable story valuation biased objective search true value precise",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide on misconceptions about valuation, read Myth 1 and its truths that all "
                        "valuations are biased and that the bias tracks who pays you, then explain how running your "
                        "story through the possible, plausible and probable tests keeps that bias in check."
                    ),
                    takeaway=(
                        "A possible story is not a fairy tale, a plausible one has been pulled off somewhere before, "
                        "and a probable one has evidence behind it; the Yankees winning 157 of 162 games is possible, "
                        "but neither plausible nor probable."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1", "2", "3"),
                topics=(
                    "three approaches to valuation",
                    "turning stories into numbers",
                    "possible, plausible and probable",
                    "bias in valuation",
                ),
            ),
        ),
        _lesson(
            "val-02-discount-rates-country-risk",
            "Valuation Discount Rates & Operating Consistency",
            summary=(
                "A discount rate has to match the cash flows it discounts, in currency and in risk. Keep currencies "
                "and inflation consistent, measure a company's exposure to country risk from where it does business, "
                "and let the cost of capital change as the company matures."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Matching Cash Flow Currency to Discount Rate",
                    objective=(
                        "Convert a discount rate from one currency to another by adjusting for the difference in "
                        "expected inflation, so that the currency of the discount rate always matches the currency of "
                        "the cash flows."
                    ),
                    query="convert dollar cost of capital other currency inflation differential",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the US risk-free rate chip (2%) and the inflation chips for the US (1.5%) and Egypt "
                        "(15%), then rework the example to get an Egyptian pound risk-free rate of about 15.5% from "
                        "the 13.5-point inflation differential."
                    ),
                    takeaway=(
                        "Keep currencies consistent: discount Egyptian pound cash flows at a pound rate, roughly the "
                        "dollar rate plus the inflation differential (2% + 13.5% = 15.5%), because pairing "
                        "high-inflation cash flows with a low-inflation discount rate overstates value."
                    ),
                ),
                _step(
                    "Country Risk Exposure by Revenue",
                    objective=(
                        "Measure a company's exposure to country risk from where it does business, weighting country "
                        "risk premiums by its revenues or operations rather than by where it is incorporated."
                    ),
                    query="country risk exposure where company does business revenues weighted equity risk premium",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the location-based and operation-based columns for Embraer, which drew only 3% of its "
                        "2004 revenues from Brazil, and see how weighting country risk premiums by revenues shrinks "
                        "the premium its Brazilian incorporation alone would assign."
                    ),
                    takeaway=(
                        "Country risk comes from where a company operates, not where it is incorporated, so the equity "
                        "risk premium should be a revenue- or operations-weighted average of the premiums of the "
                        "countries it does business in."
                    ),
                ),
                _step(
                    "Dynamic WACC as Firms Mature",
                    objective=(
                        "Explain why a company's cost of capital should move toward that of a mature company as it "
                        "grows up, with its beta moving toward one and its debt ratio and rating reaching sustainable "
                        "levels."
                    ),
                    query="cost of capital stable growth beta closer one debt ratio mature company",
                    widget="ValuationCalculator",
                    preset="wacc",
                    experiment=(
                        "Start with Equity beta at 1.6 and Pre-tax cost of debt at 12% for a risky young company, then "
                        "move Equity beta to 1.0 and Pre-tax cost of debt to 6% as its rating improves, and watch WACC "
                        "fall toward a mature company's level."
                    ),
                    takeaway=(
                        "A stable company needs inputs a stable company can carry, so as the debt ratio and rating "
                        "normalize and beta drifts toward one, the cost of capital falls, as when one valuation moved "
                        "from 13.38% in high growth to 7.15% in stable growth."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("4", "5", "6"),
                topics=(
                    "currency consistency",
                    "inflation differentials",
                    "country risk exposure by revenues",
                    "cost of capital as firms mature",
                ),
            ),
        ),
        _lesson(
            "val-03-free-cash-flows-reinvestment",
            "Estimating Free Cash Flows (FCFF) & Reinvestment",
            summary=(
                "Cash flows, not earnings, drive value. Start from operating income, pay the right taxes, subtract "
                "what the business must reinvest in capital expenditures, R&D and working capital, and project those "
                "free cash flows over time while checking that the reinvestment is buying real growth."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Operating Income & Effective vs. Marginal Tax",
                    objective=(
                        "Choose between the effective and the marginal tax rate when computing after-tax operating "
                        "income, and explain why using a low effective tax rate forever inflates value."
                    ),
                    query="effective tax rate marginal tax rate operating income taxes cash flows",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the operating income bar, subtract taxes at a 12% effective rate and then at a 25% "
                        "marginal rate, and watch the after-tax operating income bar shrink, then decide which rate "
                        "belongs in the terminal year."
                    ),
                    takeaway=(
                        "A company paying a 12% effective rate against a 25% marginal rate will look more valuable if "
                        "you assume the low rate forever, so start with the effective rate and move it toward the "
                        "marginal rate over time, because deferrals do not last."
                    ),
                ),
                _step(
                    "Net CapEx, R&D & Working Capital",
                    objective=(
                        "Calculate free cash flow to the firm by subtracting reinvestment, net capital expenditures "
                        "including capitalized R&D and the change in non-cash working capital, from after-tax "
                        "operating income."
                    ),
                    query="reinvestment net capital expenditures R&D capitalize working capital free cash flow firm",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Set Operating income (EBIT) to 1,000 and Marginal tax rate to 25%, then raise Reinvestment "
                        "rate from 20% to 60% and watch Free cash flow to the firm (FCFF) fall from 600 to 300 while "
                        "Expected growth climbs."
                    ),
                    takeaway=(
                        "Free cash flow to the firm is after-tax operating income minus net capital expenditures "
                        "(including capitalized R&D) minus the change in non-cash working capital, so a firm that "
                        "reinvests more today trades cash flow now for growth later."
                    ),
                ),
                _step(
                    "Projecting Multi-Year Free Cash Flows",
                    objective=(
                        "Project a young company's free cash flows year by year from revenue growth, a target "
                        "operating margin and a sales to capital ratio that sets how much it must reinvest."
                    ),
                    query="Sirius revenue growth target operating margin sales to capital ratio reinvestment",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Look at the early bars, where reinvestment pushes free cash flow below zero, then drag the "
                        "Discount rate slider and watch how much of the Value today readout comes from the later "
                        "years, once margins approach their target."
                    ),
                    takeaway=(
                        "When margins are changing, forecast revenues, move the operating margin toward a target, and "
                        "set reinvestment as the change in revenues divided by a sales to capital ratio, as for "
                        "Sirius, whose early cash flows stay negative while it grows."
                    ),
                ),
                _step(
                    "Quality of Reinvestment",
                    objective=(
                        "Judge whether reinvestment creates value by comparing the return on capital the new "
                        "investments will earn with the cost of capital, and separate lasting growth from short-term "
                        "efficiency gains."
                    ),
                    query="growth creates value only return on capital exceeds cost of capital reinvestment",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on a company that reinvests heavily at a return on capital below its "
                        "cost of capital, commit to whether its growth adds or destroys value, and only then open the "
                        "hint."
                    ),
                    takeaway=(
                        "Growth adds value only when new investments earn more than the cost of capital; at a return "
                        "equal to the cost of capital it is value neutral, below it destroys value, and efficiency "
                        "gains on existing assets lift growth only for a while."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("7", "8", "9"),
                topics=(
                    "effective versus marginal tax rates",
                    "net capital expenditures and R&D",
                    "working capital",
                    "projecting free cash flows",
                    "quality of reinvestment",
                ),
            ),
        ),
        _lesson(
            "val-04-fundamental-growth-terminal-value",
            "Fundamental Growth & Terminal Value Discipline",
            summary=(
                "Growth is not free; it comes from how much a business reinvests and how well. Tie expected growth to "
                "the reinvestment rate and the return on capital, see how growth compounds over the forecast period, "
                "and close the valuation with a terminal value whose growth can never outrun the economy."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Growth = Reinvestment Rate x ROIC",
                    objective=(
                        "Calculate expected growth in operating income as the reinvestment rate times the return on "
                        "capital, and add efficiency growth when the return on existing assets is changing."
                    ),
                    query="expected growth reinvestment rate return on capital efficiency growth",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the reinvestment rate chip (50%) and the return on capital chip (10%) to get 5% growth "
                        "from new investments, then add the efficiency term and see how a 25% gain from improving "
                        "returns on existing assets lifts growth to 30% for that year."
                    ),
                    takeaway=(
                        "Growth from new investments equals the reinvestment rate times the return on capital, so a "
                        "firm reinvesting 50% at a 10% return grows 5% a year; growth from improving returns on "
                        "existing assets is real but transitory."
                    ),
                ),
                _step(
                    "Compounding Growth Over the Forecast Window",
                    objective=(
                        "Show how a growth rate compounds over the forecast period, and explain why the length of the "
                        "high-growth period should depend on the company's size, its current growth and its barriers "
                        "to entry."
                    ),
                    query="high growth period how long years before stable growth compounding revenues",
                    widget="CashFlowTimelineChart",  # V2-M6: CompoundGrowthVisualizer
                    experiment=(
                        "Set Starting Amount to 100, Annual Rate (%) to 20 and Years to 10 and read a Total Growth "
                        "Multiple of about 6.2, then cut Years to 5 and compare, using the Doubling Time (~72 / r) "
                        "badge to see why each extra year of high growth matters."
                    ),
                    takeaway=(
                        "Growth compounds, so 20% a year for ten years multiplies revenues about 6.2 times; a "
                        "high-growth period should be long only for firms that are growing fast now and protected by "
                        "barriers to entry, and shorter for larger firms."
                    ),
                ),
                _step(
                    "Terminal Value & The Stable-Growth Cap",
                    objective=(
                        "Estimate a terminal value as a growing perpetuity and explain why the stable growth rate can "
                        "never exceed the growth rate of the economy, with the risk-free rate as a sensible cap."
                    ),
                    query="stable growth rate cannot exceed growth rate economy riskfree rate cap",
                    widget="ValuationCalculator",
                    preset="dcf_tv",
                    experiment=(
                        "With Final-year free cash flow at 100 and Cost of capital (WACC) at 8%, raise Stable growth "
                        "rate from 1% to 4% and watch Terminal value climb from about 1,443 to 2,600, then compare the "
                        "Present value of terminal value at each setting."
                    ),
                    takeaway=(
                        "No firm can grow faster than the economy forever, so the stable growth rate should be capped "
                        "at the risk-free rate, and because the terminal value is usually the largest piece of a DCF, "
                        "it is the number that most often gets valuations into trouble."
                    ),
                ),
                _step(
                    "DCF Sensitivity to WACC & Terminal Growth",
                    objective=(
                        "Read a grid of values across costs of capital and stable growth rates, and explain why growth "
                        "adds value in stable growth only when the return on capital exceeds the cost of capital."
                    ),
                    query="value sensitivity cost of capital stable growth rate terminal value percent value",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Find the cell at an 8% cost of capital and 2% stable growth, then move along the growth row "
                        "toward 4% and down the cost of capital column toward 10%, and note which move changes value "
                        "more."
                    ),
                    takeaway=(
                        "Higher stable growth raises value only if the firm earns more than its cost of capital on new "
                        "investments; when the return on capital equals the cost of capital, the excess return is zero "
                        "and growth adds nothing to value."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("10", "11", "12"),
                topics=(
                    "fundamental growth",
                    "length of the high-growth period",
                    "terminal value",
                    "the stable growth cap",
                    "DCF sensitivity",
                ),
            ),
        ),
        _lesson(
            "val-05-loose-ends-cash-options-distress",
            "Loose Ends: Cash, Debt, Employee Options & Distress",
            summary=(
                "The present value of operating cash flows is not yet the value of a share. Bridge from operating "
                "assets to equity by adding cash and cross holdings and subtracting debt, account for employee "
                "options, and adjust for the chance that a distressed company does not survive."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Enterprise Value to Equity Value Bridge",
                    objective=(
                        "Bridge from the value of operating assets to the value of equity by adding cash and "
                        "non-operating assets such as cross holdings, and subtracting debt and minority interests."
                    ),
                    query="operating assets add cash cross holdings subtract debt minority interests equity value",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the value of operating assets, add the cash and cross holdings bars, subtract the "
                        "debt and minority interest bars, and check that the last bar is the value of equity, the "
                        "number you divide by shares outstanding."
                    ),
                    takeaway=(
                        "Discounting free cash flows to the firm values only the operating assets; to reach equity, "
                        "add cash and non-operating assets such as minority cross holdings, then subtract debt and the "
                        "minority interests others own in consolidated subsidiaries."
                    ),
                ),
                _step(
                    "Cash, Cross-Holdings & Debt Market Value",
                    objective=(
                        "Decide when a cash balance deserves a discount and how to value minority and majority cross "
                        "holdings, the non-operating assets most often mishandled on the way to equity value."
                    ),
                    query="cash balance discount trust management cross holdings debt market value",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the cash chip and apply a discount only if management has a history of bad "
                        "acquisitions, then click the cross holdings chip and rework the example for a 60% majority "
                        "holding, counting only your share of that company's equity."
                    ),
                    takeaway=(
                        "Discount cash only when you cannot trust management with it, not because it earns a low "
                        "return, and value cross holdings as your share of each holding's equity rather than at the "
                        "book values accountants report."
                    ),
                ),
                _step(
                    "Employee Stock Options Dilution",
                    objective=(
                        "Compare the ways analysts handle employee stock options, from the fully diluted and treasury "
                        "stock approaches to valuing the options and subtracting them from equity value."
                    ),
                    query="employee options value subtract equity divide shares outstanding restricted stock",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the approaches for a company with $1 billion in equity, 100 million shares and 10 "
                        "million options: fully diluted gives about $9.09 a share, the treasury stock approach $10, "
                        "and subtracting the options' $54.2 million value from equity about $9.46."
                    ),
                    takeaway=(
                        "Value employee options as options, subtract their value from equity value and divide by the "
                        "shares actually outstanding, without also raising the share count, which lands between the "
                        "extremes the fully diluted and treasury stock shortcuts give."
                    ),
                ),
                _step(
                    "Distress Truncation & Survival Probability",
                    objective=(
                        "Explain why a going-concern DCF overvalues a company that may not survive, and adjust value "
                        "for the probability of distress and what the business would fetch in a distress sale."
                    ),
                    query="probability failure distress truncation going concern survival",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Raise Skewness / Fat Tails to fatten the tail-risk zone that stands for failure, watch the "
                        "mean marker pull away from the median, then widen Spread (σ) and see how more uncertainty "
                        "raises the chance of landing in distress."
                    ),
                    takeaway=(
                        "A DCF assumes a going concern, so for a firm that may fail, weight the going-concern value by "
                        "the probability of survival and the distress sale value by the probability of failure, which "
                        "can be backed out of bond ratings or bond prices."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("13", "14", "15"),
                topics=(
                    "from operating assets to equity",
                    "cash and cross holdings",
                    "employee stock options",
                    "distress and the going concern",
                ),
            ),
        ),
        _lesson(
            "val-06-relative-valuation-multiples",
            "Relative Valuation & Multiples (PE, EV/EBITDA, PBV)",
            summary=(
                "Most assets are priced, not valued: buyers look at what similar assets sell for. See how pricing "
                "differs from intrinsic valuation, define and check multiples consistently, trace each multiple back "
                "to its fundamentals, and control for differences in growth and risk across comparable firms."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Pricing vs. Intrinsic Valuation",
                    objective=(
                        "Distinguish the value process, driven by cash flows, growth and risk, from the pricing "
                        "process, driven by mood, momentum and what others are paying, and explain why they can give "
                        "different numbers."
                    ),
                    query="pricing process value process mood momentum pricing game intrinsic value",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of pricing a house off what the neighbors just sold for: click the value node and "
                        "follow its arrows from cash flows, growth and risk, click the price node and trace mood and "
                        "momentum into it, then finish on the pitfall node where the two numbers part ways."
                    ),
                    takeaway=(
                        "Value comes from cash flows, growth and risk, while price is set by demand and supply, mood "
                        "and momentum; most of what passes for valuation is really pricing, and an intrinsic investor "
                        "wins by being right more often than not, even if often alone."
                    ),
                ),
                _step(
                    "Consistency & Companion Variables",
                    objective=(
                        "Check that a multiple is defined consistently, an equity value over an equity measure or a "
                        "firm value over an operating measure, and find the companion variable that best explains it."
                    ),
                    query="multiple consistently defined equity value numerator denominator companion variable",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the PE, price to book and EV/sales rows, check that each pairs an equity value with "
                        "an equity measure or a firm value with an operating measure, then match each to its companion "
                        "variable: growth, return on equity or operating margin."
                    ),
                    takeaway=(
                        "A multiple is consistent only when its numerator and denominator measure the same claim, and "
                        "each multiple has a companion variable that drives it, such as return on equity for price to "
                        "book, which is why most low price to book stocks have low returns on equity."
                    ),
                ),
                _step(
                    "Deconstructing PE & EV/EBITDA",
                    objective=(
                        "Deconstruct the PE ratio with a stable growth dividend model into the payout ratio, expected "
                        "growth and cost of equity, and use the same logic to explain differences in EV/EBITDA."
                    ),
                    query="PE ratio fundamentals higher growth higher risk lower reinvestment payout",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the payout ratio, growth and cost of equity chips in PE = payout ratio x (1 + g) / (r - "
                        "g), then rework the example with higher growth and again with a higher cost of equity, and "
                        "see which way each pushes the PE ratio."
                    ),
                    takeaway=(
                        "Other things equal, higher growth raises the PE ratio, higher risk lowers it and lower "
                        "reinvestment needs raise it, so a stock that looks cheap on PE usually has low growth, high "
                        "risk or a low return on equity and deserves to be cheap."
                    ),
                ),
                _step(
                    "Controlling for Growth & Risk",
                    objective=(
                        "Control for differences in growth and risk across comparable firms, with story-based "
                        "adjustments or a regression of the multiple on its fundamentals, before calling a company "
                        "cheap or expensive."
                    ),
                    query="controlling differences growth risk regression multiples comparable firms",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Find the cell for a firm with average growth and average risk, then move along the growth row "
                        "and down the risk column, and note how far the multiple a firm deserves shifts before "
                        "comparing it with the multiple it trades at."
                    ),
                    takeaway=(
                        "Comparable firms are never truly alike, so control for differences in growth and risk, by "
                        "adjusting the comparison or by regressing the multiple on its fundamentals across the sector "
                        "or the market, before concluding a firm is mispriced."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("16", "17", "18", "19", "19A"),
                topics=(
                    "pricing versus value",
                    "consistent multiples",
                    "companion variables",
                    "PE ratio fundamentals",
                    "controlling for differences",
                ),
            ),
        ),
        _lesson(
            "val-07-young-cyclical-private-firms",
            "Valuing Young, Cyclical, Commodity & Private Firms",
            summary=(
                "Some companies break the standard valuation model: young companies with losses and little history, "
                "cyclical and commodity companies whose earnings swing, and private businesses whose owners are not "
                "diversified. Learn the adjustments each needs, and how to show uncertainty as a range of values."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Valuing Money-Losing Start-Ups",
                    objective=(
                        "Explain why young, money-losing companies are hard to value, with little history, negative "
                        "earnings and a real chance of failure, and why uncertainty is no excuse for not valuing them."
                    ),
                    query="young companies hard value uncertainty excuse venture capitalists life cycle",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Click the Startup and Young growth stages and note what each offers to base a valuation on, "
                        "then click Mature stable and compare how much more history, earnings and comparable firms an "
                        "analyst can lean on there."
                    ),
                    takeaway=(
                        "Young companies have little history, losses and a high chance of failure, so the usual "
                        "crutches of current financials and comparable firms fail, but too much uncertainty is the "
                        "excuse venture capitalists give for not valuing them, not a reason to stop."
                    ),
                ),
                _step(
                    "Normalizing Cyclical & Commodity Earnings",
                    objective=(
                        "Normalize the earnings of cyclical and commodity companies by averaging across a cycle, "
                        "instead of valuing them off a single boom or bust year."
                    ),
                    query="normalize earnings cyclical commodity company averages across cycle last five years",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Watch how the cash flow bars swing with the cycle, then drag the Discount rate slider and "
                        "compare the Value today readout with what you would get by projecting the peak year, or the "
                        "trough year, forever."
                    ),
                    takeaway=(
                        "For cyclical and commodity companies, last year's earnings reflect where the cycle or the "
                        "commodity price happened to be, so normalize them by averaging across the cycle before "
                        "projecting cash flows, and do it the same way for every company you compare."
                    ),
                ),
                _step(
                    "Private Business Illiquidity Discounts",
                    objective=(
                        "Compare how a diversified public investor and an undiversified private owner see the risk in "
                        "a private business, and explain why buyers apply an illiquidity discount."
                    ),
                    query="private business illiquidity discount total beta diversified investor",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the columns for a diversified public buyer and an undiversified private owner on "
                        "which risk counts, which beta applies and how big the illiquidity discount is, then decide "
                        "which buyer will pay more for the same business."
                    ),
                    takeaway=(
                        "An undiversified owner bears all the risk, measured by a total beta that rises as correlation "
                        "with the market falls, and cannot sell easily, so private buyers pay less, with smaller "
                        "discounts for larger, healthier businesses with more liquid assets."
                    ),
                ),
                _step(
                    "Scenario & Probability Weighting",
                    objective=(
                        "Replace single point estimates of growth, margins and risk with ranges and distributions, and "
                        "read the resulting distribution of value instead of one number."
                    ),
                    query="uncertainty distribution simulation range outcomes point estimates",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to your base-case value and widen Spread (σ) to reflect how unsure you are about "
                        "growth and margins, then raise Skewness / Fat Tails and watch the mean and median markers "
                        "separate as the tail-risk zone grows."
                    ),
                    takeaway=(
                        "Under uncertainty you hold a distribution in your head, not a point estimate, so putting "
                        "ranges on key inputs, such as a perpetual growth rate between 1% and 3%, turns one value into "
                        "a distribution of values that shows how wrong you could be."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("20", "21", "22"),
                topics=(
                    "valuing young companies",
                    "normalizing cyclical earnings",
                    "private company discounts",
                    "distributions of value",
                ),
            ),
        ),
        _lesson(
            "val-08-real-options-synergy-acquisitions",
            "Real Options, Acquisition Synergy & Value Enhancement",
            summary=(
                "Some value comes from flexibility, and acquisitions promise synergy. Learn when the options to delay, "
                "expand or abandon add value, how to value synergy without counting it twice, why acquirers so often "
                "overpay, and which levers actually enhance value."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Option to Delay, Expand & Abandon",
                    objective=(
                        "Explain how the options to delay, expand and abandon an investment can add value beyond a "
                        "static NPV, and why waiting has a cost that eats into that option value."
                    ),
                    query="real options delay expand abandon exclusive rights put call capital budgeting",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of a concert ticket you can use tonight or resell later: click the delay, expand and "
                        "abandon nodes and follow each arrow to the value it adds, then click the pitfall node to see "
                        "how the cash flows you give up by waiting shrink the option's value."
                    ),
                    takeaway=(
                        "A patent or undeveloped reserve is an option to delay, a first project can carry an option to "
                        "expand and a way out is an option to abandon, but each year of waiting gives up cash flows, "
                        "so the cost of delay must be netted against the option's value."
                    ),
                ),
                _step(
                    "Valuing Synergy Without Double Counting",
                    objective=(
                        "Value synergy by valuing the firms on their own and then the combined firm with the higher "
                        "growth, lower costs or tax benefits synergy brings, and taking the difference."
                    ),
                    query="synergy value combined firm operating synergy financial synergy double counting",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Start at the bars for the acquirer and the target valued on their own, add the operating "
                        "synergy and financial synergy bars, and check that the combined-firm total does not count the "
                        "same benefit twice."
                    ),
                    takeaway=(
                        "Synergy is the value of the combined firm minus the values of the firms on their own, coming "
                        "from operating synergy, such as higher growth or lower costs, and financial synergy, such as "
                        "tax benefits, and it needs its own cash flows and timing, not a plug."
                    ),
                ),
                _step(
                    "Why Acquirers Overpay",
                    objective=(
                        "Explain why acquiring companies so often pay too much, from focusing on the target instead of "
                        "the price to selling deals as accretive and promising synergy they never deliver."
                    ),
                    query="acquisition right price target walk away table overpay",
                    widget="LectureVideoCard",
                    experiment=(
                        "Play the clip where Damodaran explains that at the right price you can buy the worst possible "
                        "target and come out ahead, and note what he says acquirers spend too much time on and too "
                        "little time asking."
                    ),
                    takeaway=(
                        "Acquirers overpay when they spend their time finding the right target instead of asking what "
                        "they are paying, sell deals as accretive, and pay target stockholders for synergy or debt "
                        "capacity the acquirer itself brings, so the discipline to walk away matters most."
                    ),
                ),
                _step(
                    "Levers of Value Enhancement",
                    objective=(
                        "Identify the levers that enhance value, more cash flow from existing assets, value-creating "
                        "growth, a longer growth period and a lower cost of capital, and test two of them on a "
                        "terminal value."
                    ),
                    query="value enhancement levers cash flows existing assets growth length cost of capital",
                    widget="ValuationCalculator",
                    preset="dcf_tv",
                    experiment=(
                        "Set Cost of capital (WACC) to 9% and raise Final-year free cash flow from 100 to 120, then "
                        "put it back to 100 and lower Cost of capital (WACC) to 8%, and compare how much each lever "
                        "moves the Present value of terminal value."
                    ),
                    takeaway=(
                        "Value rises only if a firm generates more cash flow from existing assets, grows with "
                        "investments that earn more than the cost of capital, stretches its high-growth period or "
                        "lowers its cost of capital; changing its name changes nothing."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("23", "24"),
                topics=("real options", "valuing synergy", "why acquirers overpay", "levers of value enhancement"),
            ),
        ),
    ),
)


# INV-401 investment-philosophies (Course 6): Slides and lecture transcripts; post-class tests with solutions for 1-42N.
_INVESTMENT_PHILOSOPHIES = _course(
    "investment-philosophies",
    "INV-401",
    order=6,
    prerequisite="valuation",
    track="valuation-investing",
    title="Investment Philosophies",
    short_title="Investment Philosophies",
    level="Core",
    hours="3 hrs",
    tagline=(
        "Test every way of beating the market, from value and growth to momentum, information trading, arbitrage and "
        "indexing, against the evidence and its costs, and find the philosophy that fits you."
    ),
    outcome=(
        "Explain the market mistake each major investment philosophy bets on, weigh the evidence and trading costs "
        "behind it, and choose a philosophy that fits your time horizon and temperament."
    ),
    lessons=(
        _lesson(
            "inv-01-risk-trading-costs-efficiency",
            "Risk, Trading Costs & Market Efficiency",
            summary=(
                "An investment philosophy is a set of beliefs about how markets work and where investors go wrong. "
                "Learn what separates a philosophy from a strategy, how trading costs and taxes eat into returns, what "
                "it means for a market to be efficient, and why most active funds still trail the index."
            ),
            minutes=30,
            level="Introductory",
            steps=(
                _step(
                    "What Is an Investment Philosophy",
                    objective=(
                        "Distinguish an investment philosophy, a coherent set of beliefs about how markets work and "
                        "the mistakes investors consistently make, from the narrower strategies that put it into "
                        "practice."
                    ),
                    query="investment philosophy coherent way thinking markets work mistakes strategy",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of a cook's philosophy of food versus a single recipe: click the beliefs node, a view "
                        "of human behavior and of market efficiency, follow its arrow to a strategy such as buying low "
                        "PE stocks, then click the pitfall node to see what is left when a strategy stops working."
                    ),
                    takeaway=(
                        "An investment philosophy is a set of core beliefs about human behavior and market efficiency "
                        "that you can go back to when a strategy stops working, while a strategy, such as buying low "
                        "PE stocks, is just one way to put it into practice."
                    ),
                ),
                _step(
                    "Bid-Ask Spreads, Price Impact & Taxes",
                    objective=(
                        "Break the cost of trading into brokerage, the bid-ask spread, price impact and the cost of "
                        "waiting, add taxes, and explain why strategies that make money on paper often fail in "
                        "practice."
                    ),
                    query="trading costs brokerage bid ask spread price impact taxes",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the brokerage, bid-ask spread and price impact chips in net return = gross return - "
                        "trading costs - taxes, then rework the example for a large order in an illiquid stock and see "
                        "how much of the strategy's paper return survives."
                    ),
                    takeaway=(
                        "Brokerage is the most visible trading cost but usually the smallest; the bid-ask spread, "
                        "price impact and taxes are what turn paper profits into much lower actual returns, because "
                        "you get to spend only what is left after costs and taxes."
                    ),
                ),
                _step(
                    "Weak, Semi-Strong & Strong Efficiency",
                    objective=(
                        "Compare weak, semi-strong and strong form efficiency by the information prices reflect, past "
                        "prices, all public information or private information too, and the strategies each form rules "
                        "out."
                    ),
                    query="weak form semi strong form efficiency prices reflect public private information",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the weak, semi-strong and strong form columns on what the price already reflects, "
                        "then match each with the approach it would defeat: charts of past prices, analysis of "
                        "financial statements and other public information, or trading on inside information."
                    ),
                    takeaway=(
                        "Weak form efficiency says prices reflect past prices, semi-strong adds all public information "
                        "and strong form adds private information, and a market can be efficient for some investors "
                        "and not others because their taxes and trading costs differ."
                    ),
                ),
                _step(
                    "Why Most Active Funds Trail Benchmarks",
                    objective=(
                        "Explain why the average active fund manager trails the index by about 1.5% to 2% a year, and "
                        "how survivor bias makes the record of active funds look better than it really is."
                    ),
                    query="mutual funds underperform index active money managers fail beat market after costs",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to -1.8, the average active fund's yearly shortfall against its index, and widen "
                        "Spread (σ) until the ±1σ band reaches funds that beat the index, then note how much of the "
                        "curve still sits below zero and how dropping failed funds from the left tail would flatter "
                        "the average."
                    ),
                    takeaway=(
                        "In most years the index beats the average active equity fund, which trails it by about 1.5% "
                        "to 2% a year, and because the worst funds close and drop out of the data, survivor bias makes "
                        "the surviving funds look better still."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("1", "2N", "3N", "4N", "5", "6"),
                topics=(
                    "philosophy versus strategy",
                    "trading costs and taxes",
                    "forms of market efficiency",
                    "active fund performance",
                ),
            ),
        ),
        _lesson(
            "inv-02-momentum-technical-analysis",
            "Technical Analysis, Momentum & Behavioral Biases",
            summary=(
                "Price patterns are bets on investor behavior. See how anchoring, stories, overconfidence and herding "
                "lead investors astray, what the evidence says about short-term reversals and medium-term momentum, "
                "how trading volume changes the picture, and why trading costs eat into momentum profits."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Investor Psychology & Crowd Behavior",
                    objective=(
                        "Identify the investor irrationalities that investment philosophies try to exploit, from "
                        "anchoring and the power of a story to overconfidence, herd behavior and an unwillingness to "
                        "admit mistakes."
                    ),
                    query="investor irrationality anchors power story overconfidence herd behavior",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of diners crowding into a restaurant only because it is already full: click the herd "
                        "behavior node and follow its arrow to the bubble it feeds, then click the pitfall node, the "
                        "unwillingness to admit mistakes, and trace how holding on to losers too long hurts returns."
                    ),
                    takeaway=(
                        "Almost every investment philosophy exploits an irrationality, such as anchoring, falling for "
                        "a story, overconfidence or following the herd, and investors fail at those philosophies "
                        "because of other quirks, such as refusing to admit mistakes and holding losers too long."
                    ),
                ),
                _step(
                    "Short-Term Reversals vs. Intermediate Momentum",
                    objective=(
                        "Contrast the evidence on serial correlation in stock returns across horizons: little or "
                        "negative over days, positive momentum over several months to a year, and reversal over five "
                        "years."
                    ),
                    query="serial correlation short term reversal momentum winners losers months years",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Read the bars as a momentum strategy's yearly excess returns, strong in the first year and "
                        "negative in later years as prices reverse, then drag the Discount rate slider and note how "
                        "much of the Value today readout comes from the first year alone."
                    ),
                    takeaway=(
                        "Returns show little or negative serial correlation over days, momentum over months to a year, "
                        "with past-year winners beating losers by 16.5% a year between 1945 and 2010, and reversal "
                        "over five-year horizons."
                    ),
                ),
                _step(
                    "Price Patterns & Volume Evidence",
                    objective=(
                        "Read the evidence on price momentum and the factors that shape it, from trading volume and "
                        "firm size to upside versus downside moves and growth, and explain how momentum and reversal "
                        "combine into bubbles."
                    ),
                    query="momentum accompanied higher trading volume stronger sustained price patterns",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide on price momentum and find the volume effect, that momentum accompanied by "
                        "higher trading volume is stronger and more sustained, then read the size and growth effects "
                        "and the closing point that momentum creates the bubble and reversal brings the crash."
                    ),
                    takeaway=(
                        "Momentum is stronger and lasts longer when it comes with heavy trading volume and at "
                        "higher-growth companies, and medium-term momentum and long-term reversal, read together, are "
                        "the basis for price bubbles and the crashes that end them."
                    ),
                ),
                _step(
                    "Trading Cost Drag on Momentum",
                    objective=(
                        "Explain why momentum strategies pay more in trading costs than contrarian ones, because they "
                        "must trade quickly and often, and why paper profits can vanish once those costs are counted."
                    ),
                    query="momentum cost of waiting need for speed price impact trading costs strategies",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on whether a momentum trader or a contrarian investor pays more for "
                        "waiting to trade, commit to an answer before opening the hint, and then check your reasoning "
                        "against why momentum strategies need speed."
                    ),
                    takeaway=(
                        "Momentum strategies must trade quickly and often, so they bear a higher cost of waiting and "
                        "more price impact than contrarian strategies, and returns that look large before trading "
                        "costs can shrink or disappear after them."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("7", "8", "9", "10", "11", "12", "13"),
                topics=(
                    "behavioral biases",
                    "serial correlation and momentum",
                    "price and volume patterns",
                    "trading costs of momentum",
                ),
            ),
        ),
        _lesson(
            "inv-03-value-investing-contrarian-activist",
            "Value Investing: Screeners, Contrarians & Activists",
            summary=(
                "Value investors hunt for bargains in different ways. Screen for low PE, low price to book and high "
                "dividends, guard against value traps with a margin of safety, weigh the evidence on buying the "
                "biggest losers, and see how activist investors try to create value by changing how companies are run."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Passive Low-Multiple Screening",
                    objective=(
                        "Compare the passive value screens that trace back to Ben Graham, low PE, low price to book "
                        "and high dividend yield, and explain why a stock can pass every screen and still deserve to "
                        "be cheap."
                    ),
                    query="screening trifecta low PE low price book high dividend yield stocks",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the low PE, low price to book and high dividend yield columns on what each screen "
                        "finds and the catch each hides, such as risky earnings behind a low PE or a dividend that a "
                        "company with negative free cash flow to equity cannot sustain."
                    ),
                    takeaway=(
                        "Low PE, low price to book and high dividend yield screens find cheap stocks, but a low PE can "
                        "reflect risky earnings and a high dividend can be unsustainable or heavily taxed, so a stock "
                        "can pass every screen and still deserve to be cheap."
                    ),
                ),
                _step(
                    "Margin of Safety & Value Traps",
                    objective=(
                        "Explain the margin of safety, the buffer between price and value that value investors demand, "
                        "and how screens for low risk, growth and quality of growth help avoid value traps."
                    ),
                    query="margin of safety buffer value trap looks cheap remains cheap becomes cheaper",
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of buying a used car only at a price well below its worth: click the margin of safety "
                        "node and follow its arrow from price to value, then click the value trap pitfall node and "
                        "trace the low risk, growth and quality screens that keep a cheap stock from staying cheap."
                    ),
                    takeaway=(
                        "A margin of safety is a buffer against being wrong, buying only when price is well below "
                        "value, and a value trap is a stock that looks cheap but stays cheap or gets cheaper, which "
                        "screens for low risk, some growth and high-quality growth help you avoid."
                    ),
                ),
                _step(
                    "Contrarian Bets on Distressed Winners",
                    objective=(
                        "Assess the contrarian bet that markets overreact to bad news, using the evidence that "
                        "portfolios of the biggest losers went on to beat portfolios of the biggest winners by close "
                        "to 40% over five years."
                    ),
                    query="contrarian investing losers overreaction stocks down most past years",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to a positive edge for the loser portfolio, widen Spread (σ) to reflect how volatile "
                        "these beaten-down, low-priced stocks are, then raise Skewness / Fat Tails and watch the mean "
                        "marker pull away from the median as a few big rebounds drive the average."
                    ),
                    takeaway=(
                        "Loser stocks have beaten winner stocks by close to 40% over five years, but loser portfolios "
                        "are full of low-priced stocks with high trading costs, much of the payoff comes in January, "
                        "and you need a long time horizon to collect it."
                    ),
                ),
                _step(
                    "Activist Value Creation",
                    objective=(
                        "Describe how activist investors try to create value in the companies they target, by changing "
                        "boards and managers, selling non-core assets, cutting costs and borrowing more, and why many "
                        "campaigns change little."
                    ),
                    query="activist investors sell noncore assets focus reinvestment cut costs profitability debt",
                    widget="LectureVideoCard",
                    experiment=(
                        "Play the clip where Damodaran shows what happens after an activist targets a company and note "
                        "the three operating changes he lists, then the financing change he calls the weak link in "
                        "activist investing."
                    ),
                    takeaway=(
                        "Activists target companies run below their potential, make boards smaller and more expert, "
                        "sell non-core assets, focus reinvestment, cut costs and add debt, yet in many campaigns the "
                        "activist gives up or gives in and little changes."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("14", "15", "16", "17", "18", "19", "20", "21"),
                topics=(
                    "passive value screens",
                    "margin of safety and value traps",
                    "contrarian investing",
                    "activist investing",
                ),
            ),
        ),
        _lesson(
            "inv-04-growth-investing-ipos-garp",
            "Growth Investing, Small Caps, IPOs & GARP",
            summary=(
                "Growth investors bet that markets misprice growth. Weigh the payoff to small-cap stocks, the "
                "first-day jump and long-run returns of initial public offerings, the discipline of buying growth at a "
                "reasonable price, and the trap of paying too much for growth."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Small-Cap & Young-Growth Payoffs",
                    objective=(
                        "Weigh the small-cap premium, the higher average returns the smallest companies have earned, "
                        "against the long stretches when small stocks lagged and the payoff's concentration in "
                        "January."
                    ),
                    query="small cap effect smaller companies higher returns market capitalization",
                    widget="CashFlowTimelineChart",  # V2-M6: CompoundGrowthVisualizer
                    experiment=(
                        "Set Starting Amount to 10,000, Years to 20 and Annual Rate (%) to 10, then raise Annual Rate "
                        "(%) to 13 to add a hypothetical three-point small-cap premium and compare the Ending Value, "
                        "Total Growth Multiple and Doubling Time (~72 / r) of the two."
                    ),
                    takeaway=(
                        "The smallest companies have earned higher returns than the largest over the long run, and "
                        "small differences compound into large ones, but the premium is volatile, with long stretches "
                        "when small stocks lag, and almost all of it has come in January."
                    ),
                ),
                _step(
                    "IPO Pop vs. Long-Run Returns",
                    objective=(
                        "Compare the returns on initial public offerings on the offering day, an average first-day "
                        "jump of about 15% to 20%, with their returns over the following five years."
                    ),
                    query="initial public offerings underpricing first day returns long term underperformance",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the offering-day and five-year columns for IPO stocks and for companies that did not "
                        "issue shares, and see why an investor who gets IPO shares at the offering price wins on the "
                        "first day while one who buys after the offering and holds tends to lag."
                    ),
                    takeaway=(
                        "IPOs are underpriced by about 15% to 20% on average, so investors who get shares at the "
                        "offering price earn a first-day jump, but about 15% of IPOs are overpriced, and IPO stocks "
                        "have lagged non-issuing companies in each of the five years after the offering."
                    ),
                ),
                _step(
                    "GARP & PEG Ratio Discipline",
                    objective=(
                        "Calculate a PEG ratio, the PE ratio divided by expected growth, and explain why low-PEG and "
                        "PE-below-growth screens tend to pick up risky stocks or simply reflect high interest rates."
                    ),
                    query="growth reasonable price PEG ratio PE divided expected growth rate screens",
                    widget="FormulaBreakdownCard",
                    experiment=(
                        "Click the PE and expected growth chips in PEG = PE / g and rework the example for a stock "
                        "with a PE of 20 and expected growth of 25%, a PEG of 0.8, then compare it with a riskier "
                        "stock that has the same PEG and decide which one deserves it."
                    ),
                    takeaway=(
                        "The PEG ratio divides PE by expected growth, but buying low-PEG stocks, or stocks whose PE is "
                        "below their growth rate, tends to pick up very risky stocks and stocks that look cheap only "
                        "because interest rates are high, so control for risk."
                    ),
                ),
                _step(
                    "Growth Trap Sensitivity",
                    objective=(
                        "Show that growth can be good, bad or neutral for value, depending on whether new investments "
                        "earn more than the cost of capital, and spot the trap of paying too much for growth."
                    ),
                    query="paying too much for growth excess returns new investments scaling problem growth investors",
                    widget="SensitivityMatrix",
                    experiment=(
                        "Find the row where the return on capital equals the cost of capital and move along it toward "
                        "higher growth, then switch to a row where the return falls below the cost of capital and note "
                        "which way value moves as growth rises."
                    ),
                    takeaway=(
                        "Growth creates value only when new investments earn more than their cost of capital, so "
                        "investors who pay for growth without asking what it costs, or who ignore how much harder "
                        "growth gets as a company scales up, fall into a growth trap."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("22", "23", "24", "25", "26", "27", "28"),
                topics=(
                    "the small-cap premium",
                    "IPO pricing and returns",
                    "PEG ratio screens",
                    "paying too much for growth",
                ),
            ),
        ),
        _lesson(
            "inv-05-information-trading-arbitrage",
            "Information Trading, Earnings Surprises & Arbitrage",
            summary=(
                "Some investors try to profit from news before or after the market prices it in, and others from price "
                "gaps between similar assets. See how prices drift after earnings surprises, what insider trading and "
                "price run-ups before announcements reveal, and how arbitrage ranges from riskless to risky."
            ),
            minutes=25,
            level="Advanced",
            steps=(
                _step(
                    "Post-Earnings Announcement Drift",
                    objective=(
                        "Explain the post-earnings announcement drift, in which prices keep drifting up after the most "
                        "positive earnings surprises and down after the most negative ones, as a sign that markets "
                        "learn slowly."
                    ),
                    query="earnings surprise announcement price drift days after positive negative surprise",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Read the bars as the extra return around a very positive earnings report, a drift up in the "
                        "days before, a jump on the announcement and a further drift after, then drag the Discount "
                        "rate slider and note how much of the Value today readout comes after the news is public."
                    ),
                    takeaway=(
                        "After the most positive earnings surprises prices keep drifting up, and after the most "
                        "negative they keep drifting down, only by about 3%, but a drift after the news is public "
                        "suggests a slow-learning market that an information trader can exploit."
                    ),
                ),
                _step(
                    "Insider Trading & Acquisition Rumors",
                    objective=(
                        "Read the evidence on trading by insiders, legal and illegal, including the price run-ups and "
                        "trading volume surges that come before big news announcements such as acquisitions."
                    ),
                    query="insider buying selling signal excess returns illegal insiders news announcements run up",
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide on insider trading and find why the price effect of legal insider trading has "
                        "almost disappeared since 2002, then read the point that nearly all major news announcements "
                        "are preceded by a price run-up or drop and a surge in trading volume."
                    ),
                    takeaway=(
                        "Legal insider trading has become a weaker signal since Regulation FD and Sarbanes-Oxley, "
                        "though large trades by top executives still carry information, while the price run-ups before "
                        "major announcements such as acquisitions point to illegal insiders, who almost always make "
                        "money."
                    ),
                ),
                _step(
                    "Pure, Near & Speculative Arbitrage",
                    objective=(
                        "Classify arbitrage as pure, near or speculative by whether the assets are identical and their "
                        "prices must converge, from riskless trades to discounted closed-end funds, paired stocks and "
                        "merger arbitrage."
                    ),
                    query="pure arbitrage near arbitrage speculative arbitrage identical assets riskless profit",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the pure, near and speculative arbitrage columns on whether the assets are identical, "
                        "whether prices must converge and what the trade risks, then place a discounted closed-end "
                        "fund, a merger arbitrage bet and a GM-Ford paired trade in the right column."
                    ),
                    takeaway=(
                        "Pure arbitrage, with identical assets and guaranteed convergence, is rare; near arbitrage, "
                        "like a discounted closed-end fund, lacks forced convergence; and speculative arbitrage, like "
                        "pairing stocks by their price history and buying the cheap one, is risky, especially with "
                        "borrowed money."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("29", "30", "31", "32", "33", "34"),
                topics=(
                    "earnings surprises and drift",
                    "insider trading",
                    "pure and near arbitrage",
                    "paired and merger arbitrage",
                ),
            ),
        ),
        _lesson(
            "inv-06-market-timing-indexing-alternatives",
            "Market Timing, Passive Indexing & Picking Your Style",
            summary=(
                "The last lesson asks whether to trade at all. See why market timing rarely beats staying invested, "
                "why low-cost index funds beat most active investors after costs, and how to choose a philosophy that "
                "fits your time horizon, temperament and beliefs about how markets fail."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Why Market Timing Rarely Beats Buy-and-Hold",
                    objective=(
                        "Explain why market timing rarely beats buying and holding, since missing a handful of the "
                        "market's best days can halve your return while frequent trading adds transactions costs and "
                        "taxes."
                    ),
                    query="market timing payoff cost getting wrong missing best days buy and hold",
                    widget="CashFlowTimelineChart",  # V2-M6: CompoundGrowthVisualizer
                    experiment=(
                        "Set Starting Amount to 10,000, Annual Rate (%) to 10 and Years to 30 for an investor who "
                        "stays in the market, then cut Annual Rate (%) to 5, as if missing the best days had halved "
                        "the return, and compare the Ending Value, Total Growth Multiple and Doubling Time (~72 / r)."
                    ),
                    takeaway=(
                        "For most investors time in the market beats timing the market, because dodging the worst days "
                        "risks missing the best ones, and missing just the ten best days can halve your return, before "
                        "the extra trading costs and taxes that timing brings."
                    ),
                ),
                _step(
                    "Low-Cost Indexing Power",
                    objective=(
                        "Use the evidence on individual investors, investment clubs and professional money managers to "
                        "explain why a low-cost index fund beats most active investors after costs."
                    ),
                    query=(
                        "individual investors investment clubs net return index fund money managers continuity "
                        "performance"
                    ),
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Set Mean to -1.4, the yearly gap between the average individual investor's 16.4% and an index "
                        "fund's 17.8% from 1991 to 1996, widen Spread (σ) and see that some investors land above zero, "
                        "then lower Mean to -3.7 for investment clubs and watch the curve slide further below the "
                        "index."
                    ),
                    takeaway=(
                        "Between 1991 and 1996 an S&P 500 index fund earned 17.8% a year after costs, against 16.4% "
                        "for the average individual investor and 14.1% for investment clubs, and since most "
                        "professionals also trail the index, low-cost indexing is the sensible default."
                    ),
                ),
                _step(
                    "Matching Philosophy to Your Personality",
                    objective=(
                        "Match an investment philosophy to your time horizon and personal traits: patience, risk "
                        "aversion, whether you follow or fight the crowd, and the time you can give to investing."
                    ),
                    query=(
                        "choosing investment philosophy time horizon momentum contrarian opportunistic short term long "
                        "term"
                    ),
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Find the row for your own time horizon, short, medium or long term, and read across the "
                        "momentum, contrarian and opportunistic columns to list the philosophies that fit it, then "
                        "strike out any that clash with your patience or risk aversion."
                    ),
                    takeaway=(
                        "A philosophy that does not match your needs or your views about markets will ultimately fail, "
                        "so pick one that fits your time horizon, patience, risk aversion and comfort with going along "
                        "with or against the crowd."
                    ),
                ),
                _step(
                    "Building Your Personal Playbook",
                    objective=(
                        "Assemble a personal investment playbook by combining what you know about yourself with your "
                        "beliefs about where markets fail, and decide when the evidence should make you change course."
                    ),
                    query=(
                        "choose investment philosophy personal characteristics patience risk aversion beliefs markets"
                    ),
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on which philosophy suits an impatient, risk-averse investor with "
                        "little time to spend on investing, commit to an answer before opening the hint, and check it "
                        "against the personal traits and market beliefs this lesson used."
                    ),
                    takeaway=(
                        "A personal playbook starts with understanding yourself and your beliefs about how markets "
                        "fail, then adopts a philosophy consistent with both, but staying consistent becomes foolhardy "
                        "once the evidence piles up against that philosophy."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=("35", "36", "37", "38N", "39N", "40N", "41N", "42N"),
                topics=(
                    "the cost of market timing",
                    "the case for indexing",
                    "matching philosophy to investor",
                    "building a personal playbook",
                ),
            ),
        ),
    ),
)


# CLC-501 corporate-life-cycle (Course 7): Slides and 20 transcripts; no post-class tests (exams from the lessons).
_CORPORATE_LIFE_CYCLE = _course(
    "corporate-life-cycle",
    "CLC-501",
    order=7,
    prerequisite="investment-philosophies",
    track="valuation-investing",
    title="The Corporate Life Cycle",
    short_title="Life Cycle",
    level="Advanced",
    hours="2 hrs",
    tagline=(
        "Follow a business from start-up to decline and see how its investing, financing, cash return, valuation and "
        "the investors it attracts all change as it ages."
    ),
    outcome=(
        "Place any company in its life-cycle stage and judge whether its investing, financing, cash return, valuation "
        "and story fit that stage, drawing on all six earlier classes."
    ),
    lessons=(
        _lesson(
            "clc-01-six-stage-life-cycle-framework",
            "The Six-Stage Corporate Life Cycle Framework",
            summary=(
                "Every business is born, grows up, matures and eventually declines. Learn the six stages of the "
                "corporate life cycle, how revenue growth, margins, reinvestment and cash flows change from one stage "
                "to the next, and how to tell which stage a company is in."
            ),
            minutes=25,
            level="Introductory",
            steps=(
                _step(
                    "Birth to Decline Across Every Firm",
                    objective=(
                        "Name the six stages of the corporate life cycle, from start-up to decline, and describe how "
                        "revenues, operating margins, reinvestment and free cash flow behave in each one."
                    ),
                    query="corporate life cycle six phases startup young growth mature stable decline examples",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Click each stage from Startup to Decline and place Damodaran's 2022 examples on the map "
                        "(Airbnb in Young growth, Tesla and Nvidia in High growth, Google and Facebook in Mature "
                        "growth, Coca-Cola and Walmart in Mature stable, GE and Exxon Mobil in Decline), noting where "
                        "free cash flow turns solidly positive."
                    ),
                    takeaway=(
                        "A business moves through six stages, from start-up through young, high and mature growth to "
                        "mature stable and decline, as revenue growth fades from very high to negative, margins peak "
                        "in maturity and free cash flow turns positive once reinvestment slows."
                    ),
                ),
                _step(
                    "How Cash Flows Shift by Stage",
                    objective=(
                        "Trace how free cash flow moves from cash burn in a start-up, through positive earnings with "
                        "heavy reinvestment, to peak cash flow in maturity and cash boosted by divestitures in "
                        "decline."
                    ),
                    query="free cash flow life cycle startup negative reinvestment peak mature divest decline",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Read the timeline as one company growing up, negative bars while it reinvests for growth and "
                        "positive bars once reinvestment drops off, then drag the Discount rate slider and see how "
                        "much of the Value today readout depends on the later, mature years."
                    ),
                    takeaway=(
                        "Net income turns positive before free cash flow to equity, because growing firms keep "
                        "reinvesting; free cash flow peaks in maturity as reinvestment drops off, and in decline "
                        "divestitures can lift it above net income, as at Kraft Heinz."
                    ),
                ),
                _step(
                    "Matching Metrics to Life-Cycle Stage",
                    objective=(
                        "Place a company in its stage from its revenue growth and operating margins, and match each "
                        "stage to the pricing metric investors use, from users early on to book value in decline."
                    ),
                    query="revenue growth operating margins best measure life cycle pricing metrics multiples stage",
                    widget="FinancialComparisonTable",
                    experiment=(
                        "Compare the Startup, Young growth, Mature stable and Decline columns row by row, from revenue "
                        "growth and operating margin down to the pricing metric investors use, and explain why a "
                        "start-up is priced on users while a declining firm is priced on book value."
                    ),
                    takeaway=(
                        "Revenue growth and margins best reveal a company's stage, and the stage sets the pricing "
                        "metric: users or market size for start-ups, revenues for young growth, earnings for mature "
                        "growth, enterprise value for mature stable firms and book value in decline."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "six life-cycle stages",
                    "cash flows by stage",
                    "placing a company in its stage",
                    "pricing metrics by stage",
                ),
            ),
        ),
        _lesson(
            "clc-02-startups-young-growth-firms",
            "Start-Ups & Young Growth Companies",
            summary=(
                "Start-ups and young companies have little history, lose money and burn cash, so their value rests on "
                "a story about what they could become. See how that story becomes valuation inputs, why so many young "
                "businesses fail and how venture capitalists price them, and what fast revenue growth costs in "
                "reinvestment."
            ),
            minutes=30,
            level="Core",
            steps=(
                _step(
                    "Story Over Spreadsheets",
                    objective=(
                        "Explain why a young company's valuation has to start with a story, and connect each part of "
                        "that story, from market size and competitive advantages to risk, to the input it changes."
                    ),
                    query=(
                        "story valuation inputs big market revenues competitive advantages margins reinvestment risk "
                        "failure"
                    ),
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of valuation as a bridge with the story on one bank and the numbers on the other: click "
                        "the input node, a big market and strong competitive advantages, follow its arrows through "
                        "revenue growth, margins and reinvestment to the output node, value, then click the pitfall "
                        "node, a story with no numbers."
                    ),
                    takeaway=(
                        "Every part of a young company's story belongs in one input, market size in revenues, "
                        "competitive advantages in margins, capital-light scaling in reinvestment and risk in the cost "
                        "of capital and failure risk, because a story without numbers is a fairy tale."
                    ),
                ),
                _step(
                    "Survival Risk & Venture Financing",
                    objective=(
                        "Describe how often young businesses fail, why venture capital payoffs are so skewed, and how "
                        "venture capitalists fold failure risk into high target rates instead of measuring it "
                        "directly."
                    ),
                    query="start-ups failure rate survive years venture capital target rates skewed payoff",
                    widget="FinancialComparisonTable",  # V2-M6: DistributionChart
                    experiment=(
                        "Raise Skewness / Fat Tails until the mean marker sits well to the right of the median, the "
                        "way a venture portfolio's few big winners lift its average, then widen Spread (σ) and watch "
                        "the tail-risk zone, the start-ups that fail, grow."
                    ),
                    takeaway=(
                        "Young businesses fail often (almost 75% of US businesses started in 2006 were gone by 2021), "
                        "so venture payoffs hinge on a few big winners, and venture capitalists price that risk with "
                        "made-up start-up target rates of 50% to 70%."
                    ),
                ),
                _step(
                    "High Growth With Negative Cash Flow",
                    objective=(
                        "Explain how a young firm can compound revenues at high rates while losing money and burning "
                        "cash, and why its growth rate has to fall as it gets larger."
                    ),
                    query="high growth firms revenue growth larger negative margins reinvestment sales to capital",
                    widget="CashFlowTimelineChart",  # V2-M6: CompoundGrowthVisualizer
                    experiment=(
                        "Set Starting Amount to 100 (revenues in $ millions), Annual Rate (%) to 40 and Years to 10, "
                        "and read an Ending Value near 2,890 ($2.9 billion) and a Total Growth Multiple near 29x, then "
                        "lower Annual Rate (%) to 20 and ask which path the firm's market could support."
                    ),
                    takeaway=(
                        "Revenues compound fast from a small base but growth must slow as a firm gets larger, and each "
                        "added dollar of revenue needs reinvestment (the revenue change divided by sales to capital), "
                        "so young firms burn cash until margins turn positive."
                    ),
                ),
                _step(
                    "Reading Early-Stage Slides",
                    objective=(
                        "Read a slide on young growth businesses and pick out the clues to how such a firm will do as "
                        "it grows, from its expenses and unit economics to stock-based pay and dilution."
                    ),
                    query=(
                        "young growth business model unit economics stock based compensation capital infusions dilution"
                    ),
                    widget="SlideDeckViewer",
                    experiment=(
                        "Open the slide on young growth businesses, find its three clues to how the firm will do as it "
                        "grows (growth versus operating expenses, unit economics and stock-based compensation), and "
                        "explain why the capital infusions it needs dilute the founders."
                    ),
                    takeaway=(
                        "With a young growth firm, look past headline revenue growth to whether expenses are driven by "
                        "growth or by current sales, whether each extra unit sold is profitable, and how much "
                        "stock-based pay and new capital dilute the owners."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "story to valuation inputs",
                    "failure risk and venture capital",
                    "growth with negative cash flows",
                    "reading young growth firms",
                ),
            ),
        ),
        _lesson(
            "clc-03-scaling-transitions-growth-financing",
            "Scaling Up, Transitions & Growth Financing",
            summary=(
                "Young businesses that survive must prove their business model can make money and then decide whether, "
                "and how fast, to scale up. Learn the bar mitzvah moment and the scaling-up test, why debt capacity "
                "grows only as earnings grow, and why growth creates value only when the return on capital beats the "
                "cost of capital."
            ),
            minutes=25,
            level="Core",
            steps=(
                _step(
                    "Surviving the Bar Mitzvah Moment",
                    objective=(
                        "Describe the transitions a young business must survive, the bar mitzvah moment when its "
                        "business model proves it can make money and the scaling-up test that trades control for "
                        "capital."
                    ),
                    query="bar mitzvah moment business model scaling up test transitions young growth",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Click Young growth and then High growth and note what must happen at the bar mitzvah moment "
                        "between them, then click Mature growth and note what the scaling-up test asks founders to "
                        "give up in exchange for the capital to grow."
                    ),
                    takeaway=(
                        "At the bar mitzvah moment a young company's business model proves it can make money, and the "
                        "scaling-up test that follows forces founders to trade ownership and control for capital, so "
                        "some successful businesses never scale up."
                    ),
                ),
                _step(
                    "Shifting From Equity to Debt Capacity",
                    objective=(
                        "Explain why young firms should fund growth with equity, and how debt capacity and the optimal "
                        "debt ratio rise as earnings grow large relative to a firm's value."
                    ),
                    query="optimal mix debt equity cost of capital beta debt ratio life cycle",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Drag the Debt ratio slider up from 0% until the WACC curve bottoms out, then keep going and "
                        "watch the Credit rating slip and WACC climb; a firm earning as little as Airbnb, whose "
                        "operating income was 0.64% of its enterprise value, would find its minimum at 0% debt."
                    ),
                    takeaway=(
                        "Debt capacity comes from earnings, so the optimal debt ratio rises as firms age: 0% for "
                        "Airbnb, whose operating income is 0.64% of its enterprise value, 20% for Adobe and 50% for "
                        "Kraft Heinz, whose operating income is almost 8% of its enterprise value."
                    ),
                ),
                _step(
                    "Reinvestment Discipline & ROIC",
                    objective=(
                        "Calculate how much growth a firm buys with its reinvestment, and explain why growth creates "
                        "value only when the return on capital stays above the cost of capital."
                    ),
                    query="growth trade off reinvestment return on capital greater than cost of capital value",
                    widget="ValuationCalculator",
                    preset="fcff_reinvestment",
                    experiment=(
                        "Keep Operating income (EBIT) at 200 and Return on capital at 12%, raise Reinvestment rate "
                        "from 40% to 60% and watch Expected growth rise from 4.8% to 7.2% while Free cash flow to the "
                        "firm (FCFF) falls from 90 to 60, then cut Return on capital to 6% and see growth halve."
                    ),
                    takeaway=(
                        "Growth is a trade-off, bought with reinvestment that cuts free cash flow today, and it "
                        "creates value only when the return on capital beats the cost of capital, a bar that 57% of "
                        "the world's companies missed in 2021."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "bar mitzvah moment and scaling up",
                    "debt capacity across stages",
                    "reinvestment and return on capital",
                ),
            ),
        ),
        _lesson(
            "clc-04-mature-cash-cows-dividends",
            "Mature Cash Cows, Dividends & Valuation Stability",
            summary=(
                "Mature companies have stable margins, steady earnings and more cash than they can reinvest well, so "
                "their value depends heavily on how they borrow and what they do with that cash. Learn why debt "
                "capacity peaks here, how much cash a firm can afford to return, how to value it, and why change often "
                "comes from outside."
            ),
            minutes=30,
            level="Advanced",
            steps=(
                _step(
                    "Peak Operating Margins & Stable Debt",
                    objective=(
                        "Explain why mature firms, with stable margins and steady earnings, reach their greatest debt "
                        "capacity, and why inertia leaves many of them borrowing less than they could."
                    ),
                    query="mature companies stable margins debt capacity maximized inertia optimal debt",
                    widget="CapitalStructureCurveChart",
                    experiment=(
                        "Drag the Debt ratio slider from 0% to the point where WACC is lowest and watch Firm value "
                        "rise, the value a mature firm forgoes when habit keeps it from borrowing, then push past the "
                        "minimum and see the Credit rating slip as the advantage reverses."
                    ),
                    takeaway=(
                        "Mature firms pair low growth with stable margins and large earnings, so debt capacity peaks "
                        "at this stage, yet inertia keeps many from using it, leaving their cost of capital higher and "
                        "their value lower than they could be."
                    ),
                ),
                _step(
                    "Returning Cash Without Destroying Value",
                    objective=(
                        "Measure a firm's potential dividends as free cash flow to equity, and judge whether its "
                        "dividends and buybacks return about that much, more than it can afford, or less."
                    ),
                    query="dividend decision free cash flow equity potential dividends cash returned buybacks Adobe",
                    widget="FinancialStatementBridge",
                    experiment=(
                        "Click from Adobe's 2021 net income of about $4.8 billion through the depreciation, capital "
                        "expenditure and working capital bars to free cash flow to equity of about $3.3 billion, the "
                        "most it could return, and find the bar that takes the most cash away."
                    ),
                    takeaway=(
                        "Free cash flow to equity is a firm's potential dividend, so a mature firm should return about "
                        "that much, sustainable amounts as dividends and the rest as buybacks, since paying out more, "
                        "as 63% of companies worldwide did in 2021, drains cash."
                    ),
                ),
                _step(
                    "Mature Firm DCF & Multiples",
                    objective=(
                        "Value a mature firm with a terminal value that assumes stable growth, average risk and "
                        "matching reinvestment, and explain how to price it against peers with multiples."
                    ),
                    query=(
                        "mature companies stable growth terminal value pricing multiples higher margins returns growth"
                    ),
                    widget="ValuationCalculator",
                    preset="dcf_tv",
                    experiment=(
                        "With Final-year free cash flow at 100 and Cost of capital (WACC) at 8%, move Stable growth "
                        "rate from 2.5% to 1.5% and watch the Terminal value fall from about 1,864 to about 1,562, "
                        "then set Years to terminal year to 1, since a mature firm is already close to stable growth."
                    ),
                    takeaway=(
                        "A mature firm is valued mostly through a terminal value that needs stable growth, "
                        "close-to-average risk and reinvestment consistent with that growth, and when it is priced, "
                        "peers with higher margins, returns on capital and growth should trade at higher multiples."
                    ),
                ),
                _step(
                    "Fighting Corporate Complacency",
                    objective=(
                        "Explain how inertia and a captive board let a mature company keep doing what no longer works, "
                        "and why the push for change usually comes from outside investors such as activists."
                    ),
                    query="mature company inertia bad habits outsider activist investors change management",
                    widget="LectureVideoCard",
                    experiment=(
                        "Play the clip where Damodaran explains why boards rarely force change at public companies, "
                        "and note the catalyst he names at each stage, from venture capitalists at start-ups to "
                        "activist investors and hedge funds at mature firms."
                    ),
                    takeaway=(
                        "Mature companies drift on inertia, repeating what once worked, and because boards tend to "
                        "rubber-stamp the CEO and most institutional holders simply sell, change usually comes from "
                        "activist investors and hedge funds, often after disappointing operating and stock "
                        "performance."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "debt capacity at mature firms",
                    "free cash flow to equity",
                    "stable growth valuation",
                    "inertia and activist investors",
                ),
            ),
        ),
        _lesson(
            "clc-05-decline-aging-gracefully-capstone",
            "Decline, Aging Gracefully & Complete Finance Capstone",
            summary=(
                "Decline is a stage to manage, not a failure to deny: learn to spot its signs, see how shrinking "
                "through divestitures can still create value, and allow for the real chance of failure. Then pull all "
                "seven classes together and check whether a company is acting its age."
            ),
            minutes=35,
            level="Advanced",
            steps=(
                _step(
                    "Recognizing Structural Decline",
                    objective=(
                        "Identify the signs of structural decline, from revenues that cannot grow even in good times "
                        "to shrinking margins, divestitures, big payouts and heavy debt, and tell them apart from one "
                        "bad year."
                    ),
                    query="declining company signs shrinking revenues margins divestitures large dividends debt load",
                    widget="CorporateLifeCycleMap",
                    experiment=(
                        "Select Mature stable and then Decline and compare revenue growth, margins, reinvestment and "
                        "cash returned as you cross over, then decide whether one bad year, rather than a lasting "
                        "pattern, should move a company into Decline."
                    ),
                    takeaway=(
                        "Structural decline is a lasting pattern, not one bad year: revenues that stagnate or fall "
                        "even in good times, shrinking margins, divestitures, big dividends and buybacks, and debt "
                        "that grows harder to carry as assets earn less than the cost of capital."
                    ),
                ),
                _step(
                    "Shrinking Gracefully & Divesting",
                    objective=(
                        "Value a shrinking business whose cash flows are lifted by divestitures and store closings, "
                        "and explain why its value rests on near-term cash flows adjusted for the chance of failure."
                    ),
                    query="declining firm valuation Bed Bath Beyond revenue drops divestitures distress failure",
                    widget="CashFlowTimelineChart",
                    experiment=(
                        "Read the timeline as Bed Bath & Beyond's story, where closing stores and selling assets bring "
                        "cash in early while revenues shrink, then drag the Discount rate slider and watch how much of "
                        "the Value today readout comes from those first few years."
                    ),
                    takeaway=(
                        "A declining firm can still create value by shrinking, closing its costliest stores and "
                        "selling assets to turn free cash flow positive, but its value must allow for the chance of "
                        "failure, about 24% for Bed Bath & Beyond in 2022."
                    ),
                ),
                _step(
                    "Integrating All 7 Classes Into One Decision",
                    objective=(
                        "Combine the seven classes, from reading statements and measuring risk to corporate finance, "
                        "valuation and investment philosophy, into one decision framed by where a company stands in "
                        "its life cycle."
                    ),
                    query=(
                        "unifying theory life cycle accounting ratios corporate finance valuation investment "
                        "philosophies"
                    ),
                    widget="FormulaBreakdownCard",  # V2-M6: ConceptBreakdownMap
                    experiment=(
                        "Think of the life cycle like a doctor's check-up, where the same tests mean different things "
                        "at 5, 45 and 85: click the stage input node, follow its arrows to the corporate finance, "
                        "valuation and investing driver nodes and on to the output, value, then click the pitfall "
                        "node, not acting your age."
                    ),
                    takeaway=(
                        "The life cycle ties the seven classes together: the statements reveal a company's stage, and "
                        "that stage decides which corporate finance decision matters most, how cash flows, growth and "
                        "risk turn into value, which pricing ratio works and which investment philosophy fits."
                    ),
                ),
                _step(
                    "Capstone Synthesis Check",
                    objective=(
                        "Judge whether a company is acting its age by checking that its investing, financing and cash "
                        "return choices and its story all fit its stage of the life cycle."
                    ),
                    query="acting your age young company debt mature acquisitions declining acceptance return cash",
                    widget="ConceptQuizCard",
                    experiment=(
                        "Answer the checkpoint on which of four firms is acting its age, a money-losing start-up "
                        "borrowing heavily, a cash-rich mature firm buying growth, a declining retailer shrinking and "
                        "returning cash, or a young firm paying a big dividend, and commit to an answer before opening "
                        "the hint."
                    ),
                    takeaway=(
                        "Acting your age ties the course together: young firms invest and fund with equity, mature "
                        "firms borrow more and return cash, and declining firms shrink and pay out, while denial, "
                        "desperation and chasing lost youth destroy value at any stage."
                    ),
                ),
            ),
            exam=_exam(
                5,
                sessions=(),
                topics=(
                    "signs of structural decline",
                    "valuing a shrinking business",
                    "integrating the seven classes",
                    "acting your age",
                ),
            ),
        ),
    ),
)

DRAFT_COURSES = (_CORPORATE_FINANCE, _VALUATION, _INVESTMENT_PHILOSOPHIES, _CORPORATE_LIFE_CYCLE)

# Every SlideDeckViewer step -> the slide chunk id its experiment opens (in the step's own top five).
OPENED_SLIDES: dict[str, str] = {
    "cf-01-objective-function-governance--s3": "04-Corporate-Finance-Online/slides/session36.md#0001",
    "cf-03-regression-bottom-up-betas--s1": "04-Corporate-Finance-Online/slides/session8.md#0002",
    "val-01-intrinsic-value-narrative-numbers--s3": "05-Valuation-Online/slides/session1__2.md#0000",
    "inv-02-momentum-technical-analysis--s3": "06-Investment-Philosophies/slides/session9.md#0002",
    "inv-05-information-trading-arbitrage--s2": "06-Investment-Philosophies/slides/session23.md#0001",
    "clc-02-startups-young-growth-firms--s4": "07-Corporate-Life-Cycle/slides/Ch2.md#0001",
}
