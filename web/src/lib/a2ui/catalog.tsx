"use client";

// Damodaran A2UI catalog: the v1.0 basic catalog plus the 20 custom widgets,
// a processor factory with STRICT validation, and RagSurface (the renderer).
//
// Widget props are literal values. Each widget schema is a plain Zod object,
// not a CommonSchemas wrapper, so the generic binder passes values through
// unchanged. The schema is also the processor's validator, so a malformed
// prop is rejected while the message is processed. Each render validates the
// props again (WidgetFrame), as a second guard.

import {
  Component,
  createContext,
  useContext,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  A2uiSurface,
  createComponentImplementation,
  MarkdownContext,
  useA2uiSurface,
  type ReactCatalogComponent,
} from "@a2ui/react";
import { renderMarkdown } from "@a2ui/markdown-it";
import {
  MessageProcessor,
  STRICT_VALIDATION,
  type SurfaceModel,
} from "@a2ui/web_core";
import {
  basicCatalog,
  injectBasicCatalogStyles,
} from "@a2ui/web_core/catalogs/basic/v1";
import {
  CapitalStructureCurveChart,
  CashFlowTimelineChart,
  ClassifySortActivity,
  CompoundGrowthVisualizer,
  ConceptBreakdownMap,
  ConceptQuizCard,
  CorporateLifeCycleMap,
  DistributionChart,
  ExcerptComparisonPanel,
  FinancialComparisonTable,
  FinancialStatementBridge,
  FinancialStatementViewer,
  FormulaBreakdownCard,
  LectureVideoCard,
  LessonAssessmentCard,
  PredictCheckCard,
  SensitivityMatrix,
  SlideDeckViewer,
  SourceCitationCard,
  ValuationCalculator,
  type WidgetActionHandler,
} from "@/components/widgets";
import { buildActionEnvelope } from "@/lib/a2ui/actions";
import {
  ALL_WIDGET_SCHEMAS,
  CUSTOM_CATALOG_ID,
  PROTOCOL_VERSION,
  WIDGET_NAMES,
  type ActionEnvelope,
  type WidgetName,
} from "@/lib/a2ui/schemas";

export type RagProcessor = MessageProcessor<ReactCatalogComponent>;

type ActionHandler = (envelope: ActionEnvelope) => void;

type WidgetProps = Record<string, unknown> & {
  onAction?: WidgetActionHandler;
};

/** Renderable widget per catalog name. Props are validated before this is reached. */
const WIDGET_COMPONENTS: Record<WidgetName, ComponentType<WidgetProps>> = {
  SourceCitationCard: SourceCitationCard as ComponentType<WidgetProps>,
  SlideDeckViewer: SlideDeckViewer as ComponentType<WidgetProps>,
  LectureVideoCard: LectureVideoCard as ComponentType<WidgetProps>,
  ExcerptComparisonPanel: ExcerptComparisonPanel as ComponentType<WidgetProps>,
  ValuationCalculator: ValuationCalculator as ComponentType<WidgetProps>,
  SensitivityMatrix: SensitivityMatrix as ComponentType<WidgetProps>,
  FinancialComparisonTable:
    FinancialComparisonTable as ComponentType<WidgetProps>,
  ConceptQuizCard: ConceptQuizCard as ComponentType<WidgetProps>,
  FormulaBreakdownCard: FormulaBreakdownCard as ComponentType<WidgetProps>,
  CorporateLifeCycleMap: CorporateLifeCycleMap as ComponentType<WidgetProps>,
  CashFlowTimelineChart: CashFlowTimelineChart as ComponentType<WidgetProps>,
  CapitalStructureCurveChart:
    CapitalStructureCurveChart as ComponentType<WidgetProps>,
  FinancialStatementBridge:
    FinancialStatementBridge as ComponentType<WidgetProps>,
  LessonAssessmentCard: LessonAssessmentCard as ComponentType<WidgetProps>,
  ConceptBreakdownMap: ConceptBreakdownMap as ComponentType<WidgetProps>,
  DistributionChart: DistributionChart as ComponentType<WidgetProps>,
  CompoundGrowthVisualizer:
    CompoundGrowthVisualizer as ComponentType<WidgetProps>,
  FinancialStatementViewer:
    FinancialStatementViewer as ComponentType<WidgetProps>,
  ClassifySortActivity:
    ClassifySortActivity as ComponentType<WidgetProps>,
  PredictCheckCard: PredictCheckCard as ComponentType<WidgetProps>,
};

/**
 * Processor-to-handler map. RagSurface reads it, so widgets inside a surface
 * can reach the handler of the processor that owns the surface.
 */
const handlersByProcessor = new WeakMap<RagProcessor, ActionHandler>();

/** Supplies the action handler of the enclosing RagSurface to widgets. */
const ActionHandlerContext = createContext<ActionHandler | null>(null);

const WIDGET_LOAD_ERROR = "This visual couldn't load — try refreshing.";

function WidgetErrorCard({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-[14px] border border-fin-risk-border bg-fin-risk-bg px-4 py-3 text-[13.5px] leading-relaxed text-fin-risk-ink"
    >
      {message}
    </div>
  );
}

/** Catches a render-time throw in one widget so the rest of the surface still renders. */
class WidgetBoundary extends Component<
  { name: WidgetName; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (this.state.failed) {
      return <WidgetErrorCard message={WIDGET_LOAD_ERROR} />;
    }
    return this.props.children;
  }
}

/**
 * Validates widget props with the ALL_WIDGET_SCHEMAS entry for `name`, then
 * renders the widget with an `onAction(name, context)` that routes an
 * ActionEnvelope to the enclosing surface's handler.
 */
export function WidgetFrame({
  name,
  props,
  componentId,
}: {
  name: WidgetName;
  props: unknown;
  componentId: string;
}) {
  const surface = useA2uiSurface();
  const sendAction = useContext(ActionHandlerContext);
  const parsed = ALL_WIDGET_SCHEMAS[name].safeParse(props);

  if (!parsed.success) {
    return <WidgetErrorCard message={WIDGET_LOAD_ERROR} />;
  }

  const Widget = WIDGET_COMPONENTS[name];
  const onAction: WidgetActionHandler = (actionName, context) => {
    if (!sendAction) return;
    sendAction(
      buildActionEnvelope({
        name: actionName,
        surfaceId: surface?.id ?? "",
        sourceComponentId: componentId,
        context,
      }),
    );
  };

  return (
    <WidgetBoundary name={name}>
      <Widget {...parsed.data} onAction={onAction} />
    </WidgetBoundary>
  );
}

function widgetImplementation(name: WidgetName): ReactCatalogComponent {
  return createComponentImplementation(
    { name, schema: ALL_WIDGET_SCHEMAS[name] },
    ({ props, context }) => (
      <WidgetFrame
        name={name}
        props={props}
        componentId={context.componentModel.id}
      />
    ),
  );
}

const customComponents: ReactCatalogComponent[] =
  WIDGET_NAMES.map(widgetImplementation);

/** Basic catalog plus the 17 custom widgets, under the custom catalog id. */
export const damodaranCatalog = basicCatalog.copyWith({
  catalogId: CUSTOM_CATALOG_ID,
  components: [...basicCatalog.components.values(), ...customComponents],
});

/**
 * Creates a processor for one turn. `onAction` receives every action envelope:
 * from a basic Button click (processor outbound) and from a custom widget's
 * onAction. Error envelopes that the processor also emits are dropped.
 */
export function createRagProcessor(
  onAction: (envelope: ActionEnvelope) => void,
): RagProcessor {
  const processor = new MessageProcessor<ReactCatalogComponent>(
    [damodaranCatalog],
    undefined,
    {
      validationConfig: STRICT_VALIDATION,
      unifiedOutbound: true,
      version: PROTOCOL_VERSION,
      outboundListener: (message) => {
        if ("action" in message) {
          onAction(message as unknown as ActionEnvelope);
        }
      },
    },
  );
  handlersByProcessor.set(processor, onAction);
  return processor;
}

let basicStylesInjected = false;

/** Renders one surface of a processor, with Markdown and the action bridge. */
export function RagSurface({
  processor,
  surfaceId,
}: {
  processor: RagProcessor;
  surfaceId: string;
}) {
  const [surface, setSurface] = useState<
    SurfaceModel<ReactCatalogComponent> | undefined
  >(() => processor.getSurfaces().get(surfaceId));

  useEffect(() => {
    if (!basicStylesInjected) {
      injectBasicCatalogStyles();
      basicStylesInjected = true;
    }
  }, []);

  useEffect(() => {
    const sync = () => setSurface(processor.getSurfaces().get(surfaceId));
    sync();
    const created = processor.onSurfaceCreated(sync);
    const deleted = processor.onSurfaceDeleted(sync);
    return () => {
      created.unsubscribe();
      deleted.unsubscribe();
    };
  }, [processor, surfaceId]);

  if (!surface) return null;

  return (
    <MarkdownContext.Provider value={renderMarkdown}>
      <ActionHandlerContext.Provider
        value={handlersByProcessor.get(processor) ?? null}
      >
        <A2uiSurface surface={surface} />
      </ActionHandlerContext.Provider>
    </MarkdownContext.Provider>
  );
}
