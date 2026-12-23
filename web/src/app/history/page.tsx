import type { Metadata } from "next";
import { HistoryPage } from "@/components/progress/HistoryPage";
import { HISTORY } from "@/copy/history";
import { BRAND } from "@/copy/strings";

export const metadata: Metadata = {
  title: `${HISTORY.title} · ${BRAND.name}`,
  description: HISTORY.metaDescription,
  robots: { index: false, follow: false },
};

export default function Page() {
  return <HistoryPage />;
}
