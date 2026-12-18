// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.

import { z } from "zod";

/** Deterministic reconciled snapshot for the clinic month under paid vs. unpaid invoice timing. */
export interface ClinicInvoiceSnapshot {
  paid: boolean;
  profit: number;
  ending_cash: number;
  customer_owes: number;
  equipment_bought: number;
  total_assets: number;
  owner_equity: number;
}

/** One reported line item in a company filing, authored from real SEC filings. */
export interface StatementLineItem {
  key: string;
  label: string;
  values: Array<number | null>;
  role: "header" | "line" | "subtotal" | "total";
  indent: number;
  plain_meaning: string;
  flows_to: string[];
}

/** One financial statement table (income statement, balance sheet, or cash flow) across periods. */
export interface FinancialStatementTable {
  id: "income_statement" | "balance_sheet" | "cash_flow";
  label: string;
  periods: string[];
  rows: StatementLineItem[];
}

/** Verified three-statement extract for a real public company from SEC filings. */
export interface CompanyFiling {
  company_id: string;
  name: string;
  ticker: string;
  filing_label: string;
  unit_label: string;
  currency: string;
  statements: FinancialStatementTable[];
}

/** Structured state snapshot captured whenever the learner explores a statement or cross-link. */
export interface StatementExplorerSnapshot {
  company_id: string;
  statement_id: "income_statement" | "balance_sheet" | "cash_flow";
  selected_row_key: string | null;
  linked_targets: string[];
}

/** One valid destination bucket inside a financial statement. */
export interface SorterBucketOption {
  bucket_id: string;
  statement: "income_statement" | "balance_sheet" | "cash_flow";
  label: string;
  short_hint: string;
}

/** One unfamiliar real-company line item for the learner to place with explanation. */
export interface SorterLineCard {
  item_id: string;
  label: string;
  company_context: string;
  amount_label: string;
  correct_statement: "income_statement" | "balance_sheet" | "cash_flow";
  correct_bucket_id: string;
  why_here: string;
  common_trap: string;
}

/** Deterministic placement feedback captured on every classification attempt. */
export interface StatementSorterSnapshot {
  item_id: string;
  chosen_bucket_id: string | null;
  is_correct: boolean;
  correct_count: number;
  placed_count: number;
  total_count: number;
}

/** One quarter showing side-by-side accrual profit and cash flow for identical business events. */
export interface AccrualPeriodRecord {
  period_id: string;
  label: string;
  headline: string;
  transactions: string[];
  accrual_revenue: number;
  accrual_expense: number;
  accrual_profit: number;
  cash_inflow: number;
  cash_outflow: number;
  net_cash_flow: number;
  ending_cash: number;
  ending_receivables: number;
  ending_deferred_revenue: number;
  gap_explanation: string;
  consequence_note: string;
}

/** Deterministic accrual-vs-cash timing bridge snapshot at the learner's selected period. */
export interface AccrualVsCashSnapshot {
  period_id: string;
  period_index: number;
  cumulative_mode: boolean;
  accrual_profit: number;
  net_cash_flow: number;
  timing_gap: number;
}

/** Deterministic present-value summary computed from the active timeline controls. */
export interface TimeValueLineSnapshot {
  discount_rate_pct: number;
  horizon_years: number;
  annual_cash_flow: number;
  nominal_total: number;
  present_value_total: number;
  discount_loss_pct: number;
  final_year_pv: number;
}

/** Deterministic bond price and rate-shock sensitivity snapshot. */
export interface BondBuilderSnapshot {
  face_value: number;
  coupon_rate_pct: number;
  maturity_years: number;
  yield_pct: number;
  annual_coupon: number;
  price: number;
  price_as_pct_of_par: number;
  pricing_status: "discount" | "par" | "premium";
  price_if_yield_up_1pct: number;
}

/** One sovereign market entry grounded in Damodaran Jan 2026 ratings and default spreads. */
export interface RiskFreeCountryOption {
  country: string;
  currency: string;
  moodys_rating: string;
  govt_bond_yield_pct: number;
  default_spread_pct: number;
  reasoning: string;
}

/** Deterministic risk-free rate decomposition emitted on every learner change. */
export interface RiskFreePickerSnapshot {
  country: string;
  currency: string;
  moodys_rating: string;
  govt_bond_yield_pct: number;
  default_spread_pct: number;
  clean_risk_free_rate_pct: number;
  deduct_default_spread: boolean;
}

/** One country's Damodaran January 2026 sovereign rating, CRP, total ERP, and statutory tax rate. */
export interface CountryRiskEntry {
  country: string;
  region: string;
  moodys_rating: string;
  default_spread_pct: number;
  country_risk_premium_pct: number;
  total_erp_pct: number;
  corporate_tax_rate_pct: number;
}

/** Deterministic ERP buildup snapshot reflecting selected market and revenue-exposure weight. */
export interface CountryRiskMapSnapshot {
  country: string;
  moodys_rating: string;
  mature_market_erp_pct: number;
  country_risk_premium_pct: number;
  revenue_exposure_pct: number;
  blended_erp_pct: number;
}

/** Provenance card explaining where one CAPM input comes from and how people misuse it. */
export interface CapmInputGuide {
  control: "risk_free_rate_pct" | "beta" | "equity_risk_premium_pct";
  label: string;
  where_it_comes_from: string;
  common_mistake: string;
}

/** Deterministic CAPM output emitted with every learner interaction. */
export interface CostOfEquitySnapshot {
  risk_free_rate_pct: number;
  beta: number;
  equity_risk_premium_pct: number;
  risk_premium_component_pct: number;
  cost_of_equity_pct: number;
}

/** Deterministic WACC breakdown returned with every learner slider adjustment. */
export interface WaccAssemblerSnapshot {
  cost_of_equity_pct: number;
  pre_tax_cost_of_debt_pct: number;
  after_tax_cost_of_debt_pct: number;
  equity_weight_pct: number;
  debt_weight_pct: number;
  wacc_pct: number;
  tax_shield_benefit_pct: number;
}

/** Deterministic FCFF bridge returned with every learner adjustment. */
export interface CashFlowWaterfallSnapshot {
  ebit: number;
  taxes_on_ebit: number;
  after_tax_ebit: number;
  net_reinvestment: number;
  fcff: number;
  fcff_margin_pct: number;
  reinvestment_rate_pct: number;
}

/** One real company or owner-operated practice preset for the interactive FCFF valuation model. */
export interface ValuationCompanyPreset {
  preset_id: string;
  company_name: string;
  ticker: string;
  filing_source: string;
  unit_label: string;
  share_unit_label: string;
  base_revenue: number;
  revenue_growth_yr1_5_pct: number;
  target_operating_margin_pct: number;
  tax_rate_pct: number;
  sales_to_capital_ratio: number;
  wacc_pct: number;
  terminal_growth_pct: number;
  terminal_roic_pct: number;
  excess_cash: number;
  debt: number;
  shares_outstanding: number;
  current_market_price: number;
}

/** Deterministic FCFF valuation summary emitted with every learner assumption edit. */
export interface ValuationModelSnapshot {
  valid_model: boolean;
  pv_explicit_fcff: number;
  pv_terminal_value: number;
  operating_value: number;
  equity_value: number;
  value_per_share: number;
  current_market_price: number;
  gap_to_price_pct: number;
  terminal_share_pct: number;
  valuation_status: "undervalued" | "fairly_valued" | "overvalued" | "invalid_terminal_growth";
}

/** Deterministic top-driver ranking and selected-driver swing returned on every user interaction. */
export interface SensitivityTornadoSnapshot {
  base_value_per_share: number;
  top_driver_key: string;
  top_driver_label: string;
  top_driver_swing_dollars: number;
  selected_driver_key: "wacc_pct" | "target_operating_margin_pct" | "revenue_growth_yr1_5_pct" | "terminal_growth_pct" | "sales_to_capital_ratio" | "tax_rate_pct";
  selected_low_value: number;
  selected_high_value: number;
  shock_scale: number;
}

/** One real comparable company with its observed multiples and companion fundamentals. */
export interface MultiplesPeerEntry {
  ticker: string;
  name: string;
  pe_ratio: number;
  ev_ebitda: number;
  expected_growth_pct: number;
  roic_pct: number;
  wacc_pct: number;
  payout_ratio_pct: number;
  story_note: string;
}

/** Deterministic peer comparison summary showing raw multiple vs. companion-adjusted verdict. */
export interface MultiplesComparatorSnapshot {
  metric: "pe" | "ev_ebitda";
  target_ticker: string;
  target_multiple: number;
  peer_median_multiple: number;
  peer_mean_multiple: number;
  target_peg_or_ev_adj: number;
  peer_median_adjusted: number;
  looks_cheap_raw: boolean;
  looks_cheap_adjusted: boolean;
}

/** One financial ratio tied explicitly to its numerator and denominator filing lines. */
export interface RatioTraceItem {
  ratio_key: "gross_margin_pct" | "operating_margin_pct" | "interest_coverage" | "debt_to_capital_pct" | "current_ratio";
  label: string;
  formula_text: string;
  numerator_label: string;
  numerator_statement: string;
  numerator_value: number;
  denominator_label: string;
  denominator_statement: string;
  denominator_value: number;
  is_percentage: boolean;
  unit_suffix: string;
  what_it_answers: string;
  danger_threshold: number;
  danger_when_below: boolean;
  danger_message: string;
}

/** Verified SEC filing ratios for one real company. */
export interface RatioCompanyProfile {
  company_id: string;
  name: string;
  ticker: string;
  filing_label: string;
  unit_label: string;
  ratios: RatioTraceItem[];
}

/** Deterministic ratio calculation and health signal returned on every learner action. */
export interface RatioDrilldownSnapshot {
  company_id: string;
  ratio_key: "gross_margin_pct" | "operating_margin_pct" | "interest_coverage" | "debt_to_capital_pct" | "current_ratio";
  base_value: number;
  stressed_value: number;
  stress_pct: number;
  in_danger_zone: boolean;
}

/** One directed prerequisite edge between two Concepts, highlighting cross-track weave links. */
export interface ConceptMapEdge {
  prerequisite_id: string;
  dependent_id: string;
  reason: string;
  cross_track: boolean;
}

/** One Concept node inside the ConceptMap DAG with live mastery, decay, and unlock state. */
export interface ConceptMapNode {
  concept_id: string;
  name: string;
  track_id: string;
  track_number: number;
  plain_definition: string;
  difficulty: number;
  level: "unseen" | "introduced" | "working" | "solid";
  status: "solid" | "working" | "introduced" | "frontier" | "locked";
  effective_confidence: number;
  decay_status: "unseen" | "fresh" | "aging" | "due";
  needs_resurfacing: boolean;
  evidence_count: number;
  introduced_in_session_id: string | null;
  unmet_prerequisite_ids: string[];
  is_current: boolean;
  is_callback: boolean;
}

/** One curriculum Track column displayed in ConceptMap. */
export interface ConceptMapTrack {
  track_id: string;
  number: number;
  title: string;
}

/** Typed output snapshot emitted when a learner explores or filters the ConceptMap. */
export interface ConceptMapSnapshot {
  selected_concept_id: string;
  selected_status: "solid" | "working" | "introduced" | "frontier" | "locked";
  selected_level: "unseen" | "introduced" | "working" | "solid";
  needs_resurfacing: boolean;
  prerequisite_count: number;
  dependent_count: number;
  visible_node_count: number;
  cross_track_only: boolean;
}

/** Props contract for ClinicInvoice — everyday opening exercise bridging profit, cash, and what the business owns. */
export interface ClinicInvoiceProps {
  title: string;
  explanation: string;
  business_label: string;
  opening_cash: number;
  cash_sales: number;
  billed_invoice: number;
  operating_expenses: number;
  equipment_purchase: number;
  initial_paid: boolean;
}

/** Typed interaction event emitted when the learner switches when the customer pays the invoice. */
export interface ClinicInvoiceEvent {
  control: "payment_timing";
  old_value: boolean;
  new_value: boolean;
  output_snapshot: ClinicInvoiceSnapshot;
}

/** Props contract for StatementExplorer, single source of truth for server mount validation and React rendering. */
export interface StatementExplorerProps {
  title: string;
  explanation: string;
  companies: CompanyFiling[];
  initial_company_id: string;
  initial_statement_id: "income_statement" | "balance_sheet" | "cash_flow";
  initial_row_key: string | null;
}

/** Typed user interaction event emitted by StatementExplorer back to the server and tutor. */
export interface StatementExplorerEvent {
  control: "company_select" | "statement_tab" | "row_select" | "follow_link";
  old_value: string | null;
  new_value: string;
  output_snapshot: StatementExplorerSnapshot;
}

/** Props contract for StatementSorter, single source of truth for mount validation and React rendering. */
export interface StatementSorterProps {
  title: string;
  explanation: string;
  buckets: SorterBucketOption[];
  items: SorterLineCard[];
  initial_placements: Record<string, string>;
}

/** Typed interaction event emitted when a learner places a line item or resets the sorter. */
export interface StatementSorterEvent {
  control: "place_item" | "reset";
  old_value: string | null;
  new_value: string;
  output_snapshot: StatementSorterSnapshot;
}

/** Props contract for AccrualVsCash, single source of truth for mount validation and React rendering. */
export interface AccrualVsCashProps {
  title: string;
  explanation: string;
  business_label: string;
  unit_label: string;
  periods: AccrualPeriodRecord[];
  initial_period_index: number;
}

/** Typed interaction event emitted when the learner steps through periods or toggles cumulative view. */
export interface AccrualVsCashEvent {
  control: "step_period" | "toggle_cumulative";
  old_value: number | boolean;
  new_value: number | boolean;
  output_snapshot: AccrualVsCashSnapshot;
}

/** Props contract for TimeValueLine, single source of truth for discounting timeline widgets. */
export interface TimeValueLineProps {
  title: string;
  explanation: string;
  scenario_label: string;
  currency_symbol: string;
  unit_label: string;
  annual_cash_flow: number;
  discount_rate_pct: number;
  horizon_years: number;
  min_rate_pct: number;
  max_rate_pct: number;
  min_horizon_years: number;
  max_horizon_years: number;
}

/** Typed control-change event emitted when a learner drags discount rate, horizon, or cash flow. */
export interface TimeValueLineEvent {
  control: "discount_rate_pct" | "horizon_years" | "annual_cash_flow";
  old_value: number;
  new_value: number;
  output_snapshot: TimeValueLineSnapshot;
}

/** Props contract for BondBuilder, single source of truth for interactive bond pricing. */
export interface BondBuilderProps {
  title: string;
  explanation: string;
  issuer_label: string;
  currency_symbol: string;
  face_value: number;
  coupon_rate_pct: number;
  maturity_years: number;
  yield_pct: number;
}

/** Typed control-change event emitted when a learner edits bond terms or market yield. */
export interface BondBuilderEvent {
  control: "face_value" | "coupon_rate_pct" | "maturity_years" | "yield_pct";
  old_value: number;
  new_value: number;
  output_snapshot: BondBuilderSnapshot;
}

/** Props contract for RiskFreePicker, single source of truth for mount validation and React rendering. */
export interface RiskFreePickerProps {
  title: string;
  explanation: string;
  as_of: string;
  countries: RiskFreeCountryOption[];
  initial_country: string;
  deduct_default_spread: boolean;
}

/** Typed interaction event emitted when a learner switches country, tweaks yield, or toggles spread deduction. */
export interface RiskFreePickerEvent {
  control: "country_select" | "govt_bond_yield_pct" | "deduct_default_spread";
  old_value: string | number | boolean;
  new_value: string | number | boolean;
  output_snapshot: RiskFreePickerSnapshot;
}

/** Props contract for CountryRiskMap, single source of truth for mount validation and React rendering. */
export interface CountryRiskMapProps {
  title: string;
  explanation: string;
  as_of: string;
  mature_market_erp_pct: number;
  countries: CountryRiskEntry[];
  initial_country: string;
  initial_revenue_exposure_pct: number;
}

/** Typed event emitted when a learner picks a country or shifts operating revenue exposure. */
export interface CountryRiskMapEvent {
  control: "country_select" | "revenue_exposure_pct";
  old_value: string | number;
  new_value: string | number;
  output_snapshot: CountryRiskMapSnapshot;
}

/** Props contract for CostOfEquityBuilder, single source of truth for mount validation and React rendering. */
export interface CostOfEquityBuilderProps {
  title: string;
  explanation: string;
  company_label: string;
  risk_free_rate_pct: number;
  beta: number;
  equity_risk_premium_pct: number;
  guides: CapmInputGuide[];
}

/** Typed event emitted when a learner adjusts Rf, beta, or ERP or opens a source guide. */
export interface CostOfEquityBuilderEvent {
  control: "risk_free_rate_pct" | "beta" | "equity_risk_premium_pct" | "inspect_guide";
  old_value: number | string;
  new_value: number | string;
  output_snapshot: CostOfEquitySnapshot;
}

/** Props contract for WaccAssembler, single source of truth for interactive WACC assembly. */
export interface WaccAssemblerProps {
  title: string;
  explanation: string;
  company_label: string;
  risk_free_rate_pct: number;
  beta: number;
  equity_risk_premium_pct: number;
  pre_tax_cost_of_debt_pct: number;
  tax_rate_pct: number;
  debt_weight_pct: number;
}

/** Typed control-change event emitted when a learner adjusts capital cost inputs or leverage weights. */
export interface WaccAssemblerEvent {
  control: "risk_free_rate_pct" | "beta" | "equity_risk_premium_pct" | "pre_tax_cost_of_debt_pct" | "tax_rate_pct" | "debt_weight_pct";
  old_value: number;
  new_value: number;
  output_snapshot: WaccAssemblerSnapshot;
}

/** Props contract for CashFlowWaterfall, single source of truth for mount validation and React rendering. */
export interface CashFlowWaterfallProps {
  title: string;
  explanation: string;
  company_label: string;
  unit_label: string;
  revenue: number;
  operating_margin_pct: number;
  tax_rate_pct: number;
  da_pct_of_revenue: number;
  capex_pct_of_revenue: number;
  wc_change_pct_of_revenue: number;
}

/** Typed event emitted when a learner adjusts any step in the Revenue -> FCFF waterfall. */
export interface CashFlowWaterfallEvent {
  control: "revenue" | "operating_margin_pct" | "tax_rate_pct" | "da_pct_of_revenue" | "capex_pct_of_revenue" | "wc_change_pct_of_revenue";
  old_value: number;
  new_value: number;
  output_snapshot: CashFlowWaterfallSnapshot;
}

/** Props contract for ValuationModel, the spreadsheet-equivalent FCFF engine (§6.3). */
export interface ValuationModelProps {
  title: string;
  explanation: string;
  currency_symbol: string;
  unit_label: string;
  share_unit_label: string;
  risk_free_rate_reference_pct: number;
  active_preset_id: string;
  company_name: string;
  ticker: string;
  filing_source: string;
  base_revenue: number;
  revenue_growth_yr1_5_pct: number;
  target_operating_margin_pct: number;
  tax_rate_pct: number;
  sales_to_capital_ratio: number;
  wacc_pct: number;
  terminal_growth_pct: number;
  terminal_roic_pct: number;
  excess_cash: number;
  debt: number;
  shares_outstanding: number;
  current_market_price: number;
  presets: ValuationCompanyPreset[];
}

/** Typed interaction event emitted whenever a learner changes a ValuationModel assumption or preset. */
export interface ValuationModelEvent {
  control: "preset_id" | "revenue_growth_yr1_5_pct" | "target_operating_margin_pct" | "tax_rate_pct" | "sales_to_capital_ratio" | "wacc_pct" | "terminal_growth_pct" | "terminal_roic_pct" | "excess_cash" | "debt";
  old_value: string | number;
  new_value: string | number;
  output_snapshot: ValuationModelSnapshot;
}

/** Props contract for SensitivityTornado, single source of truth for mount validation and React rendering. */
export interface SensitivityTornadoProps {
  title: string;
  explanation: string;
  company_label: string;
  currency_symbol: string;
  share_unit_label: string;
  base_revenue: number;
  revenue_growth_yr1_5_pct: number;
  target_operating_margin_pct: number;
  tax_rate_pct: number;
  sales_to_capital_ratio: number;
  wacc_pct: number;
  terminal_growth_pct: number;
  terminal_roic_pct: number;
  excess_cash: number;
  debt: number;
  shares_outstanding: number;
  current_market_price: number;
  shock_scale: number;
  selected_driver: "wacc_pct" | "target_operating_margin_pct" | "revenue_growth_yr1_5_pct" | "terminal_growth_pct" | "sales_to_capital_ratio" | "tax_rate_pct";
}

/** Typed interaction event emitted when a learner inspects a value driver or scales uncertainty shocks. */
export interface SensitivityTornadoEvent {
  control: "select_driver" | "shock_scale" | "what_if_delta";
  old_value: string | number;
  new_value: string | number;
  output_snapshot: SensitivityTornadoSnapshot;
}

/** Props contract for MultiplesComparator, single source of truth for mount validation and React rendering. */
export interface MultiplesComparatorProps {
  title: string;
  explanation: string;
  sector_label: string;
  as_of: string;
  initial_metric: "pe" | "ev_ebitda";
  initial_target_ticker: string;
  adjust_for_fundamentals: boolean;
  target_growth_override_pct: number;
  target_wacc_override_pct: number;
  peers: MultiplesPeerEntry[];
}

/** Typed interaction event emitted when a learner switches metric, peer, or fundamental adjustments. */
export interface MultiplesComparatorEvent {
  control: "metric_toggle" | "target_ticker" | "adjust_for_fundamentals" | "target_growth_override_pct" | "target_wacc_override_pct";
  old_value: string | number | boolean;
  new_value: string | number | boolean;
  output_snapshot: MultiplesComparatorSnapshot;
}

/** Props contract for RatioDrilldown, single source of truth for mount validation and React rendering. */
export interface RatioDrilldownProps {
  title: string;
  explanation: string;
  companies: RatioCompanyProfile[];
  initial_company_id: string;
  initial_ratio_key: "gross_margin_pct" | "operating_margin_pct" | "interest_coverage" | "debt_to_capital_pct" | "current_ratio";
  initial_stress_pct: number;
}

/** Typed interaction event emitted when a learner switches company, picks a ratio, or stresses the numerator. */
export interface RatioDrilldownEvent {
  control: "company_select" | "ratio_select" | "numerator_stress_pct";
  old_value: string | number;
  new_value: string | number;
  output_snapshot: RatioDrilldownSnapshot;
}

/** Validated props contract for the ConceptMap widget. */
export interface ConceptMapProps {
  title: string;
  explanation: string;
  tracks: ConceptMapTrack[];
  nodes: ConceptMapNode[];
  edges: ConceptMapEdge[];
  selected_concept_id: string;
  current_concept_id: string | null;
  highlight_cross_track_only: boolean;
}

/** Typed learner interaction event emitted by ConceptMap (§6.5). */
export interface ConceptMapEvent {
  control: "select_concept" | "track_filter" | "status_filter" | "toggle_cross_track_only";
  old_value: string | boolean;
  new_value: string | boolean;
  output_snapshot: ConceptMapSnapshot;
}

export type RegisteredWidgetName = "ClinicInvoice" | "StatementExplorer" | "StatementSorter" | "AccrualVsCash" | "TimeValueLine" | "BondBuilder" | "RiskFreePicker" | "CountryRiskMap" | "CostOfEquityBuilder" | "WaccAssembler" | "CashFlowWaterfall" | "ValuationModel" | "SensitivityTornado" | "MultiplesComparator" | "RatioDrilldown" | "ConceptMap";

export const REGISTERED_WIDGET_NAMES: readonly RegisteredWidgetName[] = ["ClinicInvoice", "StatementExplorer", "StatementSorter", "AccrualVsCash", "TimeValueLine", "BondBuilder", "RiskFreePicker", "CountryRiskMap", "CostOfEquityBuilder", "WaccAssembler", "CashFlowWaterfall", "ValuationModel", "SensitivityTornado", "MultiplesComparator", "RatioDrilldown", "ConceptMap"] as const;

export interface WidgetPropsMap {
  ClinicInvoice: ClinicInvoiceProps;
  StatementExplorer: StatementExplorerProps;
  StatementSorter: StatementSorterProps;
  AccrualVsCash: AccrualVsCashProps;
  TimeValueLine: TimeValueLineProps;
  BondBuilder: BondBuilderProps;
  RiskFreePicker: RiskFreePickerProps;
  CountryRiskMap: CountryRiskMapProps;
  CostOfEquityBuilder: CostOfEquityBuilderProps;
  WaccAssembler: WaccAssemblerProps;
  CashFlowWaterfall: CashFlowWaterfallProps;
  ValuationModel: ValuationModelProps;
  SensitivityTornado: SensitivityTornadoProps;
  MultiplesComparator: MultiplesComparatorProps;
  RatioDrilldown: RatioDrilldownProps;
  ConceptMap: ConceptMapProps;
}

export interface WidgetEventMap {
  ClinicInvoice: ClinicInvoiceEvent;
  StatementExplorer: StatementExplorerEvent;
  StatementSorter: StatementSorterEvent;
  AccrualVsCash: AccrualVsCashEvent;
  TimeValueLine: TimeValueLineEvent;
  BondBuilder: BondBuilderEvent;
  RiskFreePicker: RiskFreePickerEvent;
  CountryRiskMap: CountryRiskMapEvent;
  CostOfEquityBuilder: CostOfEquityBuilderEvent;
  WaccAssembler: WaccAssemblerEvent;
  CashFlowWaterfall: CashFlowWaterfallEvent;
  ValuationModel: ValuationModelEvent;
  SensitivityTornado: SensitivityTornadoEvent;
  MultiplesComparator: MultiplesComparatorEvent;
  RatioDrilldown: RatioDrilldownEvent;
  ConceptMap: ConceptMapEvent;
}

export type AnyWidgetEvent = ClinicInvoiceEvent | StatementExplorerEvent | StatementSorterEvent | AccrualVsCashEvent | TimeValueLineEvent | BondBuilderEvent | RiskFreePickerEvent | CountryRiskMapEvent | CostOfEquityBuilderEvent | WaccAssemblerEvent | CashFlowWaterfallEvent | ValuationModelEvent | SensitivityTornadoEvent | MultiplesComparatorEvent | RatioDrilldownEvent | ConceptMapEvent;

export interface WidgetComponentProps<K extends RegisteredWidgetName> {
  props: WidgetPropsMap[K];
  interactive: boolean;
  reportEvents: boolean;
  onWidgetEvent?: (event: WidgetEventMap[K]) => void;
}

const StatementLineItemSchema = z.object({
  key: z.string().min(1),
  label: z.string().min(1),
  values: z.array(z.number().nullable()).min(1),
  role: z.enum(["header", "line", "subtotal", "total"]),
  indent: z.number().int().min(0).max(3).default(0),
  plain_meaning: z.string().min(1),
  flows_to: z.array(z.string()).default([]),
}).strict();

const FinancialStatementTableSchema = z.object({
  id: z.enum(["income_statement", "balance_sheet", "cash_flow"]),
  label: z.string().min(1),
  periods: z.array(z.string()).min(1),
  rows: z.array(StatementLineItemSchema).min(1),
}).strict();

const CompanyFilingSchema = z.object({
  company_id: z.string().min(1),
  name: z.string().min(1),
  ticker: z.string().min(1),
  filing_label: z.string().min(1),
  unit_label: z.string().min(1),
  currency: z.string().min(1),
  statements: z.array(FinancialStatementTableSchema).min(3).max(3),
}).strict();

const SorterBucketOptionSchema = z.object({
  bucket_id: z.string().min(1),
  statement: z.enum(["income_statement", "balance_sheet", "cash_flow"]),
  label: z.string().min(1),
  short_hint: z.string().min(1),
}).strict();

const SorterLineCardSchema = z.object({
  item_id: z.string().min(1),
  label: z.string().min(1),
  company_context: z.string().min(1),
  amount_label: z.string().min(1),
  correct_statement: z.enum(["income_statement", "balance_sheet", "cash_flow"]),
  correct_bucket_id: z.string().min(1),
  why_here: z.string().min(1),
  common_trap: z.string().min(1),
}).strict();

const AccrualPeriodRecordSchema = z.object({
  period_id: z.string().min(1),
  label: z.string().min(1),
  headline: z.string().min(1),
  transactions: z.array(z.string()).min(1),
  accrual_revenue: z.number(),
  accrual_expense: z.number(),
  accrual_profit: z.number(),
  cash_inflow: z.number(),
  cash_outflow: z.number(),
  net_cash_flow: z.number(),
  ending_cash: z.number(),
  ending_receivables: z.number(),
  ending_deferred_revenue: z.number(),
  gap_explanation: z.string().min(1),
  consequence_note: z.string().min(1),
}).strict();

const RiskFreeCountryOptionSchema = z.object({
  country: z.string().min(1),
  currency: z.string().min(3).max(3),
  moodys_rating: z.string().min(1),
  govt_bond_yield_pct: z.number().min(0.0).max(50.0),
  default_spread_pct: z.number().min(0.0).max(25.0),
  reasoning: z.string().min(1),
}).strict();

const CountryRiskEntrySchema = z.object({
  country: z.string().min(1),
  region: z.string().min(1),
  moodys_rating: z.string().min(1),
  default_spread_pct: z.number().min(0.0),
  country_risk_premium_pct: z.number().min(0.0),
  total_erp_pct: z.number().min(0.0),
  corporate_tax_rate_pct: z.number().min(0.0).max(60.0),
}).strict();

const CapmInputGuideSchema = z.object({
  control: z.enum(["risk_free_rate_pct", "beta", "equity_risk_premium_pct"]),
  label: z.string().min(1),
  where_it_comes_from: z.string().min(1),
  common_mistake: z.string().min(1),
}).strict();

const ValuationCompanyPresetSchema = z.object({
  preset_id: z.string().min(1),
  company_name: z.string().min(1),
  ticker: z.string().min(1),
  filing_source: z.string().min(1),
  unit_label: z.string().min(1),
  share_unit_label: z.string().min(1),
  base_revenue: z.number().gt(0.0),
  revenue_growth_yr1_5_pct: z.number().min(-10.0).max(50.0),
  target_operating_margin_pct: z.number().min(-10.0).max(60.0),
  tax_rate_pct: z.number().min(0.0).max(50.0),
  sales_to_capital_ratio: z.number().min(0.3).max(10.0),
  wacc_pct: z.number().min(2.0).max(25.0),
  terminal_growth_pct: z.number().min(-2.0).max(15.0),
  terminal_roic_pct: z.number().min(1.0).max(40.0),
  excess_cash: z.number().min(0.0),
  debt: z.number().min(0.0),
  shares_outstanding: z.number().gt(0.0),
  current_market_price: z.number().gt(0.0),
}).strict();

const MultiplesPeerEntrySchema = z.object({
  ticker: z.string().min(1),
  name: z.string().min(1),
  pe_ratio: z.number().gt(0.0),
  ev_ebitda: z.number().gt(0.0),
  expected_growth_pct: z.number().min(0.0).max(50.0),
  roic_pct: z.number().min(0.0).max(80.0),
  wacc_pct: z.number().min(3.0).max(20.0),
  payout_ratio_pct: z.number().min(0.0).max(100.0),
  story_note: z.string().min(1),
}).strict();

const RatioTraceItemSchema = z.object({
  ratio_key: z.enum(["gross_margin_pct", "operating_margin_pct", "interest_coverage", "debt_to_capital_pct", "current_ratio"]),
  label: z.string().min(1),
  formula_text: z.string().min(1),
  numerator_label: z.string().min(1),
  numerator_statement: z.string().min(1),
  numerator_value: z.number(),
  denominator_label: z.string().min(1),
  denominator_statement: z.string().min(1),
  denominator_value: z.number().gt(0.0),
  is_percentage: z.boolean(),
  unit_suffix: z.string().min(1),
  what_it_answers: z.string().min(1),
  danger_threshold: z.number(),
  danger_when_below: z.boolean(),
  danger_message: z.string().min(1),
}).strict();

const RatioCompanyProfileSchema = z.object({
  company_id: z.string().min(1),
  name: z.string().min(1),
  ticker: z.string().min(1),
  filing_label: z.string().min(1),
  unit_label: z.string().min(1),
  ratios: z.array(RatioTraceItemSchema).min(3),
}).strict();

const ConceptMapEdgeSchema = z.object({
  prerequisite_id: z.string(),
  dependent_id: z.string(),
  reason: z.string().min(1),
  cross_track: z.boolean().default(false),
}).strict();

const ConceptMapNodeSchema = z.object({
  concept_id: z.string(),
  name: z.string().min(1),
  track_id: z.string(),
  track_number: z.number().int().min(1).max(7),
  plain_definition: z.string().min(1),
  difficulty: z.number().int().min(1).max(5),
  level: z.enum(["unseen", "introduced", "working", "solid"]),
  status: z.enum(["solid", "working", "introduced", "frontier", "locked"]),
  effective_confidence: z.number().min(0.0).max(1.0),
  decay_status: z.enum(["unseen", "fresh", "aging", "due"]),
  needs_resurfacing: z.boolean().default(false),
  evidence_count: z.number().int().min(0).default(0),
  introduced_in_session_id: z.string().nullable().default(null),
  unmet_prerequisite_ids: z.array(z.string()).default([]),
  is_current: z.boolean().default(false),
  is_callback: z.boolean().default(false),
}).strict();

const ConceptMapTrackSchema = z.object({
  track_id: z.string(),
  number: z.number().int().min(1).max(7),
  title: z.string().min(1),
}).strict();

export const ClinicInvoicePropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  business_label: z.string().min(1),
  opening_cash: z.number().gt(0),
  cash_sales: z.number().min(0),
  billed_invoice: z.number().gt(0),
  operating_expenses: z.number().min(0),
  equipment_purchase: z.number().min(0),
  initial_paid: z.boolean().default(false),
}).strict();

export const StatementExplorerPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  companies: z.array(CompanyFilingSchema).min(1),
  initial_company_id: z.string().min(1),
  initial_statement_id: z.enum(["income_statement", "balance_sheet", "cash_flow"]).default("income_statement"),
  initial_row_key: z.string().nullable().default("net_income"),
}).strict();

export const StatementSorterPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  buckets: z.array(SorterBucketOptionSchema).min(3),
  items: z.array(SorterLineCardSchema).min(3),
  initial_placements: z.record(z.string(), z.string()).default({}),
}).strict();

export const AccrualVsCashPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  business_label: z.string().min(1),
  unit_label: z.string().min(1),
  periods: z.array(AccrualPeriodRecordSchema).min(3),
  initial_period_index: z.number().int().min(0).default(0),
}).strict();

export const TimeValueLinePropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  scenario_label: z.string().min(1),
  currency_symbol: z.string().min(1).max(4).default("$"),
  unit_label: z.string().min(1).default("USD"),
  annual_cash_flow: z.number().gt(0.0).max(100000000.0),
  discount_rate_pct: z.number().min(0.0).max(30.0),
  horizon_years: z.number().int().min(1).max(20),
  min_rate_pct: z.number().min(0.0).max(20.0).default(0.0),
  max_rate_pct: z.number().min(1.0).max(35.0).default(20.0),
  min_horizon_years: z.number().int().min(1).max(10).default(1),
  max_horizon_years: z.number().int().min(2).max(30).default(15),
}).strict();

export const BondBuilderPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  issuer_label: z.string().min(1),
  currency_symbol: z.string().min(1).max(4).default("$"),
  face_value: z.number().min(100.0).max(1000000.0),
  coupon_rate_pct: z.number().min(0.0).max(20.0),
  maturity_years: z.number().int().min(1).max(30),
  yield_pct: z.number().min(0.0).max(20.0),
}).strict();

export const RiskFreePickerPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  as_of: z.string().min(1),
  countries: z.array(RiskFreeCountryOptionSchema).min(3),
  initial_country: z.string().min(1),
  deduct_default_spread: z.boolean().default(true),
}).strict();

export const CountryRiskMapPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  as_of: z.string().min(1),
  mature_market_erp_pct: z.number().min(1.0).max(12.0),
  countries: z.array(CountryRiskEntrySchema).min(4),
  initial_country: z.string().min(1),
  initial_revenue_exposure_pct: z.number().min(0.0).max(100.0).default(100.0),
}).strict();

export const CostOfEquityBuilderPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  company_label: z.string().min(1),
  risk_free_rate_pct: z.number().min(0.0).max(15.0),
  beta: z.number().min(0.1).max(3.0),
  equity_risk_premium_pct: z.number().min(1.0).max(15.0),
  guides: z.array(CapmInputGuideSchema).min(3).max(3),
}).strict();

export const WaccAssemblerPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  company_label: z.string().min(1),
  risk_free_rate_pct: z.number().min(0.0).max(15.0),
  beta: z.number().min(0.1).max(3.0),
  equity_risk_premium_pct: z.number().min(1.0).max(15.0),
  pre_tax_cost_of_debt_pct: z.number().min(0.5).max(20.0),
  tax_rate_pct: z.number().min(0.0).max(50.0),
  debt_weight_pct: z.number().min(0.0).max(90.0),
}).strict();

export const CashFlowWaterfallPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  company_label: z.string().min(1),
  unit_label: z.string().min(1),
  revenue: z.number().gt(0.0).max(500000.0),
  operating_margin_pct: z.number().min(-10.0).max(60.0),
  tax_rate_pct: z.number().min(0.0).max(50.0),
  da_pct_of_revenue: z.number().min(0.0).max(35.0),
  capex_pct_of_revenue: z.number().min(0.0).max(50.0),
  wc_change_pct_of_revenue: z.number().min(-15.0).max(25.0),
}).strict();

export const ValuationModelPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  currency_symbol: z.string().min(1).max(4).default("$"),
  unit_label: z.string().min(1),
  share_unit_label: z.string().min(1).default("per share"),
  risk_free_rate_reference_pct: z.number().min(0.0).max(20.0).default(4.25),
  active_preset_id: z.string().min(1),
  company_name: z.string().min(1),
  ticker: z.string().min(1),
  filing_source: z.string().min(1),
  base_revenue: z.number().gt(0.0),
  revenue_growth_yr1_5_pct: z.number().min(-10.0).max(50.0),
  target_operating_margin_pct: z.number().min(-10.0).max(60.0),
  tax_rate_pct: z.number().min(0.0).max(50.0),
  sales_to_capital_ratio: z.number().min(0.3).max(10.0),
  wacc_pct: z.number().min(2.0).max(25.0),
  terminal_growth_pct: z.number().min(-2.0).max(15.0),
  terminal_roic_pct: z.number().min(1.0).max(40.0),
  excess_cash: z.number().min(0.0),
  debt: z.number().min(0.0),
  shares_outstanding: z.number().gt(0.0),
  current_market_price: z.number().gt(0.0),
  presets: z.array(ValuationCompanyPresetSchema).min(1),
}).strict();

export const SensitivityTornadoPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  company_label: z.string().min(1),
  currency_symbol: z.string().min(1).max(4).default("$"),
  share_unit_label: z.string().min(1).default("per share"),
  base_revenue: z.number().gt(0.0),
  revenue_growth_yr1_5_pct: z.number().min(-10.0).max(50.0),
  target_operating_margin_pct: z.number().min(-10.0).max(60.0),
  tax_rate_pct: z.number().min(0.0).max(50.0),
  sales_to_capital_ratio: z.number().min(0.3).max(10.0),
  wacc_pct: z.number().min(2.0).max(25.0),
  terminal_growth_pct: z.number().min(-2.0).max(10.0),
  terminal_roic_pct: z.number().min(1.0).max(40.0),
  excess_cash: z.number().min(0.0),
  debt: z.number().min(0.0),
  shares_outstanding: z.number().gt(0.0),
  current_market_price: z.number().gt(0.0),
  shock_scale: z.number().min(0.25).max(2.5).default(1.0),
  selected_driver: z.enum(["wacc_pct", "target_operating_margin_pct", "revenue_growth_yr1_5_pct", "terminal_growth_pct", "sales_to_capital_ratio", "tax_rate_pct"]).default("wacc_pct"),
}).strict();

export const MultiplesComparatorPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  sector_label: z.string().min(1),
  as_of: z.string().min(1),
  initial_metric: z.enum(["pe", "ev_ebitda"]).default("pe"),
  initial_target_ticker: z.string().min(1),
  adjust_for_fundamentals: z.boolean().default(false),
  target_growth_override_pct: z.number().min(0.5).max(30.0).default(3.0),
  target_wacc_override_pct: z.number().min(4.0).max(18.0).default(7.2),
  peers: z.array(MultiplesPeerEntrySchema).min(4),
}).strict();

export const RatioDrilldownPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  companies: z.array(RatioCompanyProfileSchema).min(2),
  initial_company_id: z.string().min(1),
  initial_ratio_key: z.enum(["gross_margin_pct", "operating_margin_pct", "interest_coverage", "debt_to_capital_pct", "current_ratio"]).default("interest_coverage"),
  initial_stress_pct: z.number().min(-60.0).max(40.0).default(0.0),
}).strict();

export const ConceptMapPropsSchema = z.object({
  title: z.string().min(1),
  explanation: z.string().min(1),
  tracks: z.array(ConceptMapTrackSchema).min(1),
  nodes: z.array(ConceptMapNodeSchema).min(1),
  edges: z.array(ConceptMapEdgeSchema).default([]),
  selected_concept_id: z.string(),
  current_concept_id: z.string().nullable().default(null),
  highlight_cross_track_only: z.boolean().default(false),
}).strict();

export const WIDGET_PROPS_SCHEMAS: { [K in RegisteredWidgetName]: z.ZodType<WidgetPropsMap[K], z.ZodTypeDef, unknown> } = {
  ClinicInvoice: ClinicInvoicePropsSchema,
  StatementExplorer: StatementExplorerPropsSchema,
  StatementSorter: StatementSorterPropsSchema,
  AccrualVsCash: AccrualVsCashPropsSchema,
  TimeValueLine: TimeValueLinePropsSchema,
  BondBuilder: BondBuilderPropsSchema,
  RiskFreePicker: RiskFreePickerPropsSchema,
  CountryRiskMap: CountryRiskMapPropsSchema,
  CostOfEquityBuilder: CostOfEquityBuilderPropsSchema,
  WaccAssembler: WaccAssemblerPropsSchema,
  CashFlowWaterfall: CashFlowWaterfallPropsSchema,
  ValuationModel: ValuationModelPropsSchema,
  SensitivityTornado: SensitivityTornadoPropsSchema,
  MultiplesComparator: MultiplesComparatorPropsSchema,
  RatioDrilldown: RatioDrilldownPropsSchema,
  ConceptMap: ConceptMapPropsSchema,
};

export function isRegisteredWidgetName(name: string): name is RegisteredWidgetName {
  return (REGISTERED_WIDGET_NAMES as readonly string[]).includes(name);
}

export function validateWidgetProps<K extends RegisteredWidgetName>(
  widget: K,
  rawProps: unknown,
): { ok: true; data: WidgetPropsMap[K] } | { ok: false; errors: string[] } {
  const result = WIDGET_PROPS_SCHEMAS[widget].safeParse(rawProps);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  return {
    ok: false,
    errors: result.error.issues.map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join(".") : "<root>";
      return `${path}: ${issue.message}`;
    }),
  };
}
