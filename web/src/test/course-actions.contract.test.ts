import { describe, expect, it } from "vitest";
import fixture from "./fixtures/a2ui-action-responses.json";
import {
  ActionEnvelopeSchema,
  ActionResponseSchema,
  COURSE_ACTION_NAMES,
  CourseActionSchema,
  type ActionName,
  type CourseActionName,
} from "@/lib/a2ui/schemas";

// Envelopes with the exact responses of the Python handler (ragbot.a2ui_composer.handle_a2ui_action).
// tests/test_course_actions.py keeps this fixture equal to what the handler returns.
type FixtureCase = { name: string; envelope: unknown; response: unknown };
const cases = (fixture as { cases: FixtureCase[] }).cases;

function isCourseAction(name: ActionName): name is CourseActionName {
  return (COURSE_ACTION_NAMES as readonly ActionName[]).includes(name);
}

// v2 SPEC §7.3: the "I don't understand" action comes back as the turn action it is.
const COURSE_ACTION_TYPES: Partial<Record<CourseActionName, string>> = {
  request_simpler_widget: "still_confused",
};

describe("action responses captured from the Python handler", () => {
  it("cover every course-flow action and a chat action", () => {
    const names = cases.map(
      (item) => ActionEnvelopeSchema.parse(item.envelope).action.name,
    );
    expect(names.filter(isCourseAction).sort()).toEqual(
      [...COURSE_ACTION_NAMES].sort(),
    );
    expect(names.some((name) => !isCourseAction(name))).toBe(true);
  });

  it.each(cases.map((item) => [item.name, item] as const))(
    "parse the %s response",
    (_name, item) => {
      const { action } = ActionEnvelopeSchema.parse(item.envelope);
      const response = ActionResponseSchema.parse(item.response);
      if (isCourseAction(action.name)) {
        expect(response.course_action?.type).toBe(COURSE_ACTION_TYPES[action.name] ?? action.name);
        expect(response.course_action?.lesson_id).toBe(action.context.lessonId);
      } else {
        expect(item.response).not.toHaveProperty("course_action");
        expect(response.course_action).toBeUndefined();
      }
    },
  );

  it("ask for a simpler widget as a still_confused turn on the step's own concept", () => {
    const simpler = cases.find((item) => item.name === "request_simpler_widget");
    const action = ActionResponseSchema.parse(simpler?.response).course_action;
    if (action?.type !== "still_confused") {
      throw new Error("expected a still_confused course action");
    }
    expect(action.step_id).toBe("cf-04-cost-of-debt-and-wacc--s2");
    expect(action.focus_concept).toBe("Pre-Tax vs. After-Tax Cost of Debt");
  });

  it("narrow course_action by its type", () => {
    const report = cases.find((item) => item.name === "report_widget_interaction");
    const action = ActionResponseSchema.parse(report?.response).course_action;
    if (action?.type !== "report_widget_interaction") {
      throw new Error("expected a report_widget_interaction course action");
    }
    expect(action.widget_interaction.widget_name).toBe("CashFlowTimelineChart");
    expect(action.widget_interaction.baseline_outputs).toEqual({
      enterpriseValue: 1402.2,
      terminalValueShare: 73.4,
    });
  });
});

describe("CourseActionSchema", () => {
  it("rejects an unknown type or a missing field of its type", () => {
    const invalid = [
      { type: "delete_everything", lesson_id: "l" },
      { type: "advance_lesson_step", lesson_id: "l" },
      { type: "submit_lesson_assessment", lesson_id: "l", assessment_id: "a" },
      { type: "report_widget_interaction", lesson_id: "l", step_id: "s" },
      { type: "still_confused", lesson_id: "l", step_id: "s" },
      { type: "request_simpler_widget", lesson_id: "l", step_id: "s", focus_concept: "c" },
    ];
    for (const value of invalid) {
      expect(CourseActionSchema.safeParse(value).success).toBe(false);
    }
  });

  it("leaves chat-action responses valid with or without a null course_action", () => {
    const chat = { messages: [], follow_up_question: null, filter: null };
    expect(ActionResponseSchema.safeParse(chat).success).toBe(true);
    expect(
      ActionResponseSchema.safeParse({ ...chat, course_action: null }).success,
    ).toBe(true);
  });
});
