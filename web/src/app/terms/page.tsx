import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/LegalPage";
import { TERMS } from "@/copy/landing";
import { BRAND } from "@/copy/strings";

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
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: TERMS.metaDescription,
  },
};

export default function TermsPage() {
  return (
    <LegalPage
      title={TERMS.title}
      intro={TERMS.metaDescription}
      sections={TERMS.sections}
    />
  );
}
