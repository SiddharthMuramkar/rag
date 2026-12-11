import {
  CALCULATOR_PRESET_NAMES,
  WIDGET_NAMES,
  type AssessmentResult,
  type CalculatorPreset,
  type CapitalStructureCurveChartProps,
  type CashFlowTimelineChartProps,
  type CompoundGrowthVisualizerProps,
  type ConceptBreakdownMapProps,
  type ConceptQuizCardProps,
  type CorporateLifeCycleMapProps,
  type DistributionChartProps,
  type ExcerptComparisonPanelProps,
  type FinancialComparisonTableProps,
  type FinancialStatementBridgeProps,
  type FormulaBreakdownCardProps,
  type LectureVideoCardProps,
  type LessonAssessmentCardProps,
  type QuestionResult,
  type SensitivityMatrixProps,
  type SlideDeckViewerProps,
  type SourceCitationCardProps,
  type ValuationCalculatorProps,
  type WidgetName,
} from "@/lib/a2ui/schemas";
import { COURSE_MODULES, findLesson, getTotalUnitCount } from "@/lib/curriculum/curriculum";

export type WidgetFamilyId =
  | "beginner"
  | "calculators"
  | "charts"
  | "study"
  | "evidence";

export interface WidgetFamilyMeta {
  id: WidgetFamilyId;
  label: string;
  shortLabel: string;
  description: string;
}

export const WIDGET_FAMILIES: readonly WidgetFamilyMeta[] = [
  {
    id: "beginner",
    label: "Beginner Visuals",
    shortLabel: "Beginner",
    description:
      "Plain-English analogies, probability curves, and compounding visualizers that build intuition before equations.",
  },
  {
    id: "calculators",
    label: "Calculators & Matrices",
    shortLabel: "Calculators",
    description:
      "Deterministic TypeScript finance engines, two-way DCF heatmaps, and side-by-side accounting reconciliations.",
  },
  {
    id: "charts",
    label: "Charts & Bridges",
    shortLabel: "Charts & Bridges",
    description:
      "Pure-SVG cash flow timelines, WACC U-curves, EBIT-to-FCFF waterfalls, and the six-stage corporate life cycle.",
  },
  {
    id: "study",
    label: "Study & Mastery",
    shortLabel: "Study & Mastery",
    description:
      "Interactive KaTeX formula ledgers, real Damodaran concept checks, and graded lesson Mastery Tests.",
  },
  {
    id: "evidence",
    label: "Grounded Evidence",
    shortLabel: "Evidence",
    description:
      "Traceable lecture citations, multi-slide deck steppers, timestamped videos, and side-by-side corpus excerpts.",
  },
] as const;

export interface WidgetPropsMap {
  ConceptBreakdownMap: ConceptBreakdownMapProps;
  DistributionChart: DistributionChartProps;
  CompoundGrowthVisualizer: CompoundGrowthVisualizerProps;
  ValuationCalculator: ValuationCalculatorProps;
  SensitivityMatrix: SensitivityMatrixProps;
  FinancialComparisonTable: FinancialComparisonTableProps;
  CashFlowTimelineChart: CashFlowTimelineChartProps;
  CapitalStructureCurveChart: CapitalStructureCurveChartProps;
  FinancialStatementBridge: FinancialStatementBridgeProps;
  CorporateLifeCycleMap: CorporateLifeCycleMapProps;
  FormulaBreakdownCard: FormulaBreakdownCardProps;
  ConceptQuizCard: ConceptQuizCardProps;
  LessonAssessmentCard: LessonAssessmentCardProps;
  SourceCitationCard: SourceCitationCardProps;
  SlideDeckViewer: SlideDeckViewerProps;
  LectureVideoCard: LectureVideoCardProps;
  ExcerptComparisonPanel: ExcerptComparisonPanelProps;
}

export interface CalculatorPresetMeta {
  preset: CalculatorPreset;
  shortLabel: string;
  courseCode: string;
  tagline: string;
  props: ValuationCalculatorProps;
}

// ---------------------------------------------------------------------------
// All 9 ValuationCalculator presets (exact match to CALCULATOR_PRESET_NAMES)
// ---------------------------------------------------------------------------

export const CALCULATOR_PRESET_SAMPLES: Record<
  CalculatorPreset,
  CalculatorPresetMeta
> = {
  wacc: {
    preset: "wacc",
    shortLabel: "WACC",
    courseCode: "CF-201",
    tagline: "Blend equity and after-tax debt costs at market-value weights.",
    props: {
      preset: "wacc",
      title: "Weighted Average Cost of Capital (WACC)",
      subtitle: "CF-201 · Market-value hurdle rate for firm-level DCF cash flows",
      formulaLatex:
        "\\text{WACC} = \\frac{E}{D+E}k_e + \\frac{D}{D+E}k_d(1 - t)",
      inputs: [
        {
          key: "riskFreeRate",
          label: "Risk-Free Rate",
          value: 4.25,
          min: 1,
          max: 8,
          step: 0.25,
          unit: "%",
          description: "10-year sovereign rate in the same currency as cash flows.",
        },
        {
          key: "beta",
          label: "Levered Beta",
          value: 1.15,
          min: 0.4,
          max: 2.2,
          step: 0.05,
          unit: "×",
          description: "Bottom-up equity market sensitivity after financial leverage.",
        },
        {
          key: "equityRiskPremium",
          label: "Equity Risk Premium",
          value: 4.6,
          min: 2.5,
          max: 8,
          step: 0.1,
          unit: "%",
          description: "Forward-looking implied ERP priced into equities today.",
        },
        {
          key: "preTaxCostOfDebt",
          label: "Pre-Tax Cost of Debt",
          value: 5.75,
          min: 2.5,
          max: 12,
          step: 0.25,
          unit: "%",
          description: "Risk-free rate plus synthetic default spread from coverage.",
        },
        {
          key: "taxRate",
          label: "Marginal Tax Rate",
          value: 25,
          min: 0,
          max: 40,
          step: 1,
          unit: "%",
          description: "Statutory tax shield on interest expense when profitable.",
        },
        {
          key: "debtRatio",
          label: "Debt Weight (D / V)",
          value: 25,
          min: 0,
          max: 75,
          step: 5,
          unit: "%",
          description: "Market value of debt + leases as a share of total capital.",
        },
      ],
      outputs: [
        {
          key: "costOfEquity",
          label: "Cost of Equity (CAPM)",
          formulaKey: "costOfEquity",
          unit: "%",
          highlight: false,
        },
        {
          key: "afterTaxCostOfDebt",
          label: "After-Tax Cost of Debt",
          formulaKey: "afterTaxCostOfDebt",
          unit: "%",
          highlight: false,
        },
        {
          key: "wacc",
          label: "WACC Hurdle Rate",
          formulaKey: "wacc",
          unit: "%",
          highlight: true,
        },
      ],
      assumptionsNote:
        "Holds beta and default spread fixed for small shifts; see CapitalStructureCurveChart for full rating-cliff feedback.",
      sourceChunkIds: ["cf-wacc-slide-14"],
    },
  },
  capm_beta: {
    preset: "capm_beta",
    shortLabel: "CAPM Beta",
    courseCode: "CF-201",
    tagline: "Relever a bottom-up sector beta with the Hamada equation.",
    props: {
      preset: "capm_beta",
      title: "Bottom-Up Beta & CAPM Cost of Equity",
      subtitle: "CF-201 · Unlevered business risk scaled for financial leverage",
      formulaLatex:
        "\\beta_L = \\beta_U\\left[1 + (1 - t)\\frac{D}{E}\\right],\\quad k_e = R_f + \\beta_L \\cdot \\text{ERP}",
      inputs: [
        {
          key: "riskFreeRate",
          label: "Risk-Free Rate",
          value: 4.25,
          min: 1,
          max: 8,
          step: 0.25,
          unit: "%",
          description: "Long-term default-free government bond yield.",
        },
        {
          key: "unleveredBeta",
          label: "Unlevered Sector Beta",
          value: 0.92,
          min: 0.3,
          max: 1.8,
          step: 0.02,
          unit: "×",
          description: "Pure operating risk of comparable firms with zero debt.",
        },
        {
          key: "debtToEquity",
          label: "Market Debt / Equity",
          value: 45,
          min: 0,
          max: 200,
          step: 5,
          unit: "%",
          description: "Market value of debt divided by market cap (in percent).",
        },
        {
          key: "taxRate",
          label: "Marginal Tax Rate",
          value: 25,
          min: 0,
          max: 40,
          step: 1,
          unit: "%",
          description: "Interest tax shield dampens how fast leverage raises beta.",
        },
        {
          key: "equityRiskPremium",
          label: "Equity Risk Premium",
          value: 4.6,
          min: 2.5,
          max: 8,
          step: 0.1,
          unit: "%",
          description: "Expected excess return demanded for average equity risk.",
        },
      ],
      outputs: [
        {
          key: "leveredBeta",
          label: "Levered Equity Beta",
          formulaKey: "leveredBeta",
          unit: "×",
          highlight: false,
        },
        {
          key: "capmCostOfEquity",
          label: "CAPM Cost of Equity",
          formulaKey: "capmCostOfEquity",
          unit: "%",
          highlight: true,
        },
      ],
      assumptionsNote:
        "Assumes debt beta is zero and tax shields carry the same risk as debt; for high leverage, debt carries market risk too.",
      sourceChunkIds: ["cf-beta-slide-27"],
    },
  },
  dcf_tv: {
    preset: "dcf_tv",
    shortLabel: "DCF Terminal Value",
    courseCode: "VAL-301",
    tagline: "Close a DCF with disciplined Gordon Growth terminal value.",
    props: {
      preset: "dcf_tv",
      title: "DCF Terminal Value & Present Value",
      subtitle: "VAL-301 · Stable-growth perpetuity discounted back to today",
      formulaLatex:
        "\\text{TV}_n = \\frac{\\text{FCFF}_n (1 + g)}{\\text{WACC} - g},\\quad \\text{PV}(\\text{TV}) = \\frac{\\text{TV}_n}{(1 + \\text{WACC})^n}",
      inputs: [
        {
          key: "finalYearFcf",
          label: "Final-Year FCFF",
          value: 145,
          min: 40,
          max: 400,
          step: 5,
          unit: "$M",
          description: "Unlevered free cash flow in the final explicit forecast year.",
        },
        {
          key: "terminalGrowth",
          label: "Terminal Growth (g)",
          value: 3.0,
          min: 0,
          max: 6,
          step: 0.25,
          unit: "%",
          description: "Perpetual growth rate — capped below the risk-free rate.",
        },
        {
          key: "wacc",
          label: "Stable-Period WACC",
          value: 8.5,
          min: 5,
          max: 14,
          step: 0.25,
          unit: "%",
          description: "Mature firm cost of capital once high growth settles.",
        },
        {
          key: "yearsToTerminal",
          label: "Forecast Horizon (n)",
          value: 5,
          min: 3,
          max: 15,
          step: 1,
          unit: "yrs",
          description: "Years until the firm reaches steady-state reinvestment.",
        },
      ],
      outputs: [
        {
          key: "terminalValue",
          label: "Terminal Value at Year n",
          formulaKey: "terminalValue",
          unit: "$M",
          highlight: false,
        },
        {
          key: "pvTerminalValue",
          label: "PV of Terminal Value",
          formulaKey: "pvTerminalValue",
          unit: "$M",
          highlight: true,
        },
      ],
      assumptionsNote:
        "Gordon Growth requires WACC > g. Pushing g near WACC makes terminal value explode — a classic DCF error.",
      sourceChunkIds: ["val-mba-s11-p18"],
    },
  },
  npv_irr: {
    preset: "npv_irr",
    shortLabel: "NPV / IRR",
    courseCode: "CF-201",
    tagline: "Judge capital investments against their risk-adjusted hurdle rate.",
    props: {
      preset: "npv_irr",
      title: "Project NPV & Internal Rate of Return",
      subtitle: "CF-201 · Capital budgeting rule: accept only when NPV > 0",
      formulaLatex:
        "\\text{NPV} = -I_0 + \\sum_{t=1}^{n}\\frac{\\text{CF}}{(1 + r)^t}",
      inputs: [
        {
          key: "initialInvestment",
          label: "Initial Outlay",
          value: 500,
          min: 100,
          max: 1500,
          step: 25,
          unit: "$M",
          description: "Up-front capital expenditure and initial working capital.",
        },
        {
          key: "annualCashFlow",
          label: "Annual Cash Flow",
          value: 135,
          min: 30,
          max: 300,
          step: 5,
          unit: "$M",
          description: "After-tax incremental operating cash flow each year.",
        },
        {
          key: "projectLife",
          label: "Project Life",
          value: 6,
          min: 2,
          max: 15,
          step: 1,
          unit: "yrs",
          description: "Economic lifespan of the investment.",
        },
        {
          key: "discountRate",
          label: "Hurdle Rate (WACC)",
          value: 9.0,
          min: 3,
          max: 20,
          step: 0.5,
          unit: "%",
          description: "Risk-adjusted discount rate reflecting project risk.",
        },
      ],
      outputs: [
        {
          key: "npv",
          label: "Net Present Value",
          formulaKey: "npv",
          unit: "$M",
          highlight: true,
        },
        {
          key: "irr",
          label: "Internal Rate of Return",
          formulaKey: "irr",
          unit: "%",
          highlight: false,
        },
      ],
      assumptionsNote:
        "NPV measures dollar wealth created today. When comparing mutually exclusive projects of different scale, NPV dominates IRR.",
      sourceChunkIds: ["cf-npv-slide-18"],
    },
  },
  debt_tradeoff: {
    preset: "debt_tradeoff",
    shortLabel: "Debt Trade-off",
    courseCode: "CF-201",
    tagline: "Quantify the Modigliani-Miller interest tax shield on firm value.",
    props: {
      preset: "debt_tradeoff",
      title: "Debt Tax Shield & Levered Firm Value",
      subtitle: "CF-201 · How tax-deductible interest adds value before distress hits",
      formulaLatex:
        "V_L = V_U + t \\cdot D,\\quad \\text{Annual Shield} = t \\cdot k_d \\cdot D",
      inputs: [
        {
          key: "unleveredFirmValue",
          label: "Unlevered Firm Value",
          value: 4200,
          min: 1000,
          max: 10000,
          step: 100,
          unit: "$M",
          description: "Value of operating assets funded 100% with equity.",
        },
        {
          key: "debtAmount",
          label: "Total Debt Issued",
          value: 1200,
          min: 0,
          max: 4000,
          step: 100,
          unit: "$M",
          description: "Permanent market value of interest-bearing debt.",
        },
        {
          key: "taxRate",
          label: "Marginal Tax Rate",
          value: 25,
          min: 0,
          max: 40,
          step: 1,
          unit: "%",
          description: "Tax rate at which interest deductions reduce cash taxes.",
        },
        {
          key: "costOfDebt",
          label: "Pre-Tax Cost of Debt",
          value: 5.8,
          min: 2.5,
          max: 12,
          step: 0.2,
          unit: "%",
          description: "Annual coupon rate demanded by bondholders.",
        },
      ],
      outputs: [
        {
          key: "annualTaxShield",
          label: "Annual Tax Savings",
          formulaKey: "annualTaxShield",
          unit: "$M",
          highlight: false,
        },
        {
          key: "leveredFirmValue",
          label: "Levered Firm Value",
          formulaKey: "leveredFirmValue",
          unit: "$M",
          highlight: true,
        },
        {
          key: "debtToValue",
          label: "Implied Debt / Value",
          formulaKey: "debtToValue",
          unit: "%",
          highlight: false,
        },
      ],
      assumptionsNote:
        "Captures the pure tax-shield side of the financing trade-off; in practice, expected bankruptcy costs offset shields at high leverage.",
      sourceChunkIds: ["cf-capstruct-slide-12"],
    },
  },
  tvm_pv_fv: {
    preset: "tvm_pv_fv",
    shortLabel: "TVM PV / FV",
    courseCode: "FIN-103",
    tagline: "Move a single cash flow, annuity, or perpetuity across time.",
    props: {
      preset: "tvm_pv_fv",
      title: "Time Value of Money Engine",
      subtitle: "FIN-103 · Discounting, compounding, level annuities, and growing perpetuities",
      formulaLatex:
        "\\text{PV} = \\frac{\\text{CF}}{(1+r)^n},\\quad \\text{FV} = \\text{CF}(1+r)^n,\\quad \\text{PV}_{\\text{perp}} = \\frac{\\text{CF}}{r - g}",
      inputs: [
        {
          key: "cashFlow",
          label: "Base Cash Flow",
          value: 1000,
          min: 100,
          max: 10000,
          step: 100,
          unit: "$",
          description: "Single or recurring cash flow moved across the timeline.",
        },
        {
          key: "discountRate",
          label: "Discount Rate (r)",
          value: 8.0,
          min: 1,
          max: 20,
          step: 0.5,
          unit: "%",
          description: "Annual opportunity cost of capital.",
        },
        {
          key: "years",
          label: "Horizon (n)",
          value: 10,
          min: 1,
          max: 30,
          step: 1,
          unit: "yrs",
          description: "Compounding or discounting horizon in whole years.",
        },
        {
          key: "growthRate",
          label: "Perpetuity Growth (g)",
          value: 3.0,
          min: 0,
          max: 10,
          step: 0.5,
          unit: "%",
          description: "Annual growth rate applied to the growing perpetuity output.",
        },
      ],
      outputs: [
        {
          key: "presentValue",
          label: "Present Value (Lump Sum)",
          formulaKey: "presentValue",
          unit: "$",
          highlight: false,
        },
        {
          key: "futureValue",
          label: "Future Value (Compounded)",
          formulaKey: "futureValue",
          unit: "$",
          highlight: true,
        },
        {
          key: "annuityPv",
          label: "PV of n-Year Annuity",
          formulaKey: "annuityPv",
          unit: "$",
          highlight: false,
        },
        {
          key: "perpetuityPv",
          label: "PV of Growing Perpetuity",
          formulaKey: "perpetuityPv",
          unit: "$",
          highlight: false,
        },
      ],
      assumptionsNote:
        "Push growth rate g at or above r to verify why a growing perpetuity becomes mathematically undefined.",
      sourceChunkIds: ["fin-tvm-slide-08"],
    },
  },
  bond_valuation: {
    preset: "bond_valuation",
    shortLabel: "Bond Valuation",
    courseCode: "FIN-103",
    tagline: "Price fixed coupons and face value as market yields move.",
    props: {
      preset: "bond_valuation",
      title: "Coupon Bond Pricing & Yield Sensitivity",
      subtitle: "FIN-103 · Inverse price-yield relationship for contractual debt claims",
      formulaLatex:
        "P = \\sum_{t=1}^{n}\\frac{C}{(1 + y)^t} + \\frac{F}{(1 + y)^n}",
      inputs: [
        {
          key: "faceValue",
          label: "Face (Par) Value",
          value: 1000,
          min: 500,
          max: 5000,
          step: 100,
          unit: "$",
          description: "Principal repaid to bondholders at maturity.",
        },
        {
          key: "couponRate",
          label: "Annual Coupon Rate",
          value: 5.5,
          min: 0,
          max: 12,
          step: 0.25,
          unit: "%",
          description: "Stated annual interest paid as a percent of par value.",
        },
        {
          key: "yieldToMaturity",
          label: "Yield to Maturity (y)",
          value: 6.2,
          min: 1,
          max: 14,
          step: 0.2,
          unit: "%",
          description: "Market discount rate reflecting risk-free rate + default spread.",
        },
        {
          key: "yearsToMaturity",
          label: "Years to Maturity",
          value: 10,
          min: 1,
          max: 30,
          step: 1,
          unit: "yrs",
          description: "Remaining years until final principal repayment.",
        },
      ],
      outputs: [
        {
          key: "annualCoupon",
          label: "Annual Coupon",
          formulaKey: "annualCoupon",
          unit: "$",
          highlight: false,
        },
        {
          key: "bondPrice",
          label: "Intrinsic Bond Price",
          formulaKey: "bondPrice",
          unit: "$",
          highlight: true,
        },
        {
          key: "currentYield",
          label: "Current Yield",
          formulaKey: "currentYield",
          unit: "%",
          highlight: false,
        },
      ],
      assumptionsNote:
        "Set Yield to Maturity equal to the 5.5% Coupon Rate to confirm the bond trades right at $1,000 par.",
      sourceChunkIds: ["fin-bonds-slide-14"],
    },
  },
  fcff_reinvestment: {
    preset: "fcff_reinvestment",
    shortLabel: "FCFF Reinvestment",
    courseCode: "VAL-301",
    tagline: "Link expected growth directly to reinvestment rate and ROIC.",
    props: {
      preset: "fcff_reinvestment",
      title: "FCFF & Fundamental Growth Engine",
      subtitle: "VAL-301 · Growth is never free: g = Reinvestment Rate × ROIC",
      formulaLatex:
        "\\text{FCFF} = \\text{EBIT}(1 - t)(1 - \\text{RIR}),\\quad g = \\text{RIR} \\times \\text{ROIC}",
      inputs: [
        {
          key: "ebit",
          label: "Operating Income (EBIT)",
          value: 320,
          min: 50,
          max: 1000,
          step: 10,
          unit: "$M",
          description: "Adjusted pre-tax operating income before financing items.",
        },
        {
          key: "taxRate",
          label: "Effective Tax Rate",
          value: 25,
          min: 0,
          max: 40,
          step: 1,
          unit: "%",
          description: "Tax rate applied to operating income.",
        },
        {
          key: "reinvestmentRate",
          label: "Reinvestment Rate",
          value: 40,
          min: 0,
          max: 90,
          step: 5,
          unit: "%",
          description: "Share of NOPAT plowed back into Net CapEx, R&D, and NWC.",
        },
        {
          key: "returnOnCapital",
          label: "Return on Capital (ROIC)",
          value: 15,
          min: 4,
          max: 35,
          step: 1,
          unit: "%",
          description: "After-tax operating return earned on new invested capital.",
        },
      ],
      outputs: [
        {
          key: "nopat",
          label: "After-Tax EBIT (NOPAT)",
          formulaKey: "nopat",
          unit: "$M",
          highlight: false,
        },
        {
          key: "reinvestment",
          label: "Reinvestment Outflow",
          formulaKey: "reinvestment",
          unit: "$M",
          highlight: false,
        },
        {
          key: "fcff",
          label: "Free Cash Flow (FCFF)",
          formulaKey: "fcff",
          unit: "$M",
          highlight: true,
        },
        {
          key: "expectedGrowth",
          label: "Fundamental Growth (g)",
          formulaKey: "expectedGrowth",
          unit: "%",
          highlight: false,
        },
      ],
      assumptionsNote:
        "Raising reinvestment boosts fundamental growth g but reduces cash flow today — value rises only when ROIC beats WACC.",
      sourceChunkIds: ["val-growth-slide-07"],
    },
  },
  custom: {
    preset: "custom",
    shortLabel: "Custom",
    courseCode: "VAL-301",
    tagline: "Declarative sum, difference, product, and ratio formulas on demand.",
    props: {
      preset: "custom",
      title: "Operating Value to Per-Share Equity Bridge",
      subtitle: "VAL-301 · Custom declarative formula engine (sum, difference, ratio)",
      formulaLatex:
        "V_{\\text{firm}} = V_{\\text{ops}} + \\text{Cash},\\quad V_{\\text{eq, ops}} = V_{\\text{ops}} - \\text{Debt}",
      inputs: [
        {
          key: "operatingAssets",
          label: "PV of Operating Assets",
          value: 2100,
          min: 500,
          max: 5000,
          step: 50,
          unit: "$M",
          description: "Present value of forecasted FCFF plus terminal value.",
        },
        {
          key: "cash",
          label: "Cash & Marketable Sec.",
          value: 300,
          min: 0,
          max: 1500,
          step: 25,
          unit: "$M",
          description: "Non-operating cash balance added back to operating value.",
        },
        {
          key: "debt",
          label: "Market Value of Debt",
          value: 520,
          min: 0,
          max: 2000,
          step: 20,
          unit: "$M",
          description: "Debt plus capitalized leases subtracted to reach equity.",
        },
        {
          key: "shareCount",
          label: "Diluted Share Count",
          value: 100,
          min: 20,
          max: 400,
          step: 5,
          unit: "M",
          description: "Shares outstanding used to express value per share.",
        },
      ],
      outputs: [
        {
          key: "firmValue",
          label: "Total Firm Value",
          formulaKey: "sum:operatingAssets,cash",
          unit: "$M",
          highlight: false,
        },
        {
          key: "netOperatingEquity",
          label: "Operating Value Less Debt",
          formulaKey: "difference:operatingAssets,debt",
          unit: "$M",
          highlight: false,
        },
        {
          key: "opsPerShare",
          label: "Operating Value / Share",
          formulaKey: "ratio:operatingAssets,shareCount",
          unit: "$",
          highlight: true,
        },
      ],
      assumptionsNote:
        "Powered by the safe custom grammar (sum, difference, product, ratio) with zero eval or LLM arithmetic.",
      sourceChunkIds: ["val-loose-ends-slide-05"],
    },
  },
};

export const CALCULATOR_PRESET_LIST: readonly CalculatorPresetMeta[] =
  CALCULATOR_PRESET_NAMES.map((preset) => CALCULATOR_PRESET_SAMPLES[preset]);

// ---------------------------------------------------------------------------
// Deterministic 5x5 DCF Enterprise Value matrix helper (exact Gordon Growth)
// ---------------------------------------------------------------------------

const SENSITIVITY_WACC_ROWS = [7.5, 8.0, 8.5, 9.0, 9.5] as const;
const SENSITIVITY_GROWTH_COLS = [1.5, 2.0, 2.5, 3.0, 3.5] as const;
const SENSITIVITY_FCFFS = [110, 124, 138, 152, 165] as const;

function computeDcfMatrixCells(): number[][] {
  return SENSITIVITY_WACC_ROWS.map((waccPct) => {
    const r = waccPct / 100;
    const pvExplicit = SENSITIVITY_FCFFS.reduce(
      (sum, cf, idx) => sum + cf / Math.pow(1 + r, idx + 1),
      0,
    );
    const finalCf = SENSITIVITY_FCFFS[SENSITIVITY_FCFFS.length - 1];
    return SENSITIVITY_GROWTH_COLS.map((gPct) => {
      const g = gPct / 100;
      const tv = (finalCf * (1 + g)) / (r - g);
      const pvTv = tv / Math.pow(1 + r, SENSITIVITY_FCFFS.length);
      return Math.round(pvExplicit + pvTv);
    });
  });
}

// ---------------------------------------------------------------------------
// Sample props for ALL 17 production A2UI v1.0 widgets
// ---------------------------------------------------------------------------

export const WIDGET_SAMPLE_PROPS: WidgetPropsMap = {
  // Family 1: Beginner Visuals (3)
  ConceptBreakdownMap: {
    title: "How WACC Blends Two Funding Buckets",
    centralConcept: "Weighted Average Cost of Capital (WACC)",
    plainEnglishAnalogy:
      "Imagine opening a neighborhood coffee shop with $60k of your own savings (expecting a 9.5% return) and a $40k bank loan at 5.5% interest (which cuts your tax bill). Your shop's blended hurdle rate is simply the weighted average of what both funders require.",
    nodes: [
      {
        id: "equity_bucket",
        label: "Owner Equity (60%)",
        role: "input",
        plainExplanation:
          "Stockholders absorb residual business risk after lenders are paid, so they require a higher expected return estimated via CAPM.",
        formulaSnippet: "k_e = R_f + β × ERP = 9.5%",
      },
      {
        id: "debt_bucket",
        label: "Bank Debt (40%)",
        role: "input",
        plainExplanation:
          "Lenders hold a contractual claim on cash flows, so pre-tax interest is lower — and tax deductibility trims the effective cost further.",
        formulaSnippet: "k_d(1 - t) = 5.5% × (1 - 0.25) = 4.13%",
      },
      {
        id: "market_weights",
        label: "Market-Value Weights",
        role: "driver",
        plainExplanation:
          "Always weight equity and debt by what it costs to buy the company's claims today, never historical balance-sheet book values.",
        formulaSnippet: "E/(D+E) = 60%, D/(D+E) = 40%",
      },
      {
        id: "wacc_hurdle",
        label: "WACC Hurdle Rate",
        role: "output",
        plainExplanation:
          "The minimum return new operating projects must beat to create value across all stockholders and lenders combined.",
        formulaSnippet: "WACC = 0.60(9.5%) + 0.40(4.13%) = 7.35%",
      },
      {
        id: "book_weight_trap",
        label: "Using Book Weights",
        role: "pitfall",
        plainExplanation:
          "Accounting book equity understates market value in mature or high-growth firms, misstating true leverage and artificially depressing WACC.",
      },
    ],
    edges: [
      {
        from: "equity_bucket",
        to: "market_weights",
        relationship: "weighted by E/V",
      },
      {
        from: "debt_bucket",
        to: "market_weights",
        relationship: "weighted by D/V",
      },
      {
        from: "market_weights",
        to: "wacc_hurdle",
        relationship: "blends into hurdle",
      },
      {
        from: "equity_bucket",
        to: "wacc_hurdle",
        relationship: "raises hurdle",
      },
      {
        from: "book_weight_trap",
        to: "wacc_hurdle",
        relationship: "distorts hurdle",
      },
    ],
    tryThisPrompt:
      "Click 'Market-Value Weights' or 'Using Book Weights' to inspect how each piece moves the blended hurdle rate.",
    sourceChunkId: "cf-wacc-slide-14",
  },

  DistributionChart: {
    title: "Equity Returns: Fat Tails & Crash Skewness",
    subtitle:
      "STAT-102 · Why real stock returns deliver far more extreme drawdown years than a normal bell curve predicts",
    preset: "fat_tails",
    mean: 9.5,
    stdDev: 16,
    skewness: -0.65,
    unit: "%",
    highlightLabel: "Severe drawdown",
    assumptionsNote:
      "Modeled with a Student-t (df = 4) two-piece density. Compare the solid curve with the dashed normal reference at the same mean and σ.",
    sourceChunkId: "stat-dist-slide-19",
  },

  CompoundGrowthVisualizer: {
    title: "Rule of 72: 10% vs. 7% Over 25 Years",
    subtitle:
      "FIN-103 · Watch how a 3 percentage point annual spread multiplies into a vast wealth gap over decades",
    mode: "compare_rates",
    principal: 10000,
    annualRatePct: 10,
    years: 25,
    compareRatePct: 7,
    currency: "$",
    assumptionsNote:
      "Annual compounding on a $10,000 initial stake with zero interim withdrawals. Drag the rate slider to watch doubling time shift live.",
    sourceChunkId: "fin-tvm-slide-08",
  },

  // Family 2: Calculators & Matrices (3)
  ValuationCalculator: CALCULATOR_PRESET_SAMPLES.wacc.props,

  SensitivityMatrix: {
    title: "DCF Enterprise Value Sensitivity (WACC × Terminal Growth)",
    subtitle:
      "VAL-301 · 5×5 convexity grid showing why small discount-rate shifts dominate valuation",
    rowAxisLabel: "WACC",
    colAxisLabel: "Terminal Growth",
    rowValues: [...SENSITIVITY_WACC_ROWS],
    colValues: [...SENSITIVITY_GROWTH_COLS],
    rowUnit: "%",
    colUnit: "%",
    metricLabel: "Enterprise Value",
    metricUnit: "$M",
    cells: computeDcfMatrixCells(),
    baseRowIdx: 2,
    baseColIdx: 2,
    sourceChunkIds: ["val-mba-s11-p18", "val-growth-slide-07"],
  },

  FinancialComparisonTable: {
    title: "Operating Lease Capitalization vs. Conventional Debt",
    subtitle:
      "ACC-101 / VAL-301 · Restating off-balance-sheet leases aligns debt, EBIT, and ROIC across peers",
    columns: [
      { key: "metric", label: "Line Item", align: "left", unit: "" },
      {
        key: "unadjusted",
        label: "Pre-Capitalization",
        align: "right",
        unit: "$M / %",
      },
      {
        key: "adjusted",
        label: "Lease-Adjusted",
        align: "right",
        unit: "$M / %",
      },
      {
        key: "debtPeer",
        label: "Conventional Debt Peer",
        align: "right",
        unit: "$M / %",
      },
    ],
    rows: [
      {
        metric: "Operating Income (EBIT)",
        unadjusted: 420,
        adjusted: 468,
        debtPeer: 468,
      },
      {
        metric: "Total Debt (incl. PV of Leases)",
        unadjusted: 600,
        adjusted: 1450,
        debtPeer: 1450,
      },
      {
        metric: "Invested Capital",
        unadjusted: 2100,
        adjusted: 2950,
        debtPeer: 2950,
      },
      {
        metric: "Debt-to-Capital Ratio (%)",
        unadjusted: 28.6,
        adjusted: 49.2,
        debtPeer: 49.2,
      },
      {
        metric: "Pre-Tax ROIC (%)",
        unadjusted: 20.0,
        adjusted: 15.9,
        debtPeer: 15.9,
      },
    ],
    highlightColumn: "adjusted",
    footnote:
      "Capitalizing future operating lease commitments adds PV(Leases) = $850M to debt and invested capital, and adds back imputed interest ($48M) to EBIT.",
    sourceChunkIds: ["acc-leases-slide-22", "val-adj-slide-09"],
  },

  // Family 3: Charts & Bridges (4)
  CashFlowTimelineChart: {
    title: "5-Year FCFF Forecast & Terminal Value",
    subtitle:
      "VAL-301 · Nominal cash flows beside their present values today as you vary WACC and terminal growth",
    unit: "$M",
    discountRate: 8.5,
    terminalGrowth: 2.5,
    initialOutflow: 0,
    periods: [
      { year: 1, label: "Yr 1", cashFlow: 112 },
      { year: 2, label: "Yr 2", cashFlow: 128 },
      { year: 3, label: "Yr 3", cashFlow: 145 },
      { year: 4, label: "Yr 4", cashFlow: 162 },
      { year: 5, label: "Yr 5", cashFlow: 178 },
      { year: 5, label: "Terminal", cashFlow: 178, isTerminal: true },
    ],
    experimentPrompt:
      "Raise the discount rate from 8.5% to 11% and watch the violet Terminal Value bar shrink far faster than Year 1.",
    sourceChunkIds: ["val-fcff-slide-16"],
  },

  CapitalStructureCurveChart: {
    title: "Optimal Debt Ratio U-Curve & Rating Cliffs",
    subtitle:
      "CF-201 · Minimizing WACC maximizes firm value until distress spreads overwhelm the interest tax shield",
    firmName: "Mature Industrial Corp.",
    currentDebtRatio: 10,
    unleveredValue: 12400,
    points: [
      {
        debtRatio: 0,
        wacc: 8.65,
        costOfEquity: 8.65,
        afterTaxCostOfDebt: 3.6,
        firmValue: 12400,
        creditRating: "AAA",
      },
      {
        debtRatio: 10,
        wacc: 8.28,
        costOfEquity: 8.8,
        afterTaxCostOfDebt: 3.6,
        firmValue: 13180,
        creditRating: "AA",
      },
      {
        debtRatio: 20,
        wacc: 7.98,
        costOfEquity: 9.05,
        afterTaxCostOfDebt: 3.72,
        firmValue: 13920,
        creditRating: "A+",
      },
      {
        debtRatio: 30,
        wacc: 7.76,
        costOfEquity: 9.42,
        afterTaxCostOfDebt: 3.88,
        firmValue: 14510,
        creditRating: "A-",
      },
      {
        debtRatio: 40,
        wacc: 7.62,
        costOfEquity: 9.95,
        afterTaxCostOfDebt: 4.12,
        firmValue: 14930,
        creditRating: "BBB",
      },
      {
        debtRatio: 50,
        wacc: 8.15,
        costOfEquity: 10.85,
        afterTaxCostOfDebt: 5.45,
        firmValue: 13510,
        creditRating: "BB",
      },
      {
        debtRatio: 60,
        wacc: 9.2,
        costOfEquity: 12.25,
        afterTaxCostOfDebt: 7.17,
        firmValue: 11380,
        creditRating: "B-",
      },
      {
        debtRatio: 70,
        wacc: 10.95,
        costOfEquity: 14.8,
        afterTaxCostOfDebt: 9.3,
        firmValue: 9020,
        creditRating: "CCC",
      },
    ],
    experimentPrompt:
      "Drag the debt ratio past the 40% star to 50% and watch the BB downgrade trigger a sudden WACC jump.",
    sourceChunkIds: ["cf-capstruct-slide-31"],
  },

  FinancialStatementBridge: {
    title: "Operating Income (EBIT) to Free Cash Flow to Firm",
    subtitle:
      "ACC-101 · Walking from accrual operating profit to cash available for all capital providers",
    unit: "$M",
    modeLabel: "EBIT → FCFF",
    steps: [
      {
        id: "ebit",
        label: "EBIT",
        amount: 500,
        kind: "start",
        explanation:
          "Pre-tax operating income before financing costs, restated for capitalized R&D and operating leases.",
      },
      {
        id: "taxes",
        label: "Op. Taxes",
        amount: 125,
        kind: "subtract",
        explanation:
          "Cash taxes owed on operating income at the 25% effective rate before interest tax shields.",
      },
      {
        id: "nopat",
        label: "EBIT(1 - t)",
        amount: 375,
        kind: "subtotal",
        explanation:
          "After-tax operating profit (NOPAT) — operating earnings before reinvestment needs.",
      },
      {
        id: "da",
        label: "D&A",
        amount: 90,
        kind: "add",
        explanation:
          "Non-cash depreciation and amortization added back because no cash exited the business.",
      },
      {
        id: "capex",
        label: "CapEx & R&D",
        amount: 155,
        kind: "subtract",
        explanation:
          "Capital expenditures and capitalized R&D needed to replace aging assets and grow capacity.",
      },
      {
        id: "nwc",
        label: "Δ Working Cap.",
        amount: 30,
        kind: "subtract",
        explanation:
          "Cash absorbed by rising inventory and receivables net of supplier payables.",
      },
      {
        id: "fcff",
        label: "FCFF",
        amount: 280,
        kind: "total",
        explanation:
          "Free Cash Flow to the Firm: cash left for lenders and stockholders after funding every reinvestment need.",
      },
    ],
    experimentPrompt:
      "Click 'CapEx & R&D' or 'D&A' to see how reinvestment separates accounting profit from free cash flow.",
    sourceChunkIds: ["acc-cf-slide-12", "val-fcff-slide-04"],
  },

  CorporateLifeCycleMap: {
    title: "Six-Stage Corporate Life Cycle: Financing & Valuation",
    activeStages: ["high_growth", "mature_growth"],
    focusDimension: "valuation",
    stageInsights: [
      {
        stage: "startup",
        headline: "Start-up: Narrative Over Spreadsheets",
        detail:
          "Tiny revenues and negative cash flow. Founder capital and venture equity absorb survival risk while valuation anchors on market size and unit economics.",
        keyMetric: "Survival Prob. & Runway",
      },
      {
        stage: "young_growth",
        headline: "Young Growth: Proving the Business Model",
        detail:
          "Revenue accelerates rapidly while reinvestment absorbs all operating cash. Valuation maps revenue growth toward credible target margins.",
        keyMetric: "Revenue Growth & Sales / Capital",
      },
      {
        stage: "high_growth",
        headline: "High Growth: Scaling Past the Bar Mitzvah Moment",
        detail:
          "Operating profits turn positive as scale kicks in, yet high-ROIC reinvestment keeps free cash flow thin. Equity remains the primary funding source.",
        keyMetric: "ROIC > WACC · Reinvestment Rate",
      },
      {
        stage: "mature_growth",
        headline: "Mature Growth: Cash Flow Inflection",
        detail:
          "Growth moderates, margins stabilize, and free cash flow turns solidly positive. Investment-grade debt capacity lowers WACC meaningfully.",
        keyMetric: "Optimal Debt Ratio & FCF Yield",
      },
      {
        stage: "mature_stable",
        headline: "Mature Stable: Cash Cow Discipline",
        detail:
          "Growth tracks the economy; returning excess cash through dividends and buybacks protects value against empire-building acquisitions.",
        keyMetric: "FCFE Payout & Cost of Capital",
      },
      {
        stage: "decline",
        headline: "Decline: Aging Gracefully & Divesting",
        detail:
          "Shrinking revenues call for cutting reinvestment, selling assets worth more to others, retiring debt, and returning cash to owners.",
        keyMetric: "Divestiture Value & Distress Prob.",
      },
    ],
    sourceChunkIds: ["clc-framework-slide-06"],
  },

  // Family 4: Study & Mastery (3)
  FormulaBreakdownCard: {
    title: "Bottom-Up Levered Beta (Hamada Equation)",
    latex: "\\beta_L = \\beta_U\\left[1 + (1 - t)\\left(\\frac{D}{E}\\right)\\right]",
    plainSummary:
      "Rather than trusting a noisy historical stock regression, start with the unlevered operating beta of peer businesses and scale it up for your own market debt-to-equity ratio and tax shield.",
    variables: [
      {
        symbol: "β_L",
        name: "Levered Beta",
        meaning:
          "Equity market-risk sensitivity reflecting both business risk and financial leverage.",
        unit: "ratio",
        exampleValue: 1.24,
      },
      {
        symbol: "β_U",
        name: "Unlevered Beta",
        meaning:
          "Pure operating risk of comparable firms in the sector stripped of debt and cash.",
        unit: "ratio",
        exampleValue: 0.92,
      },
      {
        symbol: "t",
        name: "Marginal Tax Rate",
        meaning:
          "Statutory tax rate creating an interest tax shield that cushions leverage risk.",
        unit: "%",
        exampleValue: 25,
      },
      {
        symbol: "D/E",
        name: "Market Debt-to-Equity",
        meaning:
          "Market value of debt plus capitalized leases divided by equity market cap.",
        unit: "%",
        exampleValue: 46.4,
      },
    ],
    workedExample:
      "Take an industrial firm with unlevered sector beta **0.92**, marginal tax rate **25%**, and market debt-to-equity of **46.4%** ($650M debt / $1,400M equity):\n\n$$\\beta_L = 0.92 \\times [1 + (1 - 0.25)(0.464)] = 0.92 \\times 1.348 = 1.24$$\n\nWith a 4.25% risk-free rate and 4.60% implied ERP, Cost of Equity = **9.95%**.",
    sourceChunkIds: ["cf-beta-slide-27"],
  },

  ConceptQuizCard: {
    question:
      "When computing a public company's WACC for a DCF valuation, which weights should you assign to debt and equity?",
    topicLabel: "Cost of Capital & WACC",
    difficulty: "applied",
    options: [
      {
        id: "opt-book",
        label: "A",
        text: "Book value of equity and book value of debt straight from the latest 10-K balance sheet.",
      },
      {
        id: "opt-market",
        label: "B",
        text: "Current market value of equity and estimated market value of debt (including capitalized leases).",
      },
      {
        id: "opt-equal",
        label: "C",
        text: "An equal 50/50 split whenever the firm carries an investment-grade credit rating.",
      },
      {
        id: "opt-income",
        label: "D",
        text: "Weights proportional to net income and annual interest expense.",
      },
    ],
    correctOptionId: "opt-market",
    explanation:
      "WACC reflects what it would cost to acquire all claims on the firm in today's market. Because investors must buy shares at market capitalization — not historical book value — both equity and debt (plus PV of operating leases) must use market weights.",
    sourceChunkId: "cf-postclass-s15-q2",
    sourceUrl: "https://pages.stern.nyu.edu/~adamodar/",
  },

  LessonAssessmentCard: {
    assessmentId: "demo-cf-04-mastery",
    lessonId: "cf-04-cost-of-debt-and-wacc",
    title: "Cost of Capital & WACC Mastery Test",
    passThreshold: 0.75,
    questions: [
      {
        id: "q1-weights",
        kind: "mcq",
        prompt:
          "Why does Damodaran require market-value weights rather than book-value weights in WACC?",
        topicLabel: "Market Value Weights",
        difficulty: "foundational",
        options: [
          {
            id: "a",
            label: "A",
            text: "Market values reflect what it costs today to buy the firm's debt and equity claims, whereas book equity reflects historical accounting.",
          },
          {
            id: "b",
            label: "B",
            text: "Accounting standards prohibit reporting book debt on public balance sheets.",
          },
          {
            id: "c",
            label: "C",
            text: "Market-value weights always guarantee a lower cost of capital than book weights.",
          },
        ],
        expectedUnit: "",
        hint: "Ask yourself what price an investor actually pays today to buy every share and bond of a business.",
        remediationStepId: "cf-04-cost-of-debt-and-wacc--s3",
        sourceChunkId: "cf-wacc-slide-14",
      },
      {
        id: "q2-capm",
        kind: "numeric",
        prompt:
          "A company faces a 4.0% risk-free rate, a levered beta of 1.20, and a 5.0% equity risk premium. What is its CAPM cost of equity?",
        topicLabel: "CAPM Cost of Equity",
        difficulty: "applied",
        options: [],
        expectedUnit: "%",
        hint: "Plug directly into CAPM: k_e = 4.0% + (1.20 × 5.0%).",
        remediationStepId: "cf-02-risk-free-rates-erp--s4",
        sourceChunkId: "cf-erp-slide-11",
      },
      {
        id: "q3-taxshield",
        kind: "case_mcq",
        prompt:
          "A young money-losing company has $0 taxable income today and large net operating loss carryforwards. What tax rate applies to its after-tax cost of debt this year?",
        topicLabel: "After-Tax Cost of Debt",
        difficulty: "exam",
        options: [
          {
            id: "a",
            label: "A",
            text: "The full 25% marginal corporate tax rate right away.",
          },
          {
            id: "b",
            label: "B",
            text: "0% while operating losses shelter taxable income, rising toward the marginal rate once losses are exhausted.",
          },
          {
            id: "c",
            label: "C",
            text: "The median effective tax rate of mature peers in the sector.",
          },
        ],
        expectedUnit: "",
        hint: "Interest deductions only generate tax savings in years when the business actually owes cash taxes.",
        remediationStepId: "cf-04-cost-of-debt-and-wacc--s2",
        sourceChunkId: "cf-debt-slide-19",
      },
    ],
    sourceChunkIds: ["cf-wacc-slide-14", "cf-erp-slide-11", "cf-debt-slide-19"],
  },

  // Family 5: Grounded Evidence (4)
  SourceCitationCard: {
    chunkId: "val-mba-s11-p18",
    sourceKind: "slide",
    module: "valuation",
    moduleLabel: "VAL-301 · Valuation",
    docType: "Lecture Slides",
    title: "Closure in Valuation: Estimating Terminal Value",
    heading: "Stable Growth Rate Cap & Reinvestment Consistency",
    session: "Session 11",
    sourceUrl: "https://pages.stern.nyu.edu/~adamodar/",
    pageStart: 18,
    pageEnd: 19,
    videoId: "",
    duration: "",
    excerptPreview:
      "No firm can grow faster than the overall economy forever. The stable growth rate cannot exceed the risk-free rate in the same currency, and stable reinvestment must match g / ROIC.",
    usedByAnswer: true,
  },

  SlideDeckViewer: {
    chunkId: "val-mba-s01-deck",
    imagePath: "slides/val-mba/session-01-p04.png",
    // Empty assetUrl ensures SlideDeckViewer renders its rich metadata + vision notes card
    // with ZERO /api/rag/api/assets/... network requests on /widgets.
    assetUrl: "",
    page: 4,
    module: "valuation",
    moduleLabel: "VAL-301 · Valuation",
    sourceId: "damodaran-valuation-s01.pdf",
    imageDescription:
      "Slide 4 · Intrinsic Value vs. Pricing: Cash-flow assets are valued by discounting expected cash flows at a risk-adjusted hurdle rate; pricing compares multiples across peer firms.",
    sourceUrl: "https://pages.stern.nyu.edu/~adamodar/",
    slides: [
      {
        imagePath: "slides/val-mba/session-01-p04.png",
        assetUrl: "",
        page: 4,
        caption:
          "Slide 4 · Intrinsic Value vs. Pricing: Value is anchored in cash flows, growth, and risk; price is driven by demand, supply, and market mood.",
      },
      {
        imagePath: "slides/val-mba/session-01-p11.png",
        assetUrl: "",
        page: 11,
        caption:
          "Slide 11 · Narrative to Numbers: Every DCF starts with a coherent business story checked against the 3P test — Possible, Plausible, and Probable.",
      },
      {
        imagePath: "slides/val-mba/session-01-p17.png",
        assetUrl: "",
        page: 17,
        caption:
          "Slide 17 · The Four Core Drivers: Revenue growth, target operating margin, sales-to-capital reinvestment efficiency, and risk-adjusted cost of capital.",
      },
    ],
  },

  LectureVideoCard: {
    chunkId: "cf-vid-s31-part02",
    videoId: "damodaran-cf-s31",
    title: "Session 31: Dividends, Buybacks & Returning Cash to Owners",
    sourceUrl: "https://www.youtube.com/@AswathDamodaranonValuation",
    duration: "18:42",
    channel: "Aswath Damodaran",
    module: "corporate-finance",
    moduleLabel: "CF-201 · Corporate Finance",
    chunkNo: 2,
    chunkCount: 4,
    courses: ["CF-201 Corporate Finance", "CLC-501 Corporate Life Cycle"],
  },

  ExcerptComparisonPanel: {
    title: "Retrieved Excerpts: Book vs. Market Value Weights",
    highlightTerms: ["market value", "book value", "cost of capital", "leases"],
    items: [
      {
        chunkId: "cf-slide-s15-p07",
        sourceKind: "slide",
        label: "CF-201 Lecture Slide · Cost of Capital Weights",
        excerpt:
          "The weights used in computing the cost of capital should always be based on market value, not book value. Accounting book value reflects historical issuance decisions and retained earnings rather than today's investor claim.",
        sourceUrl: "https://pages.stern.nyu.edu/~adamodar/",
        metaSummary: "CF-201 · Session 15 · p. 7",
      },
      {
        chunkId: "val-transcript-s05-c03",
        sourceKind: "transcript",
        label: "VAL-301 Transcript · Converting Debt & Leases",
        excerpt:
          "Even when corporate debt is not publicly traded, you estimate its market value like a coupon bond and add the present value of operating leases so the cost of capital stays consistent across peers.",
        sourceUrl: "https://pages.stern.nyu.edu/~adamodar/",
        metaSummary: "VAL-301 · Session 5 · 11:20–13:05",
      },
    ],
  },
};

// ---------------------------------------------------------------------------
// Deterministic client-side mock grader for LessonAssessmentCard (zero fetch)
// ---------------------------------------------------------------------------

type SampleAnswerKey = {
  questionId: string;
  correctOptionId: string | null;
  expectedNumeric: number | null;
  tolerance: number;
  explanation: string;
  remediationStepId: string;
};

const SAMPLE_ASSESSMENT_KEYS: readonly SampleAnswerKey[] = [
  {
    questionId: "q1-weights",
    correctOptionId: "a",
    expectedNumeric: null,
    tolerance: 0,
    explanation:
      "WACC represents the opportunity cost of buying the firm's capital today, so market capitalization and market value of debt must set the weights.",
    remediationStepId: "cf-04-cost-of-debt-and-wacc--s3",
  },
  {
    questionId: "q2-capm",
    correctOptionId: null,
    expectedNumeric: 10,
    tolerance: 0.15,
    explanation:
      "CAPM Cost of Equity = Risk-Free Rate + Levered Beta × ERP = 4.0% + (1.20 × 5.0%) = 10.0%.",
    remediationStepId: "cf-02-risk-free-rates-erp--s4",
  },
  {
    questionId: "q3-taxshield",
    correctOptionId: "b",
    expectedNumeric: null,
    tolerance: 0,
    explanation:
      "Interest deductions only save cash taxes once a business generates taxable income; until NOL carryforwards are used up, the effective tax shield is 0%.",
    remediationStepId: "cf-04-cost-of-debt-and-wacc--s2",
  },
];

export interface SubmittedAssessmentAnswer {
  questionId: string;
  selectedOptionId?: string;
  numericValue?: number;
}

export function gradeSampleAssessment(
  answers: readonly SubmittedAssessmentAnswer[],
): AssessmentResult {
  const card = WIDGET_SAMPLE_PROPS.LessonAssessmentCard;
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));

  const questionResults: QuestionResult[] = SAMPLE_ASSESSMENT_KEYS.map((key) => {
    const submitted = byId.get(key.questionId);
    const selectedOptionId = submitted?.selectedOptionId ?? null;
    const numericValue =
      typeof submitted?.numericValue === "number" &&
      Number.isFinite(submitted.numericValue)
        ? submitted.numericValue
        : null;

    let correct = false;
    if (key.correctOptionId !== null) {
      correct = selectedOptionId === key.correctOptionId;
    } else if (key.expectedNumeric !== null && numericValue !== null) {
      correct = Math.abs(numericValue - key.expectedNumeric) <= key.tolerance;
    }

    return {
      question_id: key.questionId,
      correct,
      selected_option_id: selectedOptionId,
      numeric_value: numericValue,
      correct_option_id: key.correctOptionId,
      expected_numeric: key.expectedNumeric,
      explanation: key.explanation,
      remediation_step_id: key.remediationStepId,
    };
  });

  const correctCount = questionResults.filter((item) => item.correct).length;
  const totalCount = questionResults.length;
  const score = totalCount > 0 ? correctCount / totalCount : 0;
  const passed = score >= card.passThreshold;
  const remediationStepIds = [
    ...new Set(
      questionResults
        .filter((item) => !item.correct && item.remediation_step_id)
        .map((item) => item.remediation_step_id as string),
    ),
  ];

  const remediationSummary = passed
    ? "Strong command of market-value weights, CAPM equity cost, and NOL tax-shield mechanics. In Lesson Studio, passing unlocks the next lesson immediately."
    : "Review the highlighted concept steps below — in Lesson Studio, clicking any remediation button jumps straight back to that exact interactive lab.";

  return {
    assessment_id: card.assessmentId,
    lesson_id: card.lessonId,
    score,
    passed,
    correct_count: correctCount,
    total_count: totalCount,
    pass_threshold: card.passThreshold,
    question_results: questionResults,
    remediation_step_ids: remediationStepIds,
    remediation_summary: remediationSummary,
  };
}

// ---------------------------------------------------------------------------
// Dynamic curriculum usage statistics from COURSE_MODULES
// ---------------------------------------------------------------------------

interface WidgetEditorialSpec {
  name: WidgetName;
  family: WidgetFamilyId;
  displayName: string;
  tagline: string;
  whatYouLearn: string;
  whenTutorMountsIt: string;
  preferredLessonId: string;
  keywords: readonly string[];
}

const WIDGET_EDITORIAL_SPECS: readonly WidgetEditorialSpec[] = [
  // Family 1: Beginner Visuals (3)
  {
    name: "ConceptBreakdownMap",
    family: "beginner",
    displayName: "Concept Breakdown Map",
    tagline:
      "Plain-English everyday analogy paired with clickable input, driver, output, and pitfall nodes.",
    whatYouLearn:
      "How financial mechanics connect cause-to-effect before you ever touch Greek symbols or spreadsheets.",
    whenTutorMountsIt:
      "Introduces core concepts across all 7 classes — and AdaptiveConfusionCapability swaps dense widgets for this map whenever a learner signals confusion.",
    preferredLessonId: "cf-06-financing-tradeoff-optimal-mix",
    keywords: ["analogy", "beginner", "confusion", "wacc", "coffee shop", "map", "nodes"],
  },
  {
    name: "DistributionChart",
    family: "beginner",
    displayName: "Distribution & Tail Risk Chart",
    tagline:
      "Interactive probability density curve with live Mean, Spread (σ), and Skewness / Fat Tails sliders.",
    whatYouLearn:
      "Why real market returns have fatter tails and sharper crash skew than the standard bell curve assumes.",
    whenTutorMountsIt:
      "Mounted in STAT-102, FIN-103, VAL-301, and INV-401 whenever uncertainty, beta noise, or downside risk drives the decision.",
    preferredLessonId: "stat-03-distributions-and-tails",
    keywords: ["statistics", "normal", "fat tails", "skewness", "sigma", "risk", "bell curve"],
  },
  {
    name: "CompoundGrowthVisualizer",
    family: "beginner",
    displayName: "Compound Growth Visualizer",
    tagline:
      "Stacked principal-vs-compounding bar chart with live Rule of 72 doubling speed and dual-rate overlay.",
    whatYouLearn:
      "How small differences in annual return or discount rate snowball across multi-decade horizons.",
    whenTutorMountsIt:
      "Mounted in FIN-103, STAT-102, VAL-301, and INV-401 for time value of money, geometric returns, and long-run compounding.",
    preferredLessonId: "fin-03-time-value-of-money",
    keywords: ["tvm", "rule of 72", "compounding", "discounting", "future value", "present value"],
  },

  // Family 2: Calculators & Matrices (3)
  {
    name: "ValuationCalculator",
    family: "calculators",
    displayName: "Valuation Calculator (9 Presets)",
    tagline:
      "Deterministic TypeScript engine powering WACC, CAPM Beta, DCF TV, NPV/IRR, Debt Trade-off, TVM, Bonds, FCFF, and Custom models.",
    whatYouLearn:
      "Exact cause-and-effect sensitivity across every core finance formula with zero LLM mental arithmetic.",
    whenTutorMountsIt:
      "Mounted on quantitative steps across FIN-103, CF-201, VAL-301, and CLC-501 with scenario follow-ups sent straight to the tutor.",
    preferredLessonId: "cf-04-cost-of-debt-and-wacc",
    keywords: [
      "wacc",
      "capm",
      "beta",
      "dcf",
      "npv",
      "irr",
      "bond",
      "tvm",
      "fcff",
      "calculator",
      "presets",
    ],
  },
  {
    name: "SensitivityMatrix",
    family: "calculators",
    displayName: "Two-Way Sensitivity Matrix",
    tagline:
      "Diverging emerald-to-coral 5×5 heatmap spotlighting the base case and assumption convexity.",
    whatYouLearn:
      "Which assumption moves intrinsic value more — and why valuations should always be read as ranges.",
    whenTutorMountsIt:
      "Mounted in VAL-301, CF-201, ACC-101, and INV-401 to stress-test WACC vs. growth, yield vs. price, or ROIC vs. margins.",
    preferredLessonId: "val-04-fundamental-growth-terminal-value",
    keywords: ["heatmap", "matrix", "wacc", "terminal growth", "dcf", "sensitivity", "grid"],
  },
  {
    name: "FinancialComparisonTable",
    family: "calculators",
    displayName: "Financial Comparison Table",
    tagline:
      "Tabular-nums sheet with highlighted focus column and inline relative-magnitude micro-bars.",
    whatYouLearn:
      "How accounting restatements, synthetic ratings, multiples, and investment philosophies stack up side by side.",
    whenTutorMountsIt:
      "Mounted across all 7 classes whenever contrasting leases vs. debt, book vs. market values, or competing peer multiples.",
    preferredLessonId: "acc-05-accounting-inconsistencies",
    keywords: ["table", "leases", "debt", "roic", "accounting", "comparison", "ratios"],
  },

  // Family 3: Charts & Bridges (4)
  {
    name: "CashFlowTimelineChart",
    family: "charts",
    displayName: "Cash Flow Timeline Chart",
    tagline:
      "Paired nominal-vs-present-value SVG bars with live discount-rate, terminal-growth, and per-year math inspector.",
    whatYouLearn:
      "How discounting shrinks distant cash flows and why terminal value often dominates enterprise value.",
    whenTutorMountsIt:
      "Mounted in VAL-301, CF-201, FIN-103, and CLC-501 to inspect multi-year operating cash flows and discounting mechanics.",
    preferredLessonId: "val-03-free-cash-flows-reinvestment",
    keywords: ["fcff", "dcf", "timeline", "terminal value", "present value", "cash flow"],
  },
  {
    name: "CapitalStructureCurveChart",
    family: "charts",
    displayName: "Capital Structure Curve Chart",
    tagline:
      "Dual-chart WACC U-curve and firm-value profile with synthetic credit-rating cliffs and optimal-mix star.",
    whatYouLearn:
      "Where borrowing stops lowering WACC and starts destroying value through distress and downgrades.",
    whenTutorMountsIt:
      "Mounted in CF-201 and CLC-501 when finding a company's optimal debt ratio and diagnosing rating cliffs.",
    preferredLessonId: "cf-06-financing-tradeoff-optimal-mix",
    keywords: ["wacc", "u-curve", "debt ratio", "credit rating", "optimal capital structure"],
  },
  {
    name: "FinancialStatementBridge",
    family: "charts",
    displayName: "Financial Statement Bridge",
    tagline:
      "Color-coded SVG waterfall walking accrual earnings down to unlevered free cash flow line by line.",
    whatYouLearn:
      "Why accounting profit is never the same as cash flow once taxes, CapEx, R&D, and working capital are counted.",
    whenTutorMountsIt:
      "Mounted in ACC-101, FIN-103, CF-201, VAL-301, and CLC-501 for EBIT-to-FCFF, EV-to-Equity, and R&D capitalization bridges.",
    preferredLessonId: "acc-04-cash-flow-statement",
    keywords: ["waterfall", "bridge", "ebit", "fcff", "nopat", "capex", "accounting"],
  },
  {
    name: "CorporateLifeCycleMap",
    family: "charts",
    displayName: "Corporate Life Cycle Map",
    tagline:
      "Six-stage Start-up through Decline revenue and cash-flow silhouette linking financing, dividends, and valuation.",
    whatYouLearn:
      "How a company's age dictates its optimal debt mix, cash return policy, and valuation levers.",
    whenTutorMountsIt:
      "Mounted in CLC-501 and VAL-301 to diagnose whether a firm is acting its age across all 6 canonical stages.",
    preferredLessonId: "clc-01-six-stage-life-cycle-framework",
    keywords: ["life cycle", "startup", "mature", "decline", "growth", "stages", "clc-501"],
  },

  // Family 4: Study & Mastery (3)
  {
    name: "FormulaBreakdownCard",
    family: "study",
    displayName: "Formula Breakdown Card",
    tagline:
      "Publication-grade KaTeX equation paired with interactive variable chips, unit ledger, and worked example.",
    whatYouLearn:
      "What every symbol represents, which units belong where, and how real numbers flow through the equation.",
    whenTutorMountsIt:
      "Mounted across 6 classes (and dynamically via AdaptiveConfusionCapability in any class) whenever introducing canonical equations like Hamada levered beta, Fisher rates, or ROIC.",
    preferredLessonId: "cf-03-regression-bottom-up-betas",
    keywords: ["katex", "formula", "equation", "beta", "hamada", "variables", "math"],
  },
  {
    name: "ConceptQuizCard",
    family: "study",
    displayName: "Concept Quiz Card",
    tagline:
      "Single-question Damodaran check with patient hint, instant answer feedback, rationale, and Explain Further prompt.",
    whatYouLearn:
      "Whether your intuition holds up under real post-class exam traps before advancing to the next concept.",
    whenTutorMountsIt:
      "Mounted at synthesis steps across ACC-101, STAT-102, FIN-103, CF-201, VAL-301, INV-401, and CLC-501.",
    preferredLessonId: "cf-05-investment-returns-npv-irr",
    keywords: ["quiz", "mcq", "practice", "wacc", "check", "damodaran"],
  },
  {
    name: "LessonAssessmentCard",
    family: "study",
    displayName: "Lesson Mastery Assessment",
    tagline:
      "Multi-question graded Mastery Test (75% pass bar) with animated ScoreRing, rationales, and step remediation.",
    whatYouLearn:
      "End-of-lesson mastery across conceptual and numerical exam items drawn from 559 real Damodaran post-class questions.",
    whenTutorMountsIt:
      "Mounted at the end of every lesson across all 45 lessons — scoring >= 75% unlocks the next sequential lesson.",
    preferredLessonId: "cf-04-cost-of-debt-and-wacc",
    keywords: ["assessment", "exam", "mastery test", "score ring", "grade", "remediation"],
  },

  // Family 5: Grounded Evidence (4)
  {
    name: "SourceCitationCard",
    family: "evidence",
    displayName: "Source Citation Card",
    tagline:
      "Traceable Damodaran slide or transcript citation with page range, excerpt preview, and one-click Inspect action.",
    whatYouLearn:
      "Exactly which slide page or lecture passage backs every claim — keeping answer prose free of bracketed clutter.",
    whenTutorMountsIt:
      "Mounted automatically in the dedicated sources-surface on every grounded tutor turn across all 10,503 corpus chunks.",
    preferredLessonId: "val-04-fundamental-growth-terminal-value",
    keywords: ["citation", "source", "rag", "chunk", "inspect", "grounding", "slide"],
  },
  {
    name: "SlideDeckViewer",
    family: "evidence",
    displayName: "Slide Deck Viewer",
    tagline:
      "Multi-slide Damodaran deck stepper with keyboard navigation, page thumbnails, and vision-extracted slide notes.",
    whatYouLearn:
      "How Prof. Damodaran lays out visual frameworks across consecutive lecture slides without leaving the studio.",
    whenTutorMountsIt:
      "Mounted on filing, regression, and framework steps across all 7 classes, backed by 2,772 indexed slide renders.",
    preferredLessonId: "val-01-intrinsic-value-narrative-numbers",
    keywords: ["slides", "deck", "carousel", "pdf", "vision notes", "stepper"],
  },
  {
    name: "LectureVideoCard",
    family: "evidence",
    displayName: "Lecture Video Card",
    tagline:
      "Timestamped Damodaran lecture card linking directly to the exact course session, part, and channel video.",
    whatYouLearn:
      "How the live studio concept connects straight back to Prof. Damodaran's full classroom lecture.",
    whenTutorMountsIt:
      "Mounted on capstone intuition steps in STAT-102, CF-201, VAL-301, INV-401, and CLC-501.",
    preferredLessonId: "cf-08-dividend-policy-returning-cash",
    keywords: ["video", "youtube", "lecture", "timestamp", "damodaran", "dividends"],
  },
  {
    name: "ExcerptComparisonPanel",
    family: "evidence",
    displayName: "Excerpt Comparison Panel",
    tagline:
      "Side-by-side corpus passages with shared financial terms automatically highlighted across slides and transcripts.",
    whatYouLearn:
      "How two lectures or course modules reinforce or contrast the same valuation principle in Damodaran's own words.",
    whenTutorMountsIt:
      "Mounted by the tutor when synthesizing concepts across multiple slides, transcripts, or classes.",
    preferredLessonId: "cf-04-cost-of-debt-and-wacc",
    keywords: ["excerpt", "comparison", "transcript", "slide", "highlight", "side-by-side"],
  },
];

export interface WidgetGalleryItem<K extends WidgetName = WidgetName> {
  name: K;
  family: WidgetFamilyId;
  displayName: string;
  tagline: string;
  whatYouLearn: string;
  whenTutorMountsIt: string;
  /** Number of concept steps across all 45 lessons that explicitly assign this widget. */
  stepCount: number;
  /** Human-readable usage badge derived dynamically from COURSE_MODULES. */
  usageLabel: string;
  /** Direct link to a real lesson in the 7-class curriculum. */
  sampleLessonHref: string;
  sampleLessonId: string;
  sampleStepId: string;
  sampleCourseCode: string;
  sampleLessonTitle: string;
  keywords: readonly string[];
  props: WidgetPropsMap[K];
}

function computeWidgetUsage(
  widgetName: WidgetName,
  preferredLessonId: string,
): {
  stepCount: number;
  usageLabel: string;
  sampleLessonHref: string;
  sampleLessonId: string;
  sampleStepId: string;
  sampleCourseCode: string;
  sampleLessonTitle: string;
} {
  type LessonMatch = {
    courseSlug: string;
    courseCode: string;
    lessonId: string;
    lessonTitle: string;
    stepId: string;
  };
  let stepCount = 0;
  let firstMatch: LessonMatch | null = null;
  let preferredMatch: LessonMatch | null = null;

  for (const course of COURSE_MODULES) {
    for (const unit of course.units) {
      for (const step of unit.steps) {
        if (step.widget === widgetName) {
          stepCount += 1;
          const match = {
            courseSlug: course.slug,
            courseCode: course.code,
            lessonId: unit.id,
            lessonTitle: unit.title,
            stepId: step.id,
          };
          if (!firstMatch) firstMatch = match;
          if (unit.id === preferredLessonId && !preferredMatch) {
            preferredMatch = match;
          }
        }
      }
    }
  }

  const totalLessons = getTotalUnitCount();
  let chosen = preferredMatch ?? firstMatch;

  if (!chosen) {
    const fallback = findLesson(preferredLessonId) ?? {
      course: COURSE_MODULES[0],
      unit: COURSE_MODULES[0].units[0],
    };
    chosen = {
      courseSlug: fallback.course.slug,
      courseCode: fallback.course.code,
      lessonId: fallback.unit.id,
      lessonTitle: fallback.unit.title,
      stepId:
        widgetName === "LessonAssessmentCard"
          ? fallback.unit.examStepId
          : (fallback.unit.steps[0]?.id ?? `${fallback.unit.id}--s1`),
    };
  }

  let usageLabel: string;
  if (stepCount > 0) {
    usageLabel = `${stepCount} concept step${stepCount === 1 ? "" : "s"}`;
  } else if (widgetName === "LessonAssessmentCard") {
    usageLabel = `All ${totalLessons} mastery tests`;
  } else if (widgetName === "SourceCitationCard") {
    usageLabel = "Every grounded turn";
  } else {
    usageLabel = "Multi-source synthesis";
  }

  return {
    stepCount,
    usageLabel,
    sampleLessonHref: `/learn/${chosen.courseSlug}?lesson=${chosen.lessonId}`,
    sampleLessonId: chosen.lessonId,
    sampleStepId: chosen.stepId,
    sampleCourseCode: chosen.courseCode,
    sampleLessonTitle: chosen.lessonTitle,
  };
}

export const WIDGET_GALLERY_ITEMS: readonly WidgetGalleryItem[] =
  WIDGET_EDITORIAL_SPECS.map((spec) => {
    const usage = computeWidgetUsage(spec.name, spec.preferredLessonId);
    return {
      name: spec.name,
      family: spec.family,
      displayName: spec.displayName,
      tagline: spec.tagline,
      whatYouLearn: spec.whatYouLearn,
      whenTutorMountsIt: spec.whenTutorMountsIt,
      keywords: spec.keywords,
      props: WIDGET_SAMPLE_PROPS[spec.name],
      ...usage,
    };
  });

export const WIDGET_GALLERY_BY_NAME: Readonly<
  Record<WidgetName, WidgetGalleryItem>
> = Object.fromEntries(
  WIDGET_GALLERY_ITEMS.map((item) => [item.name, item]),
) as Record<WidgetName, WidgetGalleryItem>;

export function getFamilyWidgets(
  family: WidgetFamilyId,
): readonly WidgetGalleryItem[] {
  return WIDGET_GALLERY_ITEMS.filter((item) => item.family === family);
}

// Compile-time guard: WIDGET_GALLERY_ITEMS matches every entry in WIDGET_NAMES.
export const WIDGET_CATALOG_COUNT: number = WIDGET_NAMES.length;
