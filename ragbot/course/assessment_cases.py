"""Server-side, unfamiliar mastery questions for the guided case in each non-accounting lesson."""

from ragbot.course.guided_cases import CaseQuestion, case_question

ASSESSED_CASES: dict[str, tuple[CaseQuestion, CaseQuestion]] = {
    # Statistics
    "stat-01-data-and-sampling": (
        case_question(
            "A car maker wants to estimate repair rates across all of its cars. Its data only includes vehicles still on the road after ten years. What is missing?",
            "Cars already retired, including some that may have been unreliable.",
            ("Cars that were included in the data.", "All of the new-car prices."),
            "Restricting the sample to survivors can hide the most serious repair histories.",
        ),
        case_question(
            "A farmer samples crops from the wettest edge of a large field to estimate whole-field yield. What would improve the estimate?",
            "Sample comparable plots across wet, dry, and ordinary parts of the field.",
            ("Sample more plants from the same wet edge only.", "Record only plots with plants taller than average."),
            "A broader sample better represents the conditions throughout the field.",
        ),
    ),
    "stat-02-descriptive-statistics": (
        case_question(
            "Eight dog walks take 19, 20, 20, 21, 22, 23, 25, and 90 minutes. What is the median time?",
            "21.5 minutes",
            ("23 minutes", "30 minutes"),
            "For eight ordered observations, average the fourth and fifth entries, 21 and 22.",
        ),
        case_question(
            "A market seller records transaction amounts of $3, $4, $7, $8, and $120. If the highest amount is corrected to $12, which statistic stays the same?",
            "The median",
            ("The sum", "The mean"),
            "Both ordered lists have $7 in the middle. The sum and average both fall.",
        ),
    ),
    "stat-03-distributions-and-tails": (
        case_question(
            "A restaurant prepares for cancellation risks. Most months have similar counts, but a few months have far more cancellations than a bell-shaped model predicts. What should it change?",
            "Test resources against the observed extreme months as well as ordinary months.",
            ("Plan from the average alone.", "Trim every extreme observation without checking why it occurred."),
            "The observed extremes are relevant when they can cause large losses.",
        ),
        case_question(
            "Two insurance portfolios have the same average payout. One has much more frequent extremely large payouts. What matters for reserves?",
            "The probability and size of the large payouts.",
            ("The equal average, which makes reserve needs identical.", "Only the most common small payout."),
            "Tail losses can use more reserves even when averages match.",
        ),
    ),
    "stat-04-correlation-and-regression": (
        case_question(
            "A chain's umbrella sales and its raincoat sales often rise together. What can you conclude from that alone?",
            "The sales move together. Rain may be a shared cause.",
            (
                "Each umbrella purchase directly causes one raincoat purchase.",
                "The two items always sell in equal volumes.",
            ),
            "Co-movement is evidence of association. Other evidence is needed for causation.",
        ),
        case_question(
            "Two suppliers cost the same and have the same individual delivery reliability. The first pair tends to fail together. The second pair seldom fails together. Which pair better protects against shortages?",
            "The second pair",
            ("The first pair", "Both offer precisely the same protection"),
            "Availability is stronger when the second supplier tends to deliver while the first cannot.",
        ),
    ),
    "stat-05-probability-expected-value": (
        case_question(
            "An orchard earns $3,000 with 20% probability and $500 with 80% probability after selling its harvest. What are expected earnings?",
            "$1,000",
            ("$1,750", "$2,500"),
            "Weight each amount by its chance: $600 plus $400.",
        ),
        case_question(
            "A contractor has a 60% chance of earning $1,500 and a 40% chance of losing $250 on a bid. What is expected profit?",
            "$800",
            ("$900", "$1,250"),
            "The weighted gain is $900 and the weighted loss is $100.",
        ),
    ),
    "stat-06-simulation-and-uncertainty": (
        case_question(
            "A snow removal company simulates many winters. How should it use the results to plan reliably?",
            "See how a plausible high-demand winter compares with its equipment and budget.",
            ("Use only the simulated average.", "Treat the most extreme simulated day as a guaranteed event."),
            "A scenario range shows the conditions under which the plan might fail.",
        ),
        case_question(
            "A workshop's simulator uses steady orders although its records show repeat holiday spikes. How could the owner improve the results?",
            "Represent seasonal demand before drawing conclusions.",
            ("Run the same assumptions more times and trust them.", "Add extra decimal places to the output."),
            "More runs or precision cannot repair an important missing assumption.",
        ),
    ),
    # Foundations of Finance
    "fin-01-first-steps-business-structure": (
        case_question(
            "An owner has approved a second truck and must choose between a loan and new owners' funds. Which decision is being made now?",
            "How to finance the truck.",
            ("Whether the truck is worth buying.", "How to pay existing owners a dividend."),
            "The purchase is approved. The remaining choice is where the money comes from.",
        ),
        case_question(
            "A bakery has already funded its ovens. It chooses whether to open a separate counter that could earn extra cash. Which type of decision is that?",
            "An investment decision.",
            ("A financing decision.", "A distribution decision."),
            "Opening a counter commits resources in the hope of earning future cash.",
        ),
    ),
    "fin-02-understanding-measuring-risk": (
        case_question(
            "A firm has a promised $80,000 loan payment this quarter but may have only $40,000 of cash available. Which specific risk has risen?",
            "Default risk",
            ("Currency conversion cost", "Inflation in reported profit"),
            "Default risk increases when cash may not cover a promised payment.",
        ),
        case_question(
            "Two borrowers have comparable operations. One has a reliable cash buffer and the other often borrows to meet payments. What does the lender notice?",
            "The second borrower has less cushion against missing a payment.",
            ("Both have identical default risk because sales match.", "The cash buffer changes only the brand value."),
            "A buffer matters because repayment needs happen on fixed dates even when receipts vary.",
        ),
    ),
    "fin-03-time-value-of-money": (
        case_question(
            "At a rate of 6%, what amount today grows to $2,120 in one year?",
            "$2,000",
            ("$2,120", "$2,247.20"),
            "Discount one year: $2,120 divided by 1.06 is $2,000.",
        ),
        case_question(
            "Two sure payments of $800 arrive one and two years from now. With a positive discount rate, which has the greater value today?",
            "The payment in one year.",
            ("Both have equal present value.", "The payment in two years."),
            "The payment further away is discounted for longer.",
        ),
    ),
    "fin-04-valuing-bonds-and-yields": (
        case_question(
            "A bond promises a $70 annual coupon and $1,000 principal at the end of year eight. What is promised in year eight?",
            "$1,070",
            ("$1,000", "$70"),
            "At maturity the bond pays both the last coupon and the promised principal.",
        ),
        case_question(
            "A $4,000 bond pays $180 annually and matures at the end of year six. What is owed in year three?",
            "$180",
            ("$4,000", "$4,180"),
            "Only the coupon is paid in year three. Principal is due in year six.",
        ),
    ),
    "fin-05-equity-and-option-basics": (
        case_question(
            "A company paid a fee for the right to buy land for $300k. At expiry the land is available for $250k from another owner. What should it do?",
            "Let the purchase option expire if comparable land can be bought for $250k.",
            ("Pay $300k because the fee is already paid.", "Pay both sellers $300k to exercise the option."),
            "The fee is sunk and the option is a choice. At expiry the lower price is preferable under the stated terms.",
        ),
        case_question(
            "An investor may buy a stock for $40 through a call. At expiry the stock is at $55 and costs are zero. What is the option worth at expiry before subtracting the original fee?",
            "$15 per share",
            ("$40 per share", "$55 per share"),
            "The option permits buying a $55 share for $40, worth the $15 difference.",
        ),
    ),
    "fin-06-inflation-rates-currencies": (
        case_question(
            "A forecast is stated in today's purchasing power and in dollars. Which rate matches?",
            "A real dollar rate.",
            ("A nominal dollar rate.", "Any risk-free rate regardless of currency."),
            "The rate and cash amounts should use the same currency and inflation basis.",
        ),
        case_question(
            "A hotel forecasts nominal cash in Canadian dollars. Which discount rate belongs with those amounts?",
            "A nominal Canadian dollar rate appropriate to the forecast's risk.",
            ("A real US dollar rate.", "A nominal euro rate appropriate to the forecast's risk."),
            "Currency and inflation basis have to match as well as the intended risk treatment.",
        ),
    ),
    # Corporate Finance
    "cf-01-objective-function-governance": (
        case_question(
            "A laundromat manager earns a bonus for machine count. Owners want profitable locations. What incentive would better align the two?",
            "Reward operating results after costs over a useful period.",
            ("Reward each new machine regardless of usage.", "Tie the bonus to the color of the newest machines."),
            "An incentive linked to durable returns discourages growth that adds costs without enough business.",
        ),
        case_question(
            "A factory manager gets a bonus for annual production, even when goods remain unsold. Which measure helps align incentives?",
            "Consider sales, margins, and cash tied up in unsold goods.",
            ("Count the number of machine starts.", "Increase the same production-only bonus."),
            "Production alone can reward stockpiling. The added measures account for value and costs to owners.",
        ),
    ),
    "cf-02-risk-free-rates-erp": (
        case_question(
            "A firm values five years of nominal cash flows in euros. What is the most suitable starting risk-free rate?",
            "A comparable-horizon euro rate with negligible default risk.",
            ("Its own highest borrowing rate.", "A US dollar rate because the ticker trades abroad."),
            "Use a defensible default-free benchmark in the forecast's currency and horizon.",
        ),
        case_question(
            "A local government bond pays 9% and includes an estimated 2% default spread. What is a simple estimate of the risk-free rate in that currency?",
            "About 7%",
            ("About 9%", "About 11%"),
            "Remove the estimated compensation for default risk from the government bond yield.",
        ),
    ),
    "cf-03-regression-bottom-up-betas": (
        case_question(
            "A retailer has a fitted beta of 1.3 versus its index. What does the number measure?",
            "About 1.3 points of fitted return change for a one-point index move.",
            ("A fixed quarterly return.", "The firm's maximum possible loss."),
            "Beta is the slope estimated relative to the index. Actual returns vary around the fitted line.",
        ),
        case_question(
            "A fitted market beta is close to zero. What follows from that number alone?",
            "The fitted market sensitivity was small in the sample.",
            ("The stock had no risk of any kind.", "The firm had no debt."),
            "Beta concerns exposure to the market. Risks specific to the firm can remain large.",
        ),
    ),
    "cf-04-cost-of-debt-and-wacc": (
        case_question(
            "A manufacturer uses 50% equity at 14% and 50% debt at 8% before 25% tax. Estimate its weighted cost, assuming interest is deductible.",
            "10%",
            ("11%", "14%"),
            "The after-tax debt cost is 6%. The two financing sources contribute 7 and 3 percentage points.",
        ),
        case_question(
            "A warehouse uses two-thirds equity at 12% and one-third debt at 6% before 25% tax. What is the weighted cost, with deductible interest?",
            "9.5%",
            ("10%", "12%"),
            "Equity contributes 8 points and debt contributes one-third of 4.5%, or 1.5 points.",
        ),
    ),
    "cf-05-investment-returns-npv-irr": (
        case_question(
            "A workshop upgrade costs $24,000 today. Its future net cash flows are worth $27,000 today. What is the project's net present value?",
            "$3,000",
            ("−$3,000", "$27,000"),
            "Both figures are in today's dollars. Subtract the upfront cost from the present value.",
        ),
        case_question(
            "A theater compares a $50,000 upgrade with future net cash worth $46,000 today. Is the upgrade attractive on those assumptions?",
            "It destroys $4,000 of value.",
            ("It creates $4,000 of value.", "It creates $46,000 of value."),
            "The cash benefits in today's money fall $4,000 short of the cash needed now.",
        ),
    ),
    "cf-06-financing-tradeoff-optimal-mix": (
        case_question(
            "A company has cheap debt, but higher debt would make suppliers demand deposits and raise the next borrowing rate. What belongs in the financing decision?",
            "Compare the additional tax benefit with the higher borrowing and distress costs.",
            (
                "Assume all future debt can use the first loan's rate.",
                "Ignore supplier terms because they do not change the tax rate.",
            ),
            "Debt can change both financing terms and how the business operates when its creditors grow concerned.",
        ),
        case_question(
            "A firm is losing money and expects limited near-term tax deductions. It is also close to missing a debt payment. What makes another loan less attractive?",
            "Little immediate tax benefit and greater strain from fixed payments.",
            (
                "Losses guarantee a large current tax deduction.",
                "Fixed payments fall automatically when revenue falls.",
            ),
            "Interest deductions have less near-term value without taxable income, while loan payments still fall due.",
        ),
    ),
    "cf-07-designing-debt-moving-optimal": (
        case_question(
            "A bus operator earns cash over the next seven years from a vehicle but finances it with a three-month loan. What risk did it create?",
            "The loan may need refinancing before the vehicle earns enough to repay it.",
            (
                "The vehicle will necessarily earn less revenue each year.",
                "The bus must fall in price when the loan is signed.",
            ),
            "The debt matures much earlier than the operating cash it is meant to fund.",
        ),
        case_question(
            "A company earns almost all cash in yen and cannot cheaply hedge. Which new loan usually better matches those receipts, all else equal?",
            "A loan payable in yen.",
            ("A dollar loan because its numerical rate is lower.", "A loan in the currency of the parent's address."),
            "Matching loan payments to the cash currency reduces an extra source of repayment uncertainty.",
        ),
    ),
    "cf-08-dividend-policy-returning-cash": (
        case_question(
            "A firm with spare cash is considering a useful upgrade that earns more than it costs. What should it assess before a payout?",
            "Whether it can fund the upgrade and still meet its commitments and buffer.",
            (
                "Whether a competitor last paid a large dividend.",
                "How to pay out so much that the upgrade must be canceled.",
            ),
            "A payout makes sense after funding good investments and the cash needed to operate safely.",
        ),
        case_question(
            "A retailer has excess cash, no valuable expansion opportunities, and no overdue obligations. How might returning cash create a better outcome than expansion?",
            "It lets owners use the cash elsewhere instead of funding poor projects.",
            (
                "Any expansion creates value if sales increase.",
                "A distribution automatically increases operating profit.",
            ),
            "Spending surplus cash on low-return investments can destroy value.",
        ),
    ),
    # Valuation
    "val-01-intrinsic-value-narrative-numbers": (
        case_question(
            "A repair chain says faster service will double revenue. Which forecast assumptions make that statement testable?",
            "Repairs per technician, technician hours, demand, and price.",
            ("The number of colors on its website.", "The board's preferred value estimate."),
            "Observed capacity and customer demand make the revenue claim measurable.",
        ),
        case_question(
            "A food maker's valuation assumes its profit margin doubles. Which evidence would best help assess that story?",
            "An operating plan linking price and costs to the proposed margin.",
            ("Last week's share-price change by itself.", "The owner's experience in an unrelated business."),
            "The model should explain how the business can raise revenue relative to costs.",
        ),
    ),
    "val-02-discount-rates-country-risk": (
        case_question(
            "A company is incorporated in one country but earns most operating cash in three others. Which information informs its operating country risk?",
            "The location and risk of the operations generating cash.",
            ("Only the incorporation address.", "Only the foreign exchange symbol on its annual report."),
            "Exposure follows the operations that earn the cash and bear the risks.",
        ),
        case_question(
            "Two companies are listed in the same country. One owns stable domestic sites. The second gets most revenue from a higher-risk market. What may differ?",
            "The risk premium each company needs for its actual exposure.",
            (
                "Their risk premium must match because the exchange matches.",
                "Only the first company's cash flows can have country risk.",
            ),
            "The listing does not make the two operating risk exposures the same.",
        ),
    ),
    "val-03-free-cash-flows-reinvestment": (
        case_question(
            "A delivery firm earns $200k before interest and taxes. Tax is 25%, depreciation is $20k, equipment costs $45k, and money tied up in operations rises $10k. What is FCFF?",
            "$115k",
            ("$150k", "$135k"),
            "After-tax operating profit is $150k. Add depreciation and deduct equipment and working capital: $150k + $20k − $45k − $10k.",
        ),
        case_question(
            "A software firm has $120k after-tax operating profit, $5k depreciation, $22k new equipment, and releases $7k from working capital. What is FCFF?",
            "$110k",
            ("$96k", "$103k"),
            "Start with $120k, add $5k depreciation, subtract $22k, and add $7k released from operations.",
        ),
    ),
    "val-04-fundamental-growth-terminal-value": (
        case_question(
            "A business model holds positive future cash and growth fixed. What happens to present value when WACC falls from 12% to 11%, both above stable growth?",
            "It rises.",
            ("It falls.", "It stays fixed."),
            "A lower discount rate makes the same future cash and its terminal value worth more today.",
        ),
        case_question(
            "A stable-growth valuation uses 6% WACC and 7% perpetual growth. What must the analyst do before using its terminal value?",
            "Revisit the assumptions so the stable rate of growth is below the discount rate.",
            (
                "Use the negative result as a valid terminal value.",
                "Ignore the rate difference because annual cash is positive.",
            ),
            "The standard growing perpetuity requires a discount rate greater than the stable growth rate.",
        ),
    ),
    "val-05-loose-ends-cash-options-distress": (
        case_question(
            "A gym has $520k of operating value, $30k of excess cash, and $175k of debt. What is equity value using those items?",
            "$375k",
            ("$345k", "$725k"),
            "Add $30k outside operations and subtract $175k owed to lenders.",
        ),
        case_question(
            "A school has $900k operating value and $150k of debt with no excess cash. Which line should be reported as owner's value?",
            "$750k",
            ("$900k", "$1.05m"),
            "Owners have the remaining value after $150k of debt has been deducted.",
        ),
    ),
    "val-06-relative-valuation-multiples": (
        case_question(
            "A book publisher's equity price is $2 million and net income is $125,000. What is P/E?",
            "16 times",
            ("8 times", "0.0625 times"),
            "Divide the equity price by owner earnings on the same time basis.",
        ),
        case_question(
            "Two businesses trade at ten times and twenty times earnings. What can justify the higher ratio without making the second stock overpriced?",
            "More durable growth or less risk in its expected earnings.",
            (
                "Only having the greater number of shares outstanding.",
                "Comparing the first company's EBIT with the second company's net income.",
            ),
            "A multiple can vary with expected growth and risk. Compare like earnings and check the business reasons.",
        ),
    ),
    "val-07-young-cyclical-private-firms": (
        case_question(
            "A travel company temporarily earned twice normal margins after a local event. Which forecast takes that into account?",
            "Use a sustainable margin and model any repeat boost explicitly.",
            ("Keep the event margin forever.", "Remove all margins from the model."),
            "One-time demand should be separated from the earnings the firm can reasonably repeat.",
        ),
        case_question(
            "A private business recently incurred exceptional repair costs following a rare event. What should the analyst check before projecting last year's profit?",
            "Which costs are non-recurring and what ongoing maintenance will still be needed.",
            (
                "That the business will never require repairs again.",
                "That smaller earnings always prove the company is worth less.",
            ),
            "Normalize earnings without discarding recurring costs that will continue to use cash.",
        ),
    ),
    "val-08-real-options-synergy-acquisitions": (
        case_question(
            "A deal model already raises revenue for joint distribution. The advisor recommends adding the same revenue as another synergy line. What should happen?",
            "Count the revenue benefit once.",
            ("Add both lines because they have different names.", "Ignore the benefit entirely."),
            "Calling the same operating benefit synergy does not produce a second cash flow.",
        ),
        case_question(
            "A purchase gives a buyer $40k of new cash after integration costs in year one. The deal's cash forecast already contains the $40k. How does it enter the valuation?",
            "As the $40k already in the combined forecast.",
            ("As $80k of combined gain.", "As a deduction from both stand-alone company revenues."),
            "Values add only for distinct cash flows. Including the same gain again double counts it.",
        ),
    ),
    # Investment Philosophies
    "inv-01-risk-trading-costs-efficiency": (
        case_question(
            "A bond is offered at $1,008 and can be sold immediately at $1,000. What would buying and immediately selling cost before other fees?",
            "$8",
            ("$0", "$1,008"),
            "A buyer pays the ask and receives the bid on resale.",
        ),
        case_question(
            "A trading rule earns $2,400 gross and makes ten trades costing $75 each. What remains before taxes?",
            "$1,650",
            ("$1,725", "$2,400"),
            "The trades cost $750, leaving $2,400 − $750 = $1,650.",
        ),
    ),
    "inv-02-momentum-technical-analysis": (
        case_question(
            "A momentum rule gains 7% gross but pays an extra 2.5% in trading costs. A similar passive rule earns 5% net. Which wins on these numbers?",
            "The passive rule, 5% versus 4.5%.",
            ("Momentum, 7% versus 5%.", "They tie after fees."),
            "Compare gains on a consistent basis after costs. Momentum nets 4.5%.",
        ),
        case_question(
            "What changes most when a promising trading signal requires constant portfolio changes?",
            "The decision depends more on real execution costs and turnover.",
            ("The signal guarantees larger after-cost gains.", "The stocks themselves have no price risk."),
            "Every trade creates friction. A gross advantage can shrink or disappear after execution costs.",
        ),
    ),
    "inv-03-value-investing-contrarian-activist": (
        case_question(
            "A publisher trades at a low multiple just before its strongest author leaves. What does a value investor need to check?",
            "Whether current earnings can survive the loss of the contract.",
            (
                "Whether the shares are the cheapest in dollars among all listings.",
                "Whether neighboring firms hired the author yesterday.",
            ),
            "A low multiple based on earnings that may not repeat is only the start of the analysis.",
        ),
        case_question(
            "A manufacturer trades below the value of equipment on its own balance sheet. What could explain the gap?",
            "The equipment may be obsolete or unable to earn enough, so book value can overstate its worth.",
            (
                "The reported equipment value determines the guaranteed sale price.",
                "The difference automatically locks in a gain.",
            ),
            "Accounting cost can diverge from the future cash or sale proceeds an owner can actually realize.",
        ),
    ),
    "inv-04-growth-investing-ipos-garp": (
        case_question(
            "A subscriber business doubles sales while spending more to gain each customer than it expects to earn from them. What is the concern?",
            "Growth can destroy value if the new customers never repay their costs.",
            (
                "Sales growth proves the high share price is justified.",
                "Customer economics are irrelevant when revenue doubles.",
            ),
            "A high growth rate creates value only when the new activity earns enough on its costs.",
        ),
        case_question(
            "A new listing jumps 30% on its first day. Which additional evidence helps evaluate its long-term prospects?",
            "Sustainable growth, margins, reinvestment needs, and the price already paid.",
            ("The first hour's high price by itself.", "The color of the listing announcement."),
            "The early price move does not tell you what the business can earn or what those cash flows are worth.",
        ),
    ),
    "inv-05-information-trading-arbitrage": (
        case_question(
            "A trader can buy the identical security for $96 and simultaneously sell it for $99, with total fees of $1. What net gain would the executable trades lock in?",
            "$2",
            ("$3", "$4"),
            "The $3 gross difference leaves $2 after fees when both legs actually execute.",
        ),
        case_question(
            "A gap seems profitable only if a merger closes. What conclusion fits the evidence?",
            "The trade depends on a future event and can lose if the deal fails.",
            (
                "The gain is guaranteed because a news release names a price.",
                "Merger delays cannot change a trade's value.",
            ),
            "A merger spread carries event and timing risk. The announced price does not remove them.",
        ),
    ),
    "inv-06-market-timing-indexing-alternatives": (
        case_question(
            "An investor with a short need for cash considers a strategy that may take a decade to work. What deserves attention?",
            "The strategy's horizon can conflict with the timing of cash needs.",
            ("The strategy's name is all that matters.", "The cash need removes all of the strategy's risk."),
            "The investor could be forced to exit well before the long-horizon case has played out.",
        ),
        case_question(
            "Two published strategies require similar risk. One depends on frequent trades and has only a small gross advantage. What is the right comparison?",
            "Estimate what each produces after realistic costs and whether it can be followed.",
            ("Ignore costs because both are published.", "Use whichever strategy had the best single month."),
            "Execution can erase a small measured edge and change which strategy is usable.",
        ),
    ),
    # The Corporate Life Cycle
    "clc-01-six-stage-life-cycle-framework": (
        case_question(
            "A service company has steady operations, modest reinvestment needs, and regularly produces cash above those needs. Which stage best fits those clues?",
            "Mature",
            ("Opening its first location", "No operating activity"),
            "Established cash generation with lower reinvestment needs is a common mature-business pattern.",
        ),
        case_question(
            "A manufacturer has solid receipts, but its new factories require more cash than operations produce. What does that suggest?",
            "Rapid expansion can consume cash even with a working business model.",
            ("The business has nothing to sell.", "Positive revenue means the new factories need no financing."),
            "The stage inference comes from the operating and reinvestment pattern together.",
        ),
    ),
    "clc-02-startups-young-growth-firms": (
        case_question(
            "A new service has $126k of available cash and uses $18k net each month. At the same rate, what is its runway?",
            "Seven months",
            ("Six months", "Eighteen months"),
            "Divide available cash by the monthly shortfall: 126 ÷ 18 = 7.",
        ),
        case_question(
            "A team has $100k cash and a $25k monthly shortfall. It reduces the shortfall to $20k. What changes at that new constant rate?",
            "Runway increases from four to five months.",
            ("Runway falls from five to four months.", "Runway stays at four months."),
            "Runway increases as monthly cash use falls: $100k divided by $25k and then by $20k.",
        ),
    ),
    "clc-03-scaling-transitions-growth-financing": (
        case_question(
            "A garden business can invest $80k to earn $12k of annual after-tax operating profit on that capital. What is the simple return on invested capital?",
            "15%",
            ("6.7%", "115%"),
            "Divide after-tax operating profit of $12k by the $80k invested.",
        ),
        case_question(
            "New shops earn a 6% return on the money invested, compared with a 10% cost of capital. What question matters most before opening more?",
            "Can realistic changes raise returns enough to cover funding costs?",
            (
                "How quickly can the business double the number without reviewing returns?",
                "Can existing profits be described as turnover?",
            ),
            "Scaling projects earning less than the cost of capital can destroy value.",
        ),
    ),
    "clc-04-mature-cash-cows-dividends": (
        case_question(
            "A long-established business has surplus cash after good projects and obligations. Management wants more locations solely to double revenue. What should owners check?",
            "Whether the proposed locations earn enough on the money invested versus distributing cash.",
            ("Whether the total premises look impressive.", "Whether the payout could replace all employee wages."),
            "Revenue growth alone is insufficient. The extra investment must justify its economic cost.",
        ),
        case_question(
            "A mature company wants to pay a special dividend but needs to replace broken equipment to keep earning. What should it do first?",
            "Set aside necessary replacement cash and other commitments.",
            (
                "Pay out the equipment reserve because accounting profit was high.",
                "Ignore cash and make the distribution proportional to floor space.",
            ),
            "Cash needed to keep the business running is not excess cash.",
        ),
    ),
    "clc-05-decline-aging-gracefully-capstone": (
        case_question(
            "A factory permanently loses its main customer. Which comparison helps decide whether to shrink?",
            "Compare sustainable future cash under smaller and current operations, including closing costs.",
            ("Compare goodwill to the original building cost.", "Assume the old peak will repeat every year."),
            "The decision turns on future outcomes and the costs of achieving them.",
        ),
        case_question(
            "A newspaper's print sales are falling for structural reasons while its digital service is viable. What earns separate analysis?",
            "Cash and costs of scaling down print versus continuing or expanding digital.",
            ("Only historical sales from both activities combined.", "Whether both activities can use the same logo."),
            "Each activity has different future demand and cash needs. A combined historical figure hides the choice.",
        ),
    ),
}
