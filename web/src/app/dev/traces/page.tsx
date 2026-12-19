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
    <div className="bg-[var(--paper)] text-[var(--ink)]">
      <SessionTraceViewer />
      <div className="mx-auto w-full max-w-[1160px] px-5 pb-12">
        <TelemetryGatesPanel />
      </div>
    </div>
  );
}
