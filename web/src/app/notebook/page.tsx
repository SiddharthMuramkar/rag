import type { Metadata } from "next";
import { Suspense } from "react";
import { NotebookPage } from "@/components/notebook/NotebookPage";
import { NOTEBOOK } from "@/copy/notebook";
import { BRAND } from "@/copy/strings";

export const metadata: Metadata = {
  title: `${NOTEBOOK.title} · ${BRAND.name}`,
  description: NOTEBOOK.metaDescription,
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <NotebookPage />
    </Suspense>
  );
}
