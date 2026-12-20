import type { DataModelValue, VisualMode } from "@/generated/visuals";

export interface PrimitiveRenderContext {
  readonly surfaceId: string;
  readonly mode: VisualMode;
  readonly dataModel: ReadonlyMap<string, DataModelValue>;
  readonly interactive: boolean;
  readonly onInputChange: (path: string, value: DataModelValue) => void;
  readonly onEmitAction: (componentId: string, actionName: string) => void;
}
