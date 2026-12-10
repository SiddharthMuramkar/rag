import type { CompoundGrowthVisualizerProps } from "@/lib/a2ui/schemas";
import type { WidgetActionHandler } from "./shared";

type Props = CompoundGrowthVisualizerProps & { onAction?: WidgetActionHandler };

/** Placeholder until the V2-M6 widget lands: shows only the title. */
export function CompoundGrowthVisualizer({ title }: Props) {
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
    </section>
  );
}
