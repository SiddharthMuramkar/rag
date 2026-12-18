"use client";

// Glass side sheet with a plain definition of one idea, what to learn first,
// and the learner's progress on it. Escape or the backdrop closes it; focus is
// trapped inside while open and returns to the chip that opened it.

import { X } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import type { ConceptCardResponse } from "@/generated/api";
import type { Concept } from "@/generated/domain";
import { bffGet } from "@/lib/bff";
import { masteryLabel } from "@/copy/labels";
import { CONCEPT_SHEET, LESSON_PAGE } from "@/copy/lesson";

export interface ConceptSheetProps {
  conceptId: string | null;
  onClose: () => void;
  onSelectConcept: (conceptId: string) => void;
}

type Loaded = { id: string; card: ConceptCardResponse | null; failed: boolean };

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function conceptCardPath(conceptId: string): string {
  return `/api/curriculum/concepts/${encodeURIComponent(conceptId)}`;
}

export function ConceptSheet({ conceptId, onClose, onSelectConcept }: ConceptSheetProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const sheetRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const open = conceptId !== null;

  useEffect(() => {
    if (!conceptId) return;
    const controller = new AbortController();
    bffGet<ConceptCardResponse>(conceptCardPath(conceptId), { signal: controller.signal }).then(
      (card) => setLoaded({ id: conceptId, card, failed: false }),
      (error: unknown) => {
        if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) return;
        setLoaded({ id: conceptId, card: null, failed: true });
      },
    );
    return () => controller.abort();
  }, [conceptId, reloadTick]);

  // Remember the opener once per open, restore on close.
  useEffect(() => {
    if (!open) return;
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement ? active : null;
    return () => {
      const opener = openerRef.current;
      if (opener && opener.isConnected) opener.focus();
    };
  }, [open]);

  // Focus the close button on open and whenever switching to a related concept.
  useEffect(() => {
    if (!conceptId) return;
    closeRef.current?.focus();
  }, [conceptId]);

  // Keep Escape and Tab focus trapping working even if focus moves outside the dialog.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;
      const sheet = sheetRef.current;
      const nodes = Array.from(sheet?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
      if (nodes.length === 0) {
        event.preventDefault();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      const active = document.activeElement;
      if (!sheet?.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!conceptId) return null;

  const current = loaded?.id === conceptId ? loaded : null;
  const card = current?.card ?? null;

  return (
    <div className="fixed inset-0 z-50">
      <div data-testid="concept-sheet-backdrop" aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-black/25" />
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="concept-sheet"
        className="lg-glass-sheet absolute inset-y-2 right-2 flex w-[calc(100%-1rem)] max-w-[400px] flex-col overflow-hidden rounded-[22px]"
      >
        <div className="flex items-center justify-end px-4 pt-3">
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label={CONCEPT_SHEET.close}
            className="lg-btn-icon inline-flex h-8 w-8 items-center justify-center rounded-full"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 pb-6">
          {!current ? (
            <p id={titleId} role="status" className="text-[14px] text-[var(--ink-2)]">
              {CONCEPT_SHEET.loading}
            </p>
          ) : current.failed || !card ? (
            <div role="alert" className="space-y-3">
              <p id={titleId} className="text-[14px] text-[var(--ink)]">
                {CONCEPT_SHEET.loadError}
              </p>
              <button type="button" onClick={() => setReloadTick((n) => n + 1)} className="lg-btn-glass h-9 px-4 text-[13px] font-medium">
                {LESSON_PAGE.tryAgain}
              </button>
            </div>
          ) : (
            <ConceptCardBody card={card} titleId={titleId} onClose={onClose} onSelectConcept={onSelectConcept} />
          )}
        </div>
      </div>
    </div>
  );
}

function ConceptCardBody({
  card,
  titleId,
  onClose,
  onSelectConcept,
}: {
  card: ConceptCardResponse;
  titleId: string;
  onClose: () => void;
  onSelectConcept: (conceptId: string) => void;
}) {
  const { concept } = card;
  return (
    <>
      <div className="space-y-2">
        <h2 id={titleId} data-course-content className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[var(--ink)]">
          {concept.name}
        </h2>
        <p data-course-content className="text-[15px] leading-[1.6] text-[var(--ink)]">
          {concept.plain_definition}
        </p>
        <p className="text-[13px] text-[var(--ink-2)]">
          {CONCEPT_SHEET.yourProgress}{" "}
          <span data-testid="concept-mastery" className="font-semibold text-[var(--ink)]">
            {masteryLabel(card.mastery.level)}
          </span>
        </p>
      </div>

      {concept.abbreviations.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[13px] font-medium text-[var(--muted)]">{CONCEPT_SHEET.alsoWrittenAs}</p>
          <p data-course-content className="text-[14px] text-[var(--ink)]">
            {concept.abbreviations.join(", ")}
          </p>
        </div>
      ) : null}

      <ConceptChips label={CONCEPT_SHEET.learnFirst} concepts={card.prerequisites} onSelect={onSelectConcept} />

      {concept.introduced_in_session_id && card.introduced_in_session_title ? (
        <div className="space-y-1.5">
          <p className="text-[13px] font-medium text-[var(--muted)]">{CONCEPT_SHEET.taughtIn}</p>
          <Link
            href={`/learn/${encodeURIComponent(concept.introduced_in_session_id)}`}
            onClick={onClose}
            data-course-content
            className="inline-flex min-h-[28px] items-center py-0.5 text-[14px] font-medium text-[var(--blue)] underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--blue)]"
          >
            {card.introduced_in_session_title}
          </Link>
        </div>
      ) : null}

      <ConceptChips label={CONCEPT_SHEET.leadsTo} concepts={card.dependents} onSelect={onSelectConcept} />
    </>
  );
}

function ConceptChips({
  label,
  concepts,
  onSelect,
}: {
  label: string;
  concepts: readonly Concept[];
  onSelect: (conceptId: string) => void;
}) {
  if (concepts.length === 0) return null;
  return (
    <div className="space-y-2">
      <p className="text-[13px] font-medium text-[var(--muted)]">{label}</p>
      <ul className="flex flex-wrap gap-1.5">
        {concepts.map((item) => (
          <li key={item.concept_id}>
            <button
              type="button"
              onClick={() => onSelect(item.concept_id)}
              data-course-content
              className="lg-glass-pill px-3 py-1 text-[13px] text-[var(--ink)] hover:text-[var(--blue)]"
            >
              {item.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
