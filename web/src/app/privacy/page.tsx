import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/LegalPage";
import { BRAND } from "@/copy/strings";
import { PRIVACY } from "@/copy/landing";

export const metadata: Metadata = {
  title: `${PRIVACY.title} — ${BRAND.name}`,
  description: PRIVACY.metaDescription,
};

export default function PrivacyPage() {
  return <LegalPage title={PRIVACY.title} sections={PRIVACY.sections} />;
}
