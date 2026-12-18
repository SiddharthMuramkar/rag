"use client";

// AUTO-GENERATED from Python Pydantic models via scripts/generate_ts_types.py.
// Do not edit by hand — run `uv run python scripts/generate_ts_types.py` instead.
import type { ComponentType } from "react";
import ClinicInvoice from "@widgets/ClinicInvoice";
import StatementExplorer from "@widgets/StatementExplorer";
import StatementSorter from "@widgets/StatementSorter";
import AccrualVsCash from "@widgets/AccrualVsCash";
import TimeValueLine from "@widgets/TimeValueLine";
import BondBuilder from "@widgets/BondBuilder";
import RiskFreePicker from "@widgets/RiskFreePicker";
import CountryRiskMap from "@widgets/CountryRiskMap";
import CostOfEquityBuilder from "@widgets/CostOfEquityBuilder";
import WaccAssembler from "@widgets/WaccAssembler";
import CashFlowWaterfall from "@widgets/CashFlowWaterfall";
import ValuationModel from "@widgets/ValuationModel";
import SensitivityTornado from "@widgets/SensitivityTornado";
import MultiplesComparator from "@widgets/MultiplesComparator";
import RatioDrilldown from "@widgets/RatioDrilldown";
import ConceptMap from "@widgets/ConceptMap";
import type { RegisteredWidgetName, WidgetComponentProps } from "./widgets";

export const WIDGET_COMPONENTS: {
  [K in RegisteredWidgetName]: ComponentType<WidgetComponentProps<K>>;
} = {
  ClinicInvoice: ClinicInvoice,
  StatementExplorer: StatementExplorer,
  StatementSorter: StatementSorter,
  AccrualVsCash: AccrualVsCash,
  TimeValueLine: TimeValueLine,
  BondBuilder: BondBuilder,
  RiskFreePicker: RiskFreePicker,
  CountryRiskMap: CountryRiskMap,
  CostOfEquityBuilder: CostOfEquityBuilder,
  WaccAssembler: WaccAssembler,
  CashFlowWaterfall: CashFlowWaterfall,
  ValuationModel: ValuationModel,
  SensitivityTornado: SensitivityTornado,
  MultiplesComparator: MultiplesComparator,
  RatioDrilldown: RatioDrilldown,
  ConceptMap: ConceptMap,
};
