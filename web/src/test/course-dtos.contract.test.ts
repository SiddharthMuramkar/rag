import { describe, expect, it } from "vitest";
import type { z } from "zod";
import fixture from "./fixtures/course-api-responses.json";
import {
  AdaptiveWidgetEventSchema,
  AnswerDeltaEventSchema,
  AssessmentGenerateResponseSchema,
  AssessmentGradeRequestSchema,
  AssessmentGradeResponseSchema,
  CourseAnswerEventSchema,
  CourseCatalogResponseSchema,
  CourseTurnRequestSchema,
  FOCUS_CONCEPT_MAX_CHARS,
  INTERACTION_KEY_MAX_CHARS,
  INTERACTION_MAX_ENTRIES,
  INTERACTION_TEXT_MAX_CHARS,
  JourneyResponseSchema,
  LearnerCourseStateSchema,
  LessonAssessmentCardSchema,
  LessonDetailResponseSchema,
  LessonStateEventSchema,
  LessonTurnRequestSchema,
  PreferencesRequestSchema,
  PreferencesResponseSchema,
  ProgressResponseSchema,
  ProgressSaveRequestSchema,
  SHOWN_WIDGET_MAX_CHARS,
  SHOWN_WIDGETS_MAX,
  WidgetInteractionEventSchema,
} from "@/lib/a2ui/schemas";

// One response of each course endpoint, captured from the offline server (tests/test_contract_sync.py keeps
// the capture's shape equal to the server's). Each must parse, and parse to itself: a zod object drops a key
// it does not define, so a field the web schema lacks would make the parsed value differ.
const responses = fixture as Record<string, unknown>;

const SCHEMAS: Record<string, z.ZodTypeAny> = {
  catalog: CourseCatalogResponseSchema,
  lesson_detail: LessonDetailResponseSchema,
  answer_delta: AnswerDeltaEventSchema,
  lesson_state: LessonStateEventSchema,
  answer: CourseAnswerEventSchema,
  adaptive_widget: AdaptiveWidgetEventSchema,
  assessment_generate: AssessmentGenerateResponseSchema,
  assessment_grade: AssessmentGradeResponseSchema,
  progress_get: ProgressResponseSchema,
  progress_post: ProgressResponseSchema,
  journey_get: JourneyResponseSchema,
  preferences_post: PreferencesResponseSchema,
};

describe("course API responses captured from the offline server", () => {
  it("cover every course endpoint", () => {
    expect(Object.keys(responses).sort()).toEqual(Object.keys(SCHEMAS).sort());
  });

  it.each(Object.keys(SCHEMAS))("parse the %s response with nothing left out", (name) => {
    const parsed = SCHEMAS[name].parse(responses[name]);
    expect(parsed).toEqual(responses[name]);
  });

  it("send a mastery test card that parses as the widget's props, without an answer key", () => {
    const generated = AssessmentGenerateResponseSchema.parse(responses.assessment_generate);
    const update = generated.surface_messages.find(
      (message) => typeof message === "object" && message !== null && "updateComponents" in message,
    ) as { updateComponents: { components: Array<Record<string, unknown>> } };
    const card = update.updateComponents.components.find(
      (component) => component.component === "LessonAssessmentCard",
    );
    expect(card).toBeDefined();
    const props = LessonAssessmentCardSchema.parse(card);
    expect(props.questions.map((question) => question.id)).toEqual(
      generated.assessment.questions.map((question) => question.id),
    );
    expect(JSON.stringify(generated)).not.toMatch(/correct_option_id|expected_numeric|"explanation"/);
  });
});

describe("course request schemas", () => {
  const state = LearnerCourseStateSchema.parse({});

  it("fill a browser-built learner state with the server's defaults", () => {
    expect(state).toEqual({
      schema_version: 2,
      learner_id: "default",
      lessons: {},
      last_lesson_id: null,
      unlock_all_mode: false,
      world_context: "",
      weak_concepts: {},
      active_detour: null,
    });
    const lesson = LearnerCourseStateSchema.parse({ lessons: { l: { lesson_id: "l" } } }).lessons.l;
    expect(lesson.status).toBe("not_started");
    expect(lesson.steps).toEqual({});
    expect(lesson.best_score).toBe(0);
  });

  it("reject a key the server does not define, as the server does", () => {
    const turn = { lesson_id: "l", step_id: "l--s1", action: "start_step" };
    expect(CourseTurnRequestSchema.safeParse(turn).success).toBe(true);
    expect(CourseTurnRequestSchema.safeParse({ ...turn, stepId: "x" }).success).toBe(false);
    expect(CourseTurnRequestSchema.safeParse({ ...turn, action: "jump" }).success).toBe(false);
    expect(ProgressSaveRequestSchema.safeParse({ state, extra: 1 }).success).toBe(false);
    expect(PreferencesRequestSchema.safeParse({ unlock_all_mode: true }).success).toBe(true);
    expect(PreferencesRequestSchema.safeParse({ unlock_all_mode: "yes" }).success).toBe(false);
    expect(PreferencesRequestSchema.safeParse({ unlock_all_mode: true, extra: 1 }).success).toBe(false);
  });

  it("take a lesson turn with its lesson in the path, and a welcome without a step", () => {
    expect(LessonTurnRequestSchema.safeParse({ action: "welcome_lesson" }).success).toBe(true);
    const confused = { step_id: "l--s1", action: "still_confused", focus_concept: "WACC" };
    expect(LessonTurnRequestSchema.safeParse(confused).success).toBe(true);
    expect(LessonTurnRequestSchema.safeParse({ ...confused, lesson_id: "l" }).success).toBe(false);
    const long = { ...confused, focus_concept: "x".repeat(FOCUS_CONCEPT_MAX_CHARS + 1) };
    expect(LessonTurnRequestSchema.safeParse(long).success).toBe(false);
  });

  it("bound a graded submission to 1-50 finite answers", () => {
    const answer = { question_id: "q1", selected_option_id: "a", numeric_value: null };
    const request = { lesson_id: "l", assessment_id: "a1", answers: [answer] };
    expect(AssessmentGradeRequestSchema.safeParse(request).success).toBe(true);
    expect(AssessmentGradeRequestSchema.safeParse({ ...request, answers: [] }).success).toBe(false);
    expect(
      AssessmentGradeRequestSchema.safeParse({ ...request, answers: Array(51).fill(answer) }).success,
    ).toBe(false);
    const infinite = { ...answer, selected_option_id: null, numeric_value: Infinity };
    expect(AssessmentGradeRequestSchema.safeParse({ ...request, answers: [infinite] }).success).toBe(false);
  });
});

describe("WidgetInteractionEventSchema bounds", () => {
  const event = {
    widget_name: "CapitalStructureCurveChart",
    interaction_type: "slider_change",
    summary: "Moved the debt ratio to 30%.",
    inputs: { debtRatio: 30 },
    outputs: { wacc: 8.2, creditRating: "A" },
  };

  it("accepts an event of any of the 17 widgets, defaulting its baseline", () => {
    const parsed = WidgetInteractionEventSchema.parse(event);
    expect(parsed.baseline_outputs).toEqual({});
  });

  it("rejects an unknown widget, a non-finite number, and anything past a bound", () => {
    const entries = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_, index) => [`k${index}`, index]));
    const invalid = [
      { ...event, widget_name: "NoSuchWidget" },
      { ...event, inputs: { debtRatio: Infinity } },
      { ...event, inputs: entries(INTERACTION_MAX_ENTRIES + 1) },
      { ...event, inputs: { ["k".repeat(INTERACTION_KEY_MAX_CHARS + 1)]: 1 } },
      { ...event, inputs: { "": 1 } },
      { ...event, outputs: { note: "x".repeat(INTERACTION_TEXT_MAX_CHARS + 1) } },
    ];
    for (const value of invalid) {
      expect(WidgetInteractionEventSchema.safeParse(value).success).toBe(false);
    }
    expect(
      WidgetInteractionEventSchema.safeParse({ ...event, inputs: entries(INTERACTION_MAX_ENTRIES) }).success,
    ).toBe(true);
  });
});

// The V2-A1 contracts between the course API and the studio: the widgets a step has shown (so that "I don't
// understand" rotates), the grade response that is already stored, and the answer_delta that starts over.
describe("the V2-A1 course contracts", () => {
  const LESSON_ID = "fin-05-equity-and-option-basics";
  const turn = { action: "still_confused", step_id: `${LESSON_ID}--s1` };

  it("sends shown_widgets on both turn routes, within the server's bounds", () => {
    const shown = ["CashFlowTimelineChart", "FormulaBreakdownCard"];
    for (const schema of [LessonTurnRequestSchema, CourseTurnRequestSchema]) {
      const body = { ...turn, lesson_id: LESSON_ID, shown_widgets: shown };
      const request = schema === LessonTurnRequestSchema ? { ...turn, shown_widgets: shown } : body;
      expect(schema.parse(request)).toEqual(request);
      // Absent, null and empty all mean "nothing shown yet".
      for (const none of [undefined, null, []]) {
        expect(schema.safeParse({ ...request, shown_widgets: none }).success).toBe(true);
      }
      // The server answers 422 past 32 names, for an empty name and for one over 64 characters.
      const tooMany = Array.from({ length: SHOWN_WIDGETS_MAX + 1 }, (_, index) => `Widget${index}`);
      expect(schema.safeParse({ ...request, shown_widgets: tooMany.slice(1) }).success).toBe(true);
      expect(schema.safeParse({ ...request, shown_widgets: tooMany }).success).toBe(false);
      expect(schema.safeParse({ ...request, shown_widgets: [""] }).success).toBe(false);
      expect(schema.safeParse({ ...request, shown_widgets: ["x".repeat(SHOWN_WIDGET_MAX_CHARS + 1)] }).success).toBe(false);
      // The requests stay strict: a field the server does not know is still refused here.
      expect(schema.safeParse({ ...request, shown: shown }).success).toBe(false);
    }
    expect(SHOWN_WIDGETS_MAX).toBe(32);
    expect(SHOWN_WIDGET_MAX_CHARS).toBe(64);
  });

  it("keeps the journey and the persisted flag of a grade response, and reads one without them", () => {
    const captured = responses.assessment_grade as Record<string, unknown>;
    const journey = (responses.journey_get as { journey: unknown }).journey;
    const stored = AssessmentGradeResponseSchema.parse({ ...captured, journey, persisted: true });
    expect(stored.journey).toEqual(journey);
    expect(stored.persisted).toBe(true);
    expect(AssessmentGradeResponseSchema.parse({ ...captured, journey, persisted: false }).persisted).toBe(false);

    // A server that predates them: the response still parses, and says nothing about being stored.
    const older = Object.fromEntries(
      Object.entries(captured).filter(([key]) => key !== "journey" && key !== "persisted"),
    );
    const parsed = AssessmentGradeResponseSchema.parse(older);
    expect(parsed).toEqual(older);
    expect(parsed.persisted).toBeUndefined();
    expect(AssessmentGradeResponseSchema.safeParse({ ...older, persisted: "yes" }).success).toBe(false);
    expect(AssessmentGradeResponseSchema.safeParse({ ...older, journey: { learner_id: 7 } }).success).toBe(false);
  });

  it("reads an answer_delta frame with or without the reset flag", () => {
    expect(AnswerDeltaEventSchema.parse({ delta: "word " })).toEqual({ delta: "word " });
    expect(AnswerDeltaEventSchema.parse({ delta: "", reset: true })).toEqual({ delta: "", reset: true });
    expect(AnswerDeltaEventSchema.safeParse({ delta: "", reset: "yes" }).success).toBe(false);
  });
});
