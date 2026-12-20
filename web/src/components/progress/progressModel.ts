// Pure shaping for /progress: class bars, ideas grouped by class, level counts.
// Only plain fields are kept; dates, confidence numbers and internal statuses
// never leave this module.

import type {
  ConceptMasteryStatus,
  CurriculumOverviewResponse,
  DecisionBriefsResponse,
  MasteryOverviewResponse,
} from "@/generated/api";
import { MASTERY_LEVELS, type MasteryLevel } from "@/copy/labels";

export type ClassBar = {
  key: string;
  number: number;
  title: string;
  done: number;
  total: number;
  percent: number;
};

export type IdeaRow = { key: string; name: string; level: MasteryLevel };

export type ClassIdeas = { key: string; number: number; title: string; ideas: IdeaRow[]; started: boolean };

export type RefreshRow = { key: string; name: string; classNumber: number; lessonId: string | null };

export type LevelCount = { level: MasteryLevel; count: number };

export type ConceptMapSummaryData = {
  totalIdeas: number;
  mastered: number;
  practicing: number;
  newIdeas: number;
  refreshCount: number;
};

export type DecisionBriefEvidenceItem = {
  label: string;
  value: string;
};

export type DecisionBriefRow = {
  key: string;
  classNumber: number;
  labTitle: string;
  ticker: string;
  peerTicker: string | null;
  primaryCall: string;
  secondaryCall: string | null;
  evidencePills: DecisionBriefEvidenceItem[];
  falsifier: string;
  isBaselineSnapshot: boolean;
  revisionCount: number;
};

export function classBars(curriculum: Pick<CurriculumOverviewResponse, "tracks">): ClassBar[] {
  return [...curriculum.tracks]
    .sort((a, b) => a.track.number - b.track.number)
    .map((entry) => {
      const total = Math.max(0, entry.total_count);
      const done = Math.min(Math.max(0, entry.completed_count), total);
      return {
        key: entry.track.track_id,
        number: entry.track.number,
        title: entry.track.title,
        done,
        total,
        percent: total === 0 ? 0 : Math.round((done / total) * 100),
      };
    });
}

function toIdea(concept: ConceptMasteryStatus): IdeaRow {
  return { key: concept.concept_id, name: concept.name, level: concept.level };
}

/** Ideas grouped by class, classes in course order, ideas in the order given. */
export function ideasByClass(concepts: readonly ConceptMasteryStatus[]): ClassIdeas[] {
  const groups = new Map<number, ClassIdeas>();
  for (const concept of concepts) {
    let group = groups.get(concept.track_number);
    if (!group) {
      group = {
        key: concept.track_id,
        number: concept.track_number,
        title: concept.track_title,
        ideas: [],
        started: false,
      };
      groups.set(concept.track_number, group);
    }
    group.ideas.push(toIdea(concept));
    if (concept.level !== "unseen") group.started = true;
  }
  return [...groups.values()].sort((a, b) => a.number - b.number);
}

export function levelCounts(concepts: readonly ConceptMasteryStatus[]): LevelCount[] {
  return [...MASTERY_LEVELS]
    .reverse()
    .map((level) => ({ level, count: concepts.filter((concept) => concept.level === level).length }));
}

export function hasStarted(concepts: readonly ConceptMasteryStatus[]): boolean {
  return concepts.some((concept) => concept.level !== "unseen");
}

export function refreshRows(mastery: Pick<MasteryOverviewResponse, "due_for_refresh">): RefreshRow[] {
  return mastery.due_for_refresh.map((concept) => ({
    key: concept.concept_id,
    name: concept.name,
    classNumber: concept.track_number,
    lessonId: concept.introduced_in_session_id,
  }));
}

export function conceptMapSummary(
  mastery: Pick<MasteryOverviewResponse, "summary">,
): ConceptMapSummaryData {
  return {
    totalIdeas: mastery.summary.total_concepts,
    mastered: mastery.summary.solid_count,
    practicing: mastery.summary.working_count,
    newIdeas: mastery.summary.introduced_count,
    refreshCount: mastery.summary.due_for_refresh_count,
  };
}

export function decisionBriefRows(
  data: Pick<DecisionBriefsResponse, "briefs" | "lab_titles">,
): DecisionBriefRow[] {
  return data.briefs.map((brief) => ({
    key: brief.brief_id,
    classNumber: brief.class_number,
    labTitle: data.lab_titles[brief.lab_id] ?? "Real-World Lab",
    ticker: brief.ticker,
    peerTicker: brief.peer_ticker ?? null,
    primaryCall: brief.verdict.primary_call,
    secondaryCall: brief.verdict.secondary_call ?? null,
    evidencePills: brief.evidence_pills.map((pill) => ({
      label: pill.label,
      value: pill.formatted_value,
    })),
    falsifier: brief.falsifier,
    isBaselineSnapshot: brief.verdict.is_baseline_snapshot,
    revisionCount: brief.revision_count,
  }));
}
