import type { Metadata } from "next";
import { ValuatorWorkspace } from "@/components/valuator/ValuatorWorkspace";

export const metadata: Metadata = {
  title: "Valuation Studio (Beta) · Diversified",
  description:
    "Interactive 10-year free cash flow valuation model with 2026 global industry benchmarks and sensitivity analysis.",
};

export default function BetaValuatorPage() {
  return <ValuatorWorkspace />;
}
