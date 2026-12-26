import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/LegalPage";
import { FOOTER } from "@/copy/glass/landing";
import { BRAND } from "@/copy/glass/strings";
import { TERMS } from "@/copy/legal";

const PAGE_TITLE = `${TERMS.title} — ${BRAND.name}`;

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: TERMS.metaDescription,
  alternates: { canonical: "/terms" },
  robots: { index: true, follow: true },
  openGraph: {
    type: "website",
    url: "/terms",
    siteName: BRAND.name,
    title: PAGE_TITLE,
    description: TERMS.metaDescription,
  },
  twitter: {
    card: "summary",
    title: PAGE_TITLE,
    description: TERMS.metaDescription,
  },
};

export default function TermsPage() {
  return <LegalPage text={TERMS} crumb={FOOTER.terms} />;
}
