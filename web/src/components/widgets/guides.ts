// The patient-learner anatomy of each widget (SPEC 6.2): its finance domain color, its domain pill, a
// plain-English "How to read this" line and a guided experiment. Charts whose props carry their own
// experimentPrompt use it; these texts are the fallback.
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
    howToRead: "Each column is one passage from the course; highlighted words are the terms they share.",
    experimentPrompt: "",
  },
  SensitivityMatrix: {
    accent: "structure",
    categoryLabel: "Sensitivity grid",
    howToRead:
      "Each cell is the result for one pair of assumptions; green cells sit above the outlined base case and coral cells below it.",
    experimentPrompt:
      "Click the cells around the base case and see which assumption moves the result more.",
  },
  FinancialComparisonTable: {
    accent: "structure",
    categoryLabel: "Comparison table",
    howToRead:
      "Rows are line items and columns are the views being compared; the tinted column is the one the lesson focuses on, and the small bars show relative size.",
    experimentPrompt: "",
  },
  ConceptQuizCard: {
    accent: "equity",
    categoryLabel: "Concept check",
    howToRead: "Pick the option you would defend in class; the card checks it against the course answer.",
    experimentPrompt: "Commit to an answer before opening the explanation, then say the idea in your own words.",
  },
  FormulaBreakdownCard: {
    accent: "growth",
    categoryLabel: "Formula breakdown",
    howToRead: "The formula sits on top; click a variable to see what it means and the value the example uses.",
    experimentPrompt: "Click each variable, then rebuild the worked example without looking.",
  },
  CorporateLifeCycleMap: {
    accent: "structure",
    categoryLabel: "Corporate life cycle",
    howToRead:
      "The curve traces revenue and cash flow from startup to decline; filled stages are where this lesson's firm sits.",
    experimentPrompt: "Select each stage and compare how financing, dividends and risk change along the way.",
  },
  CashFlowTimelineChart: {
    accent: "cash",
    categoryLabel: "Cash flow model",
    howToRead:
      "Each pair of bars is one year: the pale bar is the cash flow, the bold bar is what it is worth today once discounted.",
    experimentPrompt: "Raise the discount rate and watch the later bars, and the terminal value most of all, shrink.",
  },
  CapitalStructureCurveChart: {
    accent: "debt",
    categoryLabel: "Capital structure",
    howToRead:
      "The coral U-curve is the cost of capital at each debt ratio; the star marks the mix where it is lowest and firm value peaks.",
    experimentPrompt: "Drag the debt ratio past the star and watch the rating fall and firm value turn down.",
  },
  FinancialStatementBridge: {
    accent: "structure",
    categoryLabel: "Statement bridge",
    howToRead:
      "Read left to right: blue bars are levels, green bars add to the running total, coral bars subtract and teal bars are subtotals.",
    experimentPrompt: "Click the largest coral bar and ask why it costs the most.",
  },
  LessonAssessmentCard: {
    accent: "growth",
    categoryLabel: "Mastery exam",
    howToRead: "Answer every question, then submit; you need the pass mark to unlock the next lesson.",
    experimentPrompt: "",
  },
  ConceptBreakdownMap: {
    accent: "structure",
    categoryLabel: "Concept map",
    howToRead:
      "Green cards are inputs, amber cards drive the result, the blue card is the output and rose cards are pitfalls; arrows show what feeds what.",
    experimentPrompt: "Click a driver card and follow its arrows to the output.",
  },
  DistributionChart: {
    accent: "risk",
    categoryLabel: "Distribution",
    howToRead:
      "The curve shows how likely each outcome is: the green band spans one standard deviation either side of the mean, and the rose zone is the tail risk.",
    experimentPrompt: "Widen the spread and watch the rose tail zone grow.",
  },
  CompoundGrowthVisualizer: {
    accent: "growth",
    categoryLabel: "Time value of money",
    howToRead:
      "Blue is the money you start with; green is what compounding adds, or amber what discounting takes away. The badges show the ending value, the growth multiple and the doubling time.",
    experimentPrompt: "Raise the annual rate by two points and watch the doubling time shrink.",
  },
};

/** The calculator's domain, pill and guidance per preset. */
export const PRESET_GUIDES: Record<CalculatorPreset, WidgetGuide> = {
  wacc: {
    accent: "equity",
    categoryLabel: "Cost of capital",
    howToRead:
      "The sliders feed the weighted average cost of capital: equity and after-tax debt, each weighted by its share of the financing.",
    experimentPrompt: "Raise the debt ratio and watch cheaper after-tax debt pull the WACC down.",
  },
  capm_beta: {
    accent: "equity",
    categoryLabel: "Risk and return",
    howToRead: "Leverage relevers the business beta, and the levered beta sets the cost of equity through the CAPM.",
    experimentPrompt: "Double the debt-to-equity ratio and see how much the cost of equity climbs.",
  },
  dcf_tv: {
    accent: "growth",
    categoryLabel: "Terminal value",
    howToRead:
      "The terminal value is every cash flow after the forecast, growing forever; its present value is what it adds to value today.",
    experimentPrompt: "Move terminal growth toward the WACC and watch the terminal value explode.",
  },
  npv_irr: {
    accent: "cash",
    categoryLabel: "Investment returns",
    howToRead:
      "NPV is the project's value after paying for the investment; the IRR is the discount rate at which the NPV is zero.",
    experimentPrompt: "Set the discount rate equal to the IRR and check that the NPV lands on zero.",
  },
  debt_tradeoff: {
    accent: "debt",
    categoryLabel: "Debt trade-off",
    howToRead: "Borrowing saves taxes every year, and the value of that tax shield adds to the firm's value.",
    experimentPrompt: "Set the tax rate to zero and watch the benefit of debt disappear.",
  },
  tvm_pv_fv: {
    accent: "growth",
    categoryLabel: "Time value of money",
    howToRead: "One cash flow moved through time: discounting brings it back to today and compounding carries it forward.",
    experimentPrompt: "Push the growth rate up to the discount rate and see the perpetuity stop being defined.",
  },
  bond_valuation: {
    accent: "debt",
    categoryLabel: "Bond pricing",
    howToRead: "A bond is worth its coupons plus its face value, discounted at the yield the market demands.",
    experimentPrompt: "Set the yield equal to the coupon rate and watch the price settle at face value.",
  },
  fcff_reinvestment: {
    accent: "cash",
    categoryLabel: "Growth and reinvestment",
    howToRead: "Growth costs reinvestment: what the firm plows back drives growth but leaves less free cash flow today.",
    experimentPrompt: "Raise the reinvestment rate and compare the extra growth with the free cash flow you give up.",
  },
  custom: {
    accent: "structure",
    categoryLabel: "Custom model",
    howToRead: "Each output combines the inputs named in its formula; move a slider to see which outputs depend on it.",
    experimentPrompt: "Move one input at a time and note which output reacts most.",
  },
};
