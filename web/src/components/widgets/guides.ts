// Domain accent and concise 1-line optional `?` popover hints for each interactive visual.
// Charts whose props supply their own experimentPrompt use it; these provide calm defaults.
import type { CalculatorPreset, WidgetName } from "@/lib/a2ui/schemas";
import type { FinAccent } from "./shared";

export type WidgetGuide = {
  accent: FinAccent;
  categoryLabel: string;
  howToRead: string;
  experimentPrompt: string;
};

export const WIDGET_GUIDES: Record<Exclude<WidgetName, "ValuationCalculator">, WidgetGuide> = {
  SourceCitationCard: {
    accent: "equity",
    categoryLabel: "Course source",
    howToRead: "",
    experimentPrompt: "",
  },
  SlideDeckViewer: {
    accent: "equity",
    categoryLabel: "Course slide",
    howToRead: "",
    experimentPrompt: "",
  },
  LectureVideoCard: {
    accent: "growth",
    categoryLabel: "Lecture video",
    howToRead: "",
    experimentPrompt: "",
  },
  ExcerptComparisonPanel: {
    accent: "structure",
    categoryLabel: "Side-by-side sources",
    howToRead: "Compare each passage side by side; highlighted words mark the ideas they share.",
    experimentPrompt: "",
  },
  SensitivityMatrix: {
    accent: "structure",
    categoryLabel: "Sensitivity grid",
    howToRead: "Select any cell to compare how that pair of assumptions shifts the outcome from the base case.",
    experimentPrompt: "Select cells around the base case to see which assumption moves the result more.",
  },
  FinancialComparisonTable: {
    accent: "structure",
    categoryLabel: "Comparison table",
    howToRead: "Compare each line item across views; the shaded column is the lesson's focus.",
    experimentPrompt: "",
  },
  ConceptQuizCard: {
    accent: "equity",
    categoryLabel: "Concept check",
    howToRead: "Pick the answer you would defend in class to check your intuition immediately.",
    experimentPrompt: "Commit to an answer before opening the explanation, then say why in your own words.",
  },
  FormulaBreakdownCard: {
    accent: "growth",
    categoryLabel: "Formula breakdown",
    howToRead: "Tap any symbol below the formula to inspect what it stands for and its example value.",
    experimentPrompt: "Inspect each piece, then see if you can rebuild the worked example on your own.",
  },
  CorporateLifeCycleMap: {
    accent: "structure",
    categoryLabel: "Corporate life cycle",
    howToRead: "Select any stage along the curve to see how financing, risk, and payouts evolve over time.",
    experimentPrompt: "Step through each stage and compare how financing and dividends change.",
  },
  CashFlowTimelineChart: {
    accent: "cash",
    categoryLabel: "Cash flow model",
    howToRead: "Each year compares the future cash flow with what it is worth today once discounted.",
    experimentPrompt: "Raise the discount rate and watch later cash flows shrink fastest.",
  },
  CapitalStructureCurveChart: {
    accent: "debt",
    categoryLabel: "Capital structure",
    howToRead: "The curve traces borrowing cost across debt levels; the star marks the lowest cost and highest value.",
    experimentPrompt: "Move the debt slider past the star to see how credit risk pushes financing costs back up.",
  },
  FinancialStatementBridge: {
    accent: "structure",
    categoryLabel: "Statement bridge",
    howToRead: "Follow left to right to see how each addition or deduction moves the running total.",
    experimentPrompt: "Select the largest deduction to see why it affects the final figure most.",
  },
  LessonAssessmentCard: {
    accent: "growth",
    categoryLabel: "Mastery check",
    howToRead: "Answer every question and submit to check your understanding and unlock the next lesson.",
    experimentPrompt: "",
  },
  ConceptBreakdownMap: {
    accent: "structure",
    categoryLabel: "Concept map",
    howToRead: "Select any card to trace how it connects to the rest of the idea.",
    experimentPrompt: "Select any card and follow its arrows to see how the pieces connect.",
  },
  DistributionChart: {
    accent: "risk",
    categoryLabel: "Distribution",
    howToRead: "Adjust the average, spread, or skew to see how likely everyday and extreme outcomes become.",
    experimentPrompt: "Widen the spread and watch the chance of an extreme loss grow.",
  },
  CompoundGrowthVisualizer: {
    accent: "growth",
    categoryLabel: "Time value of money",
    howToRead: "Compare your starting money with what compounding adds—or discounting takes away—over time.",
    experimentPrompt: "Raise the annual rate by two points and watch the doubling time shrink.",
  },
  FinancialStatementViewer: {
    accent: "structure",
    categoryLabel: "Financial statement",
    howToRead: "Switch tabs to read the Income Statement, Balance Sheet, or Cash Flow Statement line by line.",
    experimentPrompt: "Inspect real company lines or change business assumptions to watch cash and profit diverge.",
  },
  ClassifySortActivity: {
    accent: "debt",
    categoryLabel: "Sort & classify",
    howToRead: "Assign each transaction to the bucket where it belongs, then check your sorting.",
    experimentPrompt: "Sort each item before revealing the reasoning behind where it belongs.",
  },
  PredictCheckCard: {
    accent: "equity",
    categoryLabel: "Quick check",
    howToRead: "Commit to a guess first, then compare your intuition against the real explanation.",
    experimentPrompt: "Pick or enter your prediction before revealing the answer.",
  },
};

/** The calculator's domain accent and concise 1-line guidance per preset. */
export const PRESET_GUIDES: Record<CalculatorPreset, WidgetGuide> = {
  wacc: {
    accent: "equity",
    categoryLabel: "Cost of capital",
    howToRead: "Adjust equity, debt, and tax inputs to see how they blend into the overall cost of funding.",
    experimentPrompt: "Raise the debt ratio and watch lower after-tax debt pull the cost of capital down.",
  },
  capm_beta: {
    accent: "equity",
    categoryLabel: "Risk and return",
    howToRead: "See how financial leverage raises equity risk and the return shareholders require.",
    experimentPrompt: "Double the debt-to-equity ratio and watch the required return climb.",
  },
  dcf_tv: {
    accent: "growth",
    categoryLabel: "Terminal value",
    howToRead: "Estimate what all cash flows beyond the forecast are worth today.",
    experimentPrompt: "Move long-run growth closer to the discount rate and watch terminal value surge.",
  },
  npv_irr: {
    accent: "cash",
    categoryLabel: "Investment returns",
    howToRead: "Compare a project's value above its upfront cost against its break-even return.",
    experimentPrompt: "Set the discount rate equal to the IRR to watch net present value reach zero.",
  },
  debt_tradeoff: {
    accent: "debt",
    categoryLabel: "Debt trade-off",
    howToRead: "See how interest tax savings add value to a business alongside borrowing.",
    experimentPrompt: "Set the tax rate to zero and watch the tax benefit of debt disappear.",
  },
  tvm_pv_fv: {
    accent: "growth",
    categoryLabel: "Time value of money",
    howToRead: "Move a single cash flow forward through compounding or back to today through discounting.",
    experimentPrompt: "Push the growth rate up to the discount rate to see where a perpetuity breaks down.",
  },
  bond_valuation: {
    accent: "debt",
    categoryLabel: "Bond pricing",
    howToRead: "Price a bond by discounting its future coupon payments and face value at market yield.",
    experimentPrompt: "Match the yield to the coupon rate and watch the bond settle at face value.",
  },
  fcff_reinvestment: {
    accent: "cash",
    categoryLabel: "Growth and reinvestment",
    howToRead: "Balance how much profit a company reinvests for future growth against cash available today.",
    experimentPrompt: "Raise the reinvestment rate and compare higher growth against lower cash flow today.",
  },
  custom: {
    accent: "structure",
    categoryLabel: "Interactive model",
    howToRead: "Move any slider to see which outputs respond most strongly.",
    experimentPrompt: "Change one assumption at a time and note which result moves most.",
  },
};
