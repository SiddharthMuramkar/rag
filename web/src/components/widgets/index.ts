// Public export for the widget catalog. The lib agent imports from "@/components/widgets".
// Each widget is a plain React component. Its props are the XxxProps from @/lib/a2ui/schemas,
// plus an optional onAction(name, context). Widgets never import A2UI packages.
export { SourceCitationCard } from "./SourceCitationCard";
export { SlideDeckViewer } from "./SlideDeckViewer";
export { LectureVideoCard } from "./LectureVideoCard";
export { ExcerptComparisonPanel } from "./ExcerptComparisonPanel";
export { ValuationCalculator } from "./ValuationCalculator";
export { SensitivityMatrix } from "./SensitivityMatrix";
export { FinancialComparisonTable } from "./FinancialComparisonTable";
export { ConceptQuizCard } from "./ConceptQuizCard";
export { FormulaBreakdownCard } from "./FormulaBreakdownCard";
export { CorporateLifeCycleMap } from "./CorporateLifeCycleMap";
export { CashFlowTimelineChart } from "./CashFlowTimelineChart";
export { CapitalStructureCurveChart } from "./CapitalStructureCurveChart";
export { FinancialStatementBridge } from "./FinancialStatementBridge";
export { LessonAssessmentCard } from "./LessonAssessmentCard";
export { ConceptBreakdownMap } from "./ConceptBreakdownMap";
export { DistributionChart } from "./DistributionChart";
export { CompoundGrowthVisualizer } from "./CompoundGrowthVisualizer";
export { FinancialStatementViewer } from "./FinancialStatementViewer";
export { ClassifySortActivity } from "./ClassifySortActivity";
export { PredictCheckCard } from "./PredictCheckCard";
export { MarkdownAnswer } from "./MarkdownAnswer";
export type { WidgetActionHandler } from "./shared";
