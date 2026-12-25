// Choosing a company for a practice. Everything on the page is known when the site is built.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChooseCompany } from "@/components/labs/ChooseCompany";
import { PRACTICE_LABS, practiceLab } from "@/lib/curriculum/practiceLabs";

export const ensureStatic = "navigation";

interface Props {
  params: Promise<{ labId: string }>;
}

function decodeLabId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function generateStaticParams(): Array<{ labId: string }> {
  return PRACTICE_LABS.map((lab) => ({ labId: lab.id }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const lab = practiceLab(decodeLabId((await params).labId));
  return { title: `${lab?.title ?? "Practice"} · Diversified`, robots: { index: false, follow: false } };
}

export default async function ChooseCompanyPage({ params }: Props) {
  const lab = practiceLab(decodeLabId((await params).labId));
  if (!lab) notFound();
  return <ChooseCompany key={lab.id} lab={lab} />;
}
