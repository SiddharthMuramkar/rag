// The practice labs that are open today, where they sit between lessons, and the companies they look at.
// scripts/publish_labs.py writes the list, so pages can show it before the backend has answered.

import type { Practice } from "@/generated/labs";
import index from "@/generated/labs/index.json";
import { practiceHref } from "../links";

export interface PracticeLab {
  id: string;
  /** The lesson it follows. Finishing that lesson opens it. */
  after: string;
  title: string;
  /** Ends the sentence "you'll find out". */
  findOut: string;
  minutes: number;
}

export interface Company {
  ticker: string;
  /** Its page in every practice. */
  slug: string;
  name: string;
  about: string;
  icon: string;
  /** The year its figures cover. */
  year: string;
}

export const PRACTICE_LABS: readonly PracticeLab[] = index.labs.map(({ find_out, ...lab }) => ({ ...lab, findOut: find_out }));

/** In the order we suggest them. */
export const COMPANIES: readonly Company[] = index.companies;

export const practiceLab = (id: string): PracticeLab | undefined => PRACTICE_LABS.find((lab) => lab.id === id);

export const companyName = (ticker: string): string => COMPANIES.find((c) => c.ticker === ticker)?.name ?? ticker;

/** Where to choose a company, or the page about one of them. */
export const labHref = (labId: string, ticker?: string): string => practiceHref(labId, COMPANIES.find((c) => c.ticker === ticker)?.slug);

/** One practice about one company, or null when we don't have it. */
export async function loadPractice(labId: string, slug: string): Promise<Practice | null> {
  if (!practiceLab(labId) || !COMPANIES.some((c) => c.slug === slug)) return null;
  const file = (await import(`@/generated/labs/${labId}/${slug}.json`)) as { default: unknown };
  return file.default as Practice;
}
