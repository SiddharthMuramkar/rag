"use client";

// The company being valued, kept on this device and nowhere else.

import { useEffect, useState } from "react";
import type { FcffInputs, StartId } from "@/lib/finance/fcffValuator";
import { STARTING_COMPANIES } from "@/lib/finance/startingCompanies";

interface Draft { start: StartId; company: FcffInputs }
type Plain = Record<string, unknown>;

const FIRST: Draft = { start: STARTING_COMPANIES[0].id, company: STARTING_COMPANIES[0].inputs };
const keyFor = (owner: string): string => `diversified:fcff-valuator:v1:${owner}`;
const startWith = (id: string): Draft => { const found = STARTING_COMPANIES.find((c) => c.id === id); return found ? { start: found.id, company: found.inputs } : FIRST; };

const isPlain = (value: unknown): value is Plain => typeof value === "object" && value !== null && !Array.isArray(value);

/** Everything in `usual`, with whatever was saved in its place as long as it's the same kind of thing. */
function filledIn<T extends object>(usual: T, saved: unknown): T {
  if (!isPlain(saved)) return usual;
  return Object.fromEntries(Object.entries(usual).map(([key, value]) => {
    const found = saved[key];
    if (isPlain(value)) return [key, filledIn(value, found)];
    return [key, typeof found === typeof value && (typeof found !== "number" || Number.isFinite(found)) ? found : value];
  })) as T;
}

/** Choices the model only knows by name. Anything else falls back to the usual one. */
const CHOICES: ReadonlyArray<{ of: (c: FcffInputs) => unknown; allowed: readonly unknown[]; mend: (c: FcffInputs) => FcffInputs }> = [
  { of: (c) => c.benchmarkRegion, allowed: ["global", "us"], mend: (c) => ({ ...c, benchmarkRegion: "global" }) },
  { of: (c) => c.waccMode, allowed: ["direct", "guided"], mend: (c) => ({ ...c, waccMode: "direct" }) },
  { of: (c) => c.guidedWacc.debtPricingMode, allowed: ["synthetic", "rating", "direct"], mend: (c) => ({ ...c, guidedWacc: { ...c.guidedWacc, debtPricingMode: "synthetic" } }) },
  { of: (c) => c.guidedWacc.firmSizeForSynthetic, allowed: ["large", "small"], mend: (c) => ({ ...c, guidedWacc: { ...c.guidedWacc, firmSizeForSynthetic: "large" } }) },
  { of: (c) => c.overrides.distressProceedsTieTo, allowed: ["book", "fair"], mend: (c) => ({ ...c, overrides: { ...c.overrides, distressProceedsTieTo: "book" } }) },
  { of: (c) => c.overrides.reinvestmentLag, allowed: [0, 1, 2, 3], mend: (c) => ({ ...c, overrides: { ...c.overrides, reinvestmentLag: 1 } }) },
];

export function readCompany(owner: string): Draft {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(keyFor(owner)) ?? "null");
    if (!isPlain(saved) || !isPlain(saved.inputs)) return FIRST;
    const company = CHOICES.reduce((c, { of, allowed, mend }) => (allowed.includes(of(c)) ? c : mend(c)), filledIn(FIRST.company, saved.inputs));
    return { start: startWith(String(saved.presetId)).start, company };
  } catch {
    return FIRST;
  }
}

function keepCompany(owner: string, { start, company }: Draft): void {
  try {
    window.localStorage.setItem(keyFor(owner), JSON.stringify({ presetId: start, inputs: company }));
  } catch {
    // Private mode or a full disk. The page still works, it only won't remember.
  }
}

/** `owner` is who is signed in, or null while we don't know yet. Until then there's nothing to show. */
export function useCompany(owner: string | null) {
  const [own, setOwn] = useState<{ owner: string; draft: Draft; edited: boolean } | null>(null);
  // Someone whose sign-in runs out half way keeps their numbers on screen. Someone else signing in gets their own.
  if (owner !== null && own?.owner !== owner) setOwn({ owner, draft: readCompany(owner), edited: false });
  useEffect(() => {
    if (own?.edited) keepCompany(own.owner, own.draft);
  }, [own]);
  if (!own) return null;
  const edit = (next: (d: Draft) => Draft) => setOwn((now) => now && { ...now, draft: next(now.draft), edited: true });
  const { start, company } = own.draft;
  return {
    start,
    company,
    change: (to: (c: FcffInputs) => FcffInputs) => edit((d) => ({ ...d, company: to(d.company) })),
    startFrom: (id: string) => edit(() => startWith(id)),
    /** Null when nothing has been changed. */
    putBack: JSON.stringify(company) === JSON.stringify(startWith(start).company) ? null : () => edit(() => startWith(start)),
  };
}
