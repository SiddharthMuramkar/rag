import type { Metadata } from "next";
import { ProgressPage } from "@/components/progress/ProgressPage";
import { PROGRESS_COPY } from "@/copy/glass/progress";
import { BRAND } from "@/copy/glass/strings";

export const metadata: Metadata = {
  title: `${PROGRESS_COPY.title} · ${BRAND.name}`,
  description: PROGRESS_COPY.intro,
  robots: { index: false, follow: false },
};

// Static shell; learner progress loads in the browser through the signed BFF.
export default function Page() {
  return <ProgressPage />;
}
