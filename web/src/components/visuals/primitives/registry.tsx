"use client";

import type { ReactNode } from "react";
import type { VisualComponent } from "@/generated/visuals";
import { VisualErrorCard } from "../VisualErrorCard";
import type { PrimitiveRenderContext } from "../types";
import { Callout } from "./Callout";
import { ChartSeries } from "./ChartSeries";
import { ComparisonTable } from "./ComparisonTable";
import { ConceptSorter } from "./ConceptSorter";
import { ControlGroup } from "./ControlGroup";
import { DecisionPrompt } from "./DecisionPrompt";
import { EquationBar } from "./EquationBar";
import { FlowDiagram } from "./FlowDiagram";
import { MetricStrip } from "./MetricStrip";

/** Dispatches validated child primitive specs inside a VisualStage. */
export function renderChildPrimitive(
  comp: VisualComponent,
  ctx: PrimitiveRenderContext,
): ReactNode {
  switch (comp.component) {
    case "MetricStrip":
      return <MetricStrip key={comp.id} component={comp} ctx={ctx} />;
    case "EquationBar":
      return <EquationBar key={comp.id} component={comp} ctx={ctx} />;
    case "ComparisonTable":
      return <ComparisonTable key={comp.id} component={comp} ctx={ctx} />;
    case "ChartSeries":
      return <ChartSeries key={comp.id} component={comp} ctx={ctx} />;
    case "ConceptSorter":
      return <ConceptSorter key={comp.id} component={comp} ctx={ctx} />;
    case "ControlGroup":
      return <ControlGroup key={comp.id} component={comp} ctx={ctx} />;
    case "DecisionPrompt":
      return <DecisionPrompt key={comp.id} component={comp} ctx={ctx} />;
    case "FlowDiagram":
      return <FlowDiagram key={comp.id} component={comp} ctx={ctx} />;
    case "Callout":
      return <Callout key={comp.id} component={comp} ctx={ctx} />;
    default:
      return (
        <VisualErrorCard
          key={comp.id}
          code="COMPOSITION_ERROR"
          surfaceId={ctx.surfaceId}
          details={[`Unsupported visual child "${comp.component}".`]}
        />
      );
  }
}
