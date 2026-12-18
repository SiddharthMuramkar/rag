import { describe, expect, it } from "vitest";
import {
  buildLessonsModel,
  currentStep,
  lessonHref,
  orderedLessons,
  testHref,
  type LessonItem,
  type LessonsModel,
} from "./lessonsModel";
import { allLessonIds, buildCurriculum, SAMPLE_TRACKS, withProgress } from "./lessonsFixtures";

function itemsOf(model: LessonsModel): LessonItem[] {
  return model.classes.flatMap((item) => item.groups.flatMap((group) => group.lessons));
}

function itemById(model: LessonsModel, id: string): LessonItem {
  const found = itemsOf(model).find((item) => item.lesson.session.session_id === id);
  if (!found) throw new Error(`no lesson ${id}`);
  return found;
}

describe("currentStep", () => {
  it("is the step after the last finished one, capped at the last step", () => {
    expect(currentStep({ completed_beat_count: 0, beat_count: 6 })).toBe(1);
    expect(currentStep({ completed_beat_count: 3, beat_count: 6 })).toBe(4);
    expect(currentStep({ completed_beat_count: 6, beat_count: 6 })).toBe(6);
    expect(currentStep({ completed_beat_count: -2, beat_count: 6 })).toBe(1);
  });

  it("is null when the lesson has no steps", () => {
    expect(currentStep({ completed_beat_count: 0, beat_count: 0 })).toBeNull();
  });
});

describe("links", () => {
  it("encodes lesson and short-test ids", () => {
    expect(lessonHref("session.1_00_preview")).toBe("/learn/session.1_00_preview");
    expect(lessonHref("a b/c")).toBe("/learn/a%20b%2Fc");
    expect(testHref("att 1")).toBe("/test/att%201");
  });
});

describe("orderedLessons", () => {
  it("orders by class number, then lesson order, whatever order the API sends", () => {
    const data = buildCurriculum();
    data.tracks.reverse();
    data.tracks.forEach((track) => track.modules.forEach((group) => group.sessions.reverse()));
    expect(orderedLessons(data).map(({ lesson }) => lesson.session.session_id)).toEqual(
      allLessonIds(SAMPLE_TRACKS),
    );
  });
});

describe("buildLessonsModel statuses", () => {
  it("maps completed to done, open to next and closed to locked", () => {
    const tracks = withProgress(SAMPLE_TRACKS, {
      "session.1_00_preview": { completed: true },
      "session.1_01_overview": { started: true, doneBeats: 2 },
    });
    const model = buildLessonsModel(buildCurriculum(tracks));
    expect(itemById(model, "session.1_00_preview").status).toBe("done");
    expect(itemById(model, "session.1_01_overview").status).toBe("next");
    expect(itemById(model, "session.2_01_data").status).toBe("locked");
  });

  it("opens every unfinished lesson when everything is unlocked", () => {
    const model = buildLessonsModel(buildCurriculum(SAMPLE_TRACKS, { unlockAll: true }));
    expect(new Set(itemsOf(model).map((item) => item.status))).toEqual(new Set(["next"]));
  });

  it("names the lesson just before, across class boundaries", () => {
    const model = buildLessonsModel(buildCurriculum());
    expect(itemById(model, "session.1_00_preview").previousTitle).toBeNull();
    expect(itemById(model, "session.2_01_data").previousTitle).toBe(
      "1. Financial Statements: An Overview",
    );
    expect(itemById(model, "session.4_01_risk").previousTitle).toBe("2. Describing Data");
  });
});

describe("buildLessonsModel classes", () => {
  it("keeps class counts from the API and sorts classes by number", () => {
    const tracks = withProgress(SAMPLE_TRACKS, { "session.1_00_preview": { completed: true } });
    const model = buildLessonsModel(buildCurriculum(tracks));
    expect(model.classes.map((item) => item.trackId)).toEqual([
      "track.1_accounting",
      "track.2_statistics",
      "track.4_corporate_finance",
    ]);
    expect(model.classes[0]).toMatchObject({ title: "Accounting", doneCount: 1, totalCount: 2 });
  });

  it("only titles groups when a class has more than one", () => {
    const model = buildLessonsModel(buildCurriculum());
    expect(model.classes[0].groups.map((group) => group.title)).toEqual([null]);
    expect(model.classes[2].groups.map((group) => group.title)).toEqual([
      "Hurdle Rates",
      "Dividend Policy",
    ]);
  });
});

describe("buildLessonsModel resume", () => {
  it("offers the first lesson to a new learner", () => {
    const model = buildLessonsModel(buildCurriculum());
    expect(model.resume).toMatchObject({ kind: "first", classTitle: "Accounting" });
    expect(model.resume?.kind === "first" && model.resume.lesson.session.session_id).toBe(
      "session.1_00_preview",
    );
    expect(model.openTrackId).toBe("track.1_accounting");
  });

  it("continues the resume lesson with its current step", () => {
    const tracks = withProgress(SAMPLE_TRACKS, {
      "session.1_00_preview": { completed: true },
      "session.1_01_overview": { completed: true },
      "session.2_01_data": { started: true, doneBeats: 2 },
    });
    const model = buildLessonsModel(buildCurriculum(tracks));
    expect(model.resume).toMatchObject({ kind: "continue", classTitle: "Statistics", step: 3 });
    expect(model.openTrackId).toBe("track.2_statistics");
  });

  it("says everything is done once every lesson is finished", () => {
    const done = Object.fromEntries(allLessonIds(SAMPLE_TRACKS).map((id) => [id, { completed: true }]));
    const model = buildLessonsModel(buildCurriculum(withProgress(SAMPLE_TRACKS, done)));
    expect(model.resume).toEqual({ kind: "done" });
    expect(model.openTrackId).toBe("track.4_corporate_finance");
  });

  it("shows no card when the resume lesson is unknown", () => {
    const tracks = withProgress(SAMPLE_TRACKS, { "session.1_00_preview": { completed: true } });
    const model = buildLessonsModel(buildCurriculum(tracks, { resumeId: "session.missing" }));
    expect(model.resume).toBeNull();
    expect(model.openTrackId).toBeNull();
  });

  it("shows no card for an empty course", () => {
    const model = buildLessonsModel(buildCurriculum([]));
    expect(model).toEqual({ classes: [], resume: null, openTrackId: null });
  });
});
