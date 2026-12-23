// One practice about one company. Like a lesson, all of it is part of the page.

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PracticePage } from "@/components/labs/PracticePage";
import { COURSE_CATALOG } from "@/lib/curriculum/courseCatalog";
import { COMPANIES, loadPractice, PRACTICE_LABS, practiceLab } from "@/lib/curriculum/practiceLabs";

export const ensureStatic = "navigation";

interface Props {
  params: Promise<{ labId: string; company: string }>;
}

const ORDER = COURSE_CATALOG.flatMap((c) => c.lessons);

export function generateStaticParams(): Array<{ labId: string; company: string }> {
  return PRACTICE_LABS.flatMap((lab) => COMPANIES.map((c) => ({ labId: lab.id, company: c.slug })));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { labId, company } = await params;
  const practice = await loadPractice(decodeURIComponent(labId), company);
  return { title: `${practice ? practice.decision.title : "Practice"} · Diversified`, robots: { index: false, follow: false } };
}

export default async function CompanyPage({ params }: Props) {
  const { labId, company } = await params;
  const lab = practiceLab(decodeURIComponent(labId));
  const practice = lab ? await loadPractice(lab.id, company) : null;
  if (!lab || !practice) notFound();
  const next = ORDER[ORDER.findIndex((l) => l.id === lab.after) + 1];
  return <PracticePage key={`${lab.id}/${company}`} practice={practice} next={next ? { id: next.id, title: next.name } : null} />;
}
