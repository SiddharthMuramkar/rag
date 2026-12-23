import type { Metadata } from "next";
import { WorkbookPage } from "@/components/workbook/WorkbookPage";
import { BRAND } from "@/copy/strings";
import { WORKBOOK } from "@/copy/workbook";

export const metadata: Metadata = {
  title: `${WORKBOOK.title} · ${BRAND.name}`,
  description: WORKBOOK.metaDescription,
  robots: { index: false, follow: false },
};

export default function Page() {
  return <WorkbookPage />;
}
