import type { Metadata } from "next";
import { ProgressPage } from "@/components/progress/ProgressPage";
import { PROGRESS } from "@/copy/progress";

export const metadata: Metadata = {
  title: `${PROGRESS.title} · Diversified`,
  description: PROGRESS.metaDescription,
  robots: { index: false, follow: false },
};

export default function Page() {
  return <ProgressPage />;
}
