// Client-side types of the flow-state Lesson Studio (SPEC 7). The wire shapes are the Zod DTOs of
// @/lib/a2ui/schemas (snake_case, as the course API sends them); these add what the browser keeps.

import type {
  AdaptiveWidgetEvent,
  AssessmentResult,
  CourseAnswerEvent,
  CourseJourneySummary,
  ErrorEvent,
  LearnerCourseState,
  LessonStateEvent,
  PublicAssessment,
  TurnAction,
} from "@/lib/a2ui/schemas";
import type { RagProcessor } from "@/lib/a2ui/catalog";
import type { Turn } from "@/lib/a2ui/useRagChat";

export type {
  AdaptiveWidgetEvent,
  AssessmentGenerateResponse,
  AssessmentGradeResponse,
  AssessmentResult,
  CourseAnswerEvent,
  CourseCatalogResponse,
  CourseTurnRequest,
  LearnerCourseState,
  LessonDetailResponse,
  LessonProgress,
  LessonStateEvent,
  LessonView,
  ProgressResponse,
  PublicAssessment,
  StepProgress,
  StepStatus,
  TurnAction,
} from "@/lib/a2ui/schemas";

/** The two ways to use the studio: a structured lesson, or free questions over the whole corpus. */
export type StudioMode = "course" | "qa";

/**
 * One tutor turn of a lesson. It is a chat Turn (so TurnView and the widget stage render it), plus what the
 * learner did (`kind`, on `stepId`) and the lesson state the server sent back.
 */
export type CourseTurn = Turn & {
  kind: TurnAction;
  /** The concept step the turn was sent for. */
  stepId: string;
  /** The concept step the turn teaches: the next one after an advance, else `stepId`. */
  focusStepId: string;
  lessonState: LessonStateEvent | null;
  /** The course answer frame (the chat answer plus key takeaway, next-action hint, ready-to-advance). */
  courseAnswer: CourseAnswerEvent | null;
  /**
   * The answer's text so far, while the tutor writes it (the turn's answer_delta frames, joined). The thread shows
   * it until the answer frame lands, which empties it; it stays on a turn that failed before its answer.
   */
  streamingText: string;
  /**
   * The adaptive_widget frame of a turn that adapts to a confused learner: its widgets surface shows a simpler
   * widget than the step's own (`previous_widget`), for the reason given. Null on every other turn.
   */
  adaptiveWidget: AdaptiveWidgetEvent | null;
  /** The concept a still_confused turn asked to see simpler, when it named one (a widget's own request does). */
  focusConcept: string | null;
};

/** The mastery test of the open lesson. */
export type ExamSession = {
  /** One per generated test: a retake is a new id, grading keeps it. */
  id: string;
  status: "loading" | "ready" | "grading" | "graded" | "error";
  assessment: PublicAssessment | null;
  /** Renders the LessonAssessmentCard surface the server composed. */
  processor: RagProcessor | null;
  result: AssessmentResult | null;
  nextLessonId: string | null;
  error: ErrorEvent | null;
};

/** What the session reads and writes of the learner's saved progress. */
export type LearnerStateStore = {
  get(): LearnerCourseState;
  /** Null means that the account session closed. A request may otherwise omit its browser state. */
  getForRequest?(): { state: LearnerCourseState | null; owner?: string } | null;
  /**
   * Saves a state the course API returned, and the journey that came with it (a lesson_state frame's, a grade
   * response's). `persisted` says the server stored that state before it answered, so the browser has nothing to
   * send back for it.
   */
  set(state: LearnerCourseState, journey?: CourseJourneySummary, options?: { persisted?: boolean }): void;
};
