import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/LegalPage";
import { BRAND } from "@/copy/strings";
import { TERMS } from "@/copy/landing";

export const metadata: Metadata = {
  title: `${TERMS.title} — ${BRAND.name}`,
  description: TERMS.metaDescription,
};

export default function TermsPage() {
  return <LegalPage title={TERMS.title} sections={TERMS.sections} />;
}
