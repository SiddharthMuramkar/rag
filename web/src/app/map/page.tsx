import type { Metadata } from "next";
import { MasteryDashboard } from "@/components/mastery/MasteryDashboard";

export const metadata: Metadata = {
  title: "Concept Map & Mastery · Diversified",
  description:
    "Inspect live per-concept mastery, cross-track prerequisite connections, decay refresh schedules, and auditable mastery evidence.",
};

export default function ConceptMapPage() {
  return <MasteryDashboard />;
}
