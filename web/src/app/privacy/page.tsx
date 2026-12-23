import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/LegalPage";
import { PRIVACY } from "@/copy/legal";
import { BRAND } from "@/copy/strings";

const PAGE_TITLE = `${PRIVACY.title} · ${BRAND.name}`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PRIVACY.metaDescription,
  alternates: { canonical: "/privacy" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    url: "/privacy",
    siteName: BRAND.name,
    title: PAGE_TITLE,
    description: PRIVACY.metaDescription,
  },
  twitter: {
    card: "summary",
    title: PAGE_TITLE,
    description: PRIVACY.metaDescription,
  },
};

export default function PrivacyPage() {
  return <LegalPage text={PRIVACY} />;
}
