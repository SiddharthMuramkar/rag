import type { Metadata } from "next";
import { WidgetsGallery } from "@/components/dev/WidgetsGallery";

export const metadata: Metadata = {
  title: "Widgets Gallery — Diversified Dev",
  description:
    "Inspect every registered teaching widget with canonical real-data fixtures, invalid-mount error cards, and live SQL widget_events.",
};

export default function DevWidgetsPage() {
  return <WidgetsGallery />;
}
