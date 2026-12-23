"use client";

// The numbers being valued. The clinic's start again with every visit. A business of their own is kept on this device
// and nowhere else.

import { useEffect, useState } from "react";
import type { QuestionId } from "@/copy/value";
import { CLINIC_VALUATION_INPUTS, evaluateGuidedValuation, OWN_VALUATION_INPUTS } from "@/lib/finance/guidedValuation";
import { STEPS, type Inputs } from "./questions";

export interface Draft {
  inputs: Inputs;
  /** Questions they've been through. Until then we ask, and afterwards their answer is one line among the others. */
  answered: readonly QuestionId[];
}

const EVERY: readonly QuestionId[] = STEPS.flatMap((s) => s.questions.map((q) => q.id));
/** The country is asked again of anyone who filled this in before we asked for it. */
const EVERY_BUT_PLACE = EVERY.filter((id) => id !== "place");
const BLANK: Draft = { inputs: OWN_VALUATION_INPUTS, answered: [] };
const keyFor = (owner: string): string => `diversified:guided-valuation:v1:${owner}`;

/** Something else may have written here, or an earlier version of this page. */
function sameShape(value: unknown, like: unknown): boolean {
  if (typeof like === "number") return Number.isFinite(value);
  if (Array.isArray(like)) return Array.isArray(value) && value.length === like.length && like.every((l, i) => sameShape(value[i], l));
  if (typeof like === "object" && like !== null) return typeof value === "object" && value !== null && Object.entries(like).every(([k, l]) => sameShape((value as Record<string, unknown>)[k], l));
  return typeof value === typeof like;
}

export function readDraft(owner: string): Draft {
  try {
    const kept = JSON.parse(window.localStorage.getItem(keyFor(owner)) ?? "null") as object | null;
    const saved = kept && ({ country: "", ...kept } as Inputs & { answered?: QuestionId[] });
    if (!saved || !sameShape(saved, OWN_VALUATION_INPUTS) || !/^[A-Z]{0,3}$/.test(saved.currency)) return BLANK;
    const { answered, ...inputs } = saved;
    // A draft from before we asked one question at a time was a finished form.
    return { inputs, answered: Array.isArray(answered) ? answered : inputs.revenue > 0 ? EVERY_BUT_PLACE : [] };
  } catch {
    return BLANK;
  }
}

function keepDraft(owner: string, { inputs, answered }: Draft): void {
  try {
    if (answered.length === 0) window.localStorage.removeItem(keyFor(owner));
    else window.localStorage.setItem(keyFor(owner), JSON.stringify({ ...inputs, answered }));
  } catch {
    // Private mode or a full disk. The page still works, it only won't remember.
  }
}

const keptBeforeTax = (b: Inputs): number | null => (b.revenue > 0 ? (evaluateGuidedValuation(b).years[0].ebit / b.revenue) * 100 : null);

/** Until someone says otherwise, the years ahead look like the year they've described. */
export function carryOn(before: Inputs, after: Inputs): Inputs {
  const [was, now] = [keptBeforeTax(before), keptBeforeTax(after)];
  return {
    ...after,
    laterYears: after.laterYears.map((year, n) => {
      const follow = (key: "depreciation" | "equipmentSpending" | "workingCapitalIncrease"): number => (year[key] === before[key] ? after[key] : year[key]);
      const untouched = year.margin === was || year.margin === OWN_VALUATION_INPUTS.laterYears[n].margin;
      return { ...year, depreciation: follow("depreciation"), equipmentSpending: follow("equipmentSpending"), workingCapitalIncrease: follow("workingCapitalIncrease"), margin: untouched ? (now ?? year.margin) : year.margin };
    }) as Inputs["laterYears"],
  };
}

export interface Business {
  inputs: Inputs;
  /** The questions they've been through. For the clinic that's every one. */
  answered: readonly QuestionId[];
  change: (edit: (now: Inputs) => Inputs) => void;
  answer: (id: QuestionId) => void;
  /** Null when there's nothing to undo. */
  startAgain: (() => void) | null;
}

/** `owner` is who is signed in, or null while we don't know yet. Until then there's no `mine` to show. */
export function useBusiness(owner: string | null): { clinic: Business; mine: Business | null } {
  const [clinic, setClinic] = useState<Inputs>(CLINIC_VALUATION_INPUTS);
  const [own, setOwn] = useState<{ owner: string; draft: Draft; edited: boolean } | null>(null);
  // Someone whose sign-in runs out half way keeps their numbers on screen. Someone else signing in gets their own.
  if (owner !== null && own?.owner !== owner) setOwn({ owner, draft: readDraft(owner), edited: false });
  useEffect(() => {
    if (own?.edited) keepDraft(own.owner, own.draft);
  }, [own]);
  const edit = (next: (d: Draft) => Draft) => setOwn((now) => now && { ...now, draft: next(now.draft), edited: true });

  return {
    clinic: { inputs: clinic, answered: EVERY, change: setClinic, answer: () => undefined, startAgain: clinic === CLINIC_VALUATION_INPUTS ? null : () => setClinic(CLINIC_VALUATION_INPUTS) },
    mine: own && {
      inputs: own.draft.inputs,
      answered: own.draft.answered,
      change: (to) => edit((d) => ({ ...d, inputs: carryOn(d.inputs, to(d.inputs)) })),
      answer: (id) => edit((d) => ({ ...d, answered: [...new Set([...d.answered, id])] })),
      startAgain: own.draft.answered.length === 0 ? null : () => edit(() => BLANK),
    },
  };
}
