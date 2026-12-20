// Typed test data for /progress. Raw ids, dates and confidence numbers are
// filled in on purpose: tests check that none of them reaches the screen.

import type {
  ConceptMasteryStatus,
  CurriculumOverviewResponse,
  DecisionBriefsResponse,
  LabMilestoneOverview,
  MasteryOverviewResponse,
  TrackOverview,
} from "@/generated/api";
import type { ConceptMapProps } from "@/generated/widgets";

type Level = ConceptMasteryStatus["level"];
type TrackNumber = TrackOverview["track"]["number"];

export function track(
  number: TrackNumber,
  title: string,
  done: number,
  total: number,
  labs: LabMilestoneOverview[] = [],
): TrackOverview {
  return {
    track: { track_id: `track.${number}_class`, number, title, purpose: `${title} purpose`, module_ids: [] },
    modules: [],
    labs,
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

export function buildConceptMapProps(
  concepts: ConceptMasteryStatus[] = CONCEPTS,
): ConceptMapProps {
  const trackMap = new Map<string, { track_id: string; number: TrackNumber; title: string }>();
  for (const c of concepts) {
    if (!trackMap.has(c.track_id)) {
      trackMap.set(c.track_id, {
        track_id: c.track_id,
        number: c.track_number as TrackNumber,
        title: c.track_title,
      });
    }
  }
  const nodes = concepts.map((c, idx) => ({
    concept_id: c.concept_id,
    name: c.name,
    track_id: c.track_id,
    track_number: c.track_number,
    plain_definition: c.plain_definition,
    difficulty: c.difficulty,
    level: c.level,
    status: c.status,
    effective_confidence: c.effective_confidence,
    decay_status: c.decay_status,
    needs_resurfacing: c.needs_resurfacing,
    evidence_count: c.evidence_count,
    introduced_in_session_id: c.introduced_in_session_id,
    unmet_prerequisite_ids: c.unmet_prerequisite_ids,
    is_current: idx === 0,
    is_callback: false,
  }));
  const edges =
    nodes.length >= 2
      ? [
          {
            prerequisite_id: nodes[0].concept_id,
            dependent_id: nodes[nodes.length - 1].concept_id,
            reason: "Earlier accounting statements feed directly into later quantitative analysis.",
            cross_track: nodes[0].track_id !== nodes[nodes.length - 1].track_id,
          },
        ]
      : [];
  return {
    title: "Your Concept Map — Mastery & Cross-Track Weave",
    explanation:
      "Click any concept to inspect what it builds on, what it unlocks, and whether it is worth a refresh.",
    tracks: [...trackMap.values()].sort((a, b) => a.number - b.number),
    nodes,
    edges,
    selected_concept_id: nodes[0]?.concept_id ?? "concept.balance_sheet",
    current_concept_id: nodes[0]?.concept_id ?? null,
    highlight_cross_track_only: false,
  };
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
      solid_count: concepts.filter((c) => c.level === "solid").length,
      working_count: concepts.filter((c) => c.level === "working").length,
      introduced_count: concepts.filter((c) => c.level === "introduced").length,
      unseen_count: concepts.filter((c) => c.level === "unseen").length,
      frontier_count: concepts.filter((c) => c.is_frontier).length,
      locked_count: concepts.filter((c) => c.is_locked).length,
      due_for_refresh_count: due.length,
    },
    concepts,
    due_for_refresh: due,
    recent_evidence: [],
    concept_map_mount: {
      widget: "ConceptMap",
      props: buildConceptMapProps(concepts) as unknown as Record<string, unknown>,
      anchor: "inline",
      interactive: true,
      report_events: false,
    },
  };
}

export function buildBriefs(
  overrides: Partial<DecisionBriefsResponse> = {},
): DecisionBriefsResponse {
  return {
    anchor_company: null,
    briefs: [],
    lab_titles: {
      "lab.1_1": "Lab 1.1: Follow the Cash — Profit vs. Bank Cash",
      "lab.1_2": "Lab 1.2: The Reality Check — Adjusted ROIC & Debt Safety",
    },
    ...overrides,
  };
}
