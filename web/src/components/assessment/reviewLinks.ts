// Builds review links and answer-key-free tutor review handoff URLs for the
// short-test result screen. Routes missed items to /learn/{target_session_id}
// with concept and rung query params (and optional step id on legacy lessons).

import type {
  AssessmentResultView,
  AssessmentReviewHandoffResponse,
  ReviewHandoffView,
} from "@/generated/api";
import { bffPost } from "@/lib/bff";

export interface ReviewLink {
  /** Stable React key (not shown). */
  key: string;
  /** The grader's plain sentence for this gap. Course text. */
  summary: string;
  href: string;
  /** True when the link opens a specific step, false for the lesson start. */
  toStep: boolean;
}

const RUBRIC_POINTS_RE =
  /[ \t]*(?:\(\s*\d+\s*\/\s*\d+(?:\s*(?:pts?|points?))?\s*\)|\b\d+\s*\/\s*\d+\s*(?:pts?|points?)\b)/gi;

export function stripRubricPoints(text: string): string {
  return text.replace(RUBRIC_POINTS_RE, "").replace(/[ \t]{2,}/g, " ").trim();
}

export function lessonHref(sessionId: string): string {
  return `/learn/${encodeURIComponent(sessionId)}`;
}

export function stepHref(sessionId: string, beatId: string): string {
  return `${lessonHref(sessionId)}?beat=${encodeURIComponent(beatId)}`;
}

export function reviewHandoffHref(handoff: ReviewHandoffView): string {
  const params = new URLSearchParams({
    concept: handoff.concept_id,
    rung: String(handoff.target_rung),
  });
  if (handoff.target_beat_id) {
    params.set("beat", handoff.target_beat_id);
  }
  return `${lessonHref(handoff.target_session_id)}?${params.toString()}`;
}

export function dedupeReviewHandoffs(handoffs: readonly ReviewHandoffView[]): ReviewHandoffView[] {
  const seen = new Set<string>();
  const unique: ReviewHandoffView[] = [];
  for (const handoff of handoffs) {
    const key = `${handoff.target_session_id}::${handoff.concept_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(handoff);
  }
  return unique;
}

export function recordReviewHandoff(
  assessmentId: string,
  handoff: Pick<ReviewHandoffView, "concept_id" | "item_id">,
): Promise<AssessmentReviewHandoffResponse> {
  return bffPost<AssessmentReviewHandoffResponse>(
    `/api/assessment/${encodeURIComponent(assessmentId)}/review-handoff`,
    {
      concept_id: handoff.concept_id,
      item_id: handoff.item_id,
    },
  );
}

export function buildReviewLinks(
  result: Pick<AssessmentResultView, "session_id" | "concept_breakdown">,
): ReviewLink[] {
  const seenSummaries = new Set<string>();
  const links: ReviewLink[] = [];
  for (const entry of result.concept_breakdown) {
    if (entry.status !== "gap") continue;
    const summary = stripRubricPoints(entry.summary);
    const dedupKey = summary.toLowerCase();
    if (dedupKey && seenSummaries.has(dedupKey)) continue;
    if (dedupKey) seenSummaries.add(dedupKey);
    const beat = entry.remediation_beat_ids[0];
    links.push({
      key: entry.concept_id,
      summary,
      href: beat ? stepHref(result.session_id, beat) : lessonHref(result.session_id),
      toStep: Boolean(beat),
    });
  }
  return links;
}
