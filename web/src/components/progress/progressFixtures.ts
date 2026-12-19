// Typed test data for /progress. Raw ids, dates and confidence numbers are
// filled in on purpose: tests check that none of them reaches the screen.

import type {
  ConceptMasteryStatus,
  CurriculumOverviewResponse,
  MasteryOverviewResponse,
  TrackOverview,
} from "@/generated/api";

type Level = ConceptMasteryStatus["level"];
type TrackNumber = TrackOverview["track"]["number"];

export function track(number: TrackNumber, title: string, done: number, total: number): TrackOverview {
  return {
    track: { track_id: `track.${number}_class`, number, title, purpose: `${title} purpose`, module_ids: [] },
    modules: [],
    completed_count: done,
    total_count: total,
    unlocked: number === 1 || done > 0,
  };
}

export function concept(
  id: string,
  name: string,
  trackNumber: TrackNumber,
  trackTitle: string,
  level: Level,
  lessonId: string | null = `session.${trackNumber}_1_intro`,
): ConceptMasteryStatus {
  const seen = level !== "unseen";
  return {
    concept_id: id,
    name,
    track_id: `track.${trackNumber}_class`,
    track_number: trackNumber,
    track_title: trackTitle,
    plain_definition: `${name} in plain words.`,
    difficulty: 2,
    introduced_in_session_id: lessonId,
    level,
    status: level === "unseen" ? "frontier" : level,
    stored_confidence: seen ? 0.82 : 0,
    effective_confidence: seen ? 0.61 : 0,
    decay_status: seen ? "due" : "unseen",
    days_since_seen: seen ? 12.4 : null,
    days_until_due: seen ? 0 : null,
    needs_resurfacing: seen,
    last_seen: seen ? "2026-12-01T09:30:00Z" : null,
    decay_due_at: seen ? "2026-12-10T09:30:00Z" : null,
    evidence_count: seen ? 3 : 0,
    review_stage: 0,
    is_frontier: !seen,
    is_locked: false,
    unmet_prerequisite_ids: [],
    prerequisite_ids: [],
    dependent_ids: [],
  };
}

export const ACCOUNTING = "Accounting Basics";
export const STATISTICS = "Statistics for Finance";

export const CONCEPTS: ConceptMasteryStatus[] = [
  concept("concept.balance_sheet", "The balance sheet", 1, ACCOUNTING, "solid"),
  concept("concept.income_statement", "The income statement", 1, ACCOUNTING, "working"),
  concept("concept.cash_flow", "Cash flow", 1, ACCOUNTING, "introduced"),
  concept("concept.std_dev", "Standard deviation", 2, STATISTICS, "unseen", null),
];

export function buildCurriculum(tracks: TrackOverview[] = [track(1, ACCOUNTING, 3, 5), track(2, STATISTICS, 0, 4)]): CurriculumOverviewResponse {
  return { tracks, concepts: [], mastery: {}, unlock_all: false, resume_session_id: null };
}

export function buildMastery(
  concepts: ConceptMasteryStatus[] = CONCEPTS,
  due: ConceptMasteryStatus[] = [concepts[1]],
): MasteryOverviewResponse {
  return {
    user_id: "user_01PRIVATE",
    evaluated_at: "2026-12-16T10:00:00Z",
    summary: {
      total_concepts: concepts.length,
      solid_count: 1,
      working_count: 1,
      introduced_count: 1,
      unseen_count: 1,
      frontier_count: 1,
      locked_count: 0,
      due_for_refresh_count: due.length,
    },
    concepts,
    due_for_refresh: due,
    recent_evidence: [],
    concept_map_mount: { widget: "ConceptMap", props: {}, anchor: "inline", interactive: true, report_events: false },
  };
}
