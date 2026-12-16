import type { Metadata } from "next";
import { SessionTraceViewer } from "@/components/dev/SessionTraceViewer";

export const metadata: Metadata = {
  title: "Session Traces — Diversified Dev",
  description:
    "Inspect end-to-end session traces, structured model_calls, retrieval_calls, remediation paths, and mastery evidence.",
};

export default function DevTracesPage() {
  return <SessionTraceViewer />;
}
