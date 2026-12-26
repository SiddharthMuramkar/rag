import type { Metadata } from "next";
import { SessionTraceViewer } from "@/components/dev/SessionTraceViewer";
import { TelemetryGatesPanel } from "@/components/dev/TelemetryGatesPanel";

export const metadata: Metadata = {
  title: "Session Traces — Diversified Dev",
  description:
    "Inspect end-to-end session traces, operational SLA telemetry gates, model_calls, retrieval_calls, remediation paths, and mastery evidence.",
};

export default function DevTracesPage() {
  return (
    <SessionTraceViewer>
      <TelemetryGatesPanel />
    </SessionTraceViewer>
  );
}
