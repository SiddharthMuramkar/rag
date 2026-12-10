import type { DistributionChartProps } from "@/lib/a2ui/schemas";
import type { WidgetActionHandler } from "./shared";

type Props = DistributionChartProps & { onAction?: WidgetActionHandler };

/** Placeholder until the V2-M6 widget lands: shows only the title. */
export function DistributionChart({ title }: Props) {
  return (
    <section aria-label={title}>
      <h3>{title}</h3>
    </section>
  );
}
