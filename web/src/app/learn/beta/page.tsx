import type { Metadata } from "next";
import { ValuatorWorkspace } from "@/components/valuator/ValuatorWorkspace";

export const metadata: Metadata = {
  title: "Valuation Workbench | Diversified",
  description:
    "Learn to turn business accounts into a valuation range, then try Damodaran’s full cash flow model.",
};

export default function BetaValuatorPage() {
  return <ValuatorWorkspace />;
}
