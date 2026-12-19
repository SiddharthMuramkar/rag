import { describe, expect, it } from "vitest";
import {
  ACCRUAL_V2_SNAPSHOT,
  BASE_STATE,
  BEATS,
  CLINIC_V2_SNAPSHOT,
  V2_RUNGS,
  makeV2LadderState,
} from "./lessonFixtures";
import {
  activeRungNumber,
  buildLessonTurnPayload,
  completedRungCount,
  finalRungNumber,
  isOnFinalRung,
  isV2Ladder,
  parseRungFromBeatId,
  parseRungParam,
  reduceSseVisualFrame,
  resolveTargetBeatForConcept,
  resolveTargetRung,
} from "./ladderControls";
import {
  extractInputMap,
  formatVisualActionMessage,
  resolveSurfaceMathSync,
} from "./visualState";

describe("ladderControls", () => {
  it("parses rung query parameters and rung beat identifiers cleanly", () => {
    expect(parseRungParam("1")).toBe(1);
    expect(parseRungParam("2")).toBe(2);
    expect(parseRungParam("3")).toBe(3);
    expect(parseRungParam("4")).toBeNull();
    expect(parseRungParam(null)).toBeNull();

    expect(parseRungFromBeatId("rung_1")).toBe(1);
    expect(parseRungFromBeatId("rung.2")).toBe(2);
    expect(parseRungFromBeatId("RUNG-3")).toBe(3);
    expect(parseRungFromBeatId("beat.1_02_income_statements.rung_2")).toBe(2);
    expect(parseRungFromBeatId("beat.1_02_01_revenue")).toBeNull();
  });

  it("resolves target rung or v1 beat from ?rung= and ?concept= deep links", () => {
    expect(resolveTargetRung(V2_RUNGS, 3, null)).toBe(3);
    expect(resolveTargetRung(V2_RUNGS, null, "concept.operating_expenses")).toBe(2);
    expect(resolveTargetRung(V2_RUNGS, null, "concept.unknown")).toBeNull();

    expect(resolveTargetBeatForConcept(BEATS, "concept.operating_expenses")).toBe("beat.1_02_02_expenses");
    expect(resolveTargetBeatForConcept(BEATS, "concept.unknown")).toBeNull();
  });

  it("computes active rung, final rung, and completed rung count for v2_ladder", () => {
    expect(isV2Ladder(BASE_STATE)).toBe(false);
    const v2 = makeV2LadderState();
    expect(isV2Ladder(v2)).toBe(true);
    expect(activeRungNumber(v2)).toBe(1);
    expect(finalRungNumber(v2)).toBe(3);
    expect(isOnFinalRung(v2)).toBe(false);
    expect(completedRungCount(v2)).toBe(0);

    const onRung2 = makeV2LadderState({ progress: { ...v2.progress, active_rung: 2 } });
    expect(completedRungCount(onRung2)).toBe(1);

    const done = makeV2LadderState({ session_completed: true });
    expect(completedRungCount(done)).toBe(3);
  });

  it("strips v2-only keys on v1_beats payloads and preserves visual_context + concept_id cleanly on v2_ladder", () => {
    const v1Body = buildLessonTurnPayload(
      false,
      {
        action: "message",
        message: "Hello",
        rung: 2,
        ladder_command: "wrap_up",
        concept_id: "concept.revenue_recognition",
        visual_context: {
          surface_id: "surf.clinic_scenario",
          send_data_model: true,
          changed_inputs: [{ path: "/inputs/collect_invoice", value: true }],
        },
      },
      "split",
      "cid-1",
    );
    expect(v1Body).toEqual({
      action: "message",
      message: "Hello",
      viewport: "split",
      client_turn_id: "cid-1",
    });

    const v2JumpBody = buildLessonTurnPayload(
      true,
      {
        action: "jump_beat",
        beat_id: "rung_2",
        rung: 2,
        ladder_command: "wrap_up",
        concept_id: "concept.accrual_accounting",
        visual_context: {
          surface_id: "surf.clinic_scenario",
          send_data_model: true,
          changed_inputs: [],
        },
      },
      "split",
      "cid-2",
    );
    expect(v2JumpBody).toEqual({
      action: "jump_beat",
      viewport: "split",
      client_turn_id: "cid-2",
      rung: 2,
      ladder_command: "wrap_up",
      concept_id: "concept.accrual_accounting",
    });

    const v2ChatWithVisual = buildLessonTurnPayload(
      true,
      {
        action: "message",
        message: "Why did cash jump?",
        visual_context: {
          surface_id: "surf.clinic_scenario",
          send_data_model: true,
          changed_inputs: [{ path: "/inputs/collect_invoice", value: true }],
          data_model: CLINIC_V2_SNAPSHOT.data_model,
        },
      },
      "split",
      "cid-3",
    );
    expect(v2ChatWithVisual).toEqual({
      action: "message",
      message: "Why did cash jump?",
      viewport: "split",
      client_turn_id: "cid-3",
      visual_context: {
        surface_id: "surf.clinic_scenario",
        send_data_model: true,
        changed_inputs: [{ path: "/inputs/collect_invoice", value: true }],
      },
    });
  });

  it("reduces SSE visual frames for mounts, snapshots, envelopes, and deleteSurface", () => {
    const initial = { visualMounts: [], visualSurface: null, visualEnvelopes: [] };
    const withSnap = reduceSseVisualFrame(initial, { snapshot: CLINIC_V2_SNAPSHOT });
    expect(withSnap.visualSurface?.surface_id).toBe("surf.clinic_scenario");

    const deleted = reduceSseVisualFrame(withSnap, {
      envelope: { kind: "deleteSurface", surface_id: "surf.clinic_scenario" },
    });
    expect(deleted.visualSurface).toBeNull();
    expect(deleted.visualEnvelopes).toHaveLength(1);
  });
});

describe("visualState additional math & action formatting", () => {
  it("computes accrual_vs_cash locally and delegates annotated finance_operation surfaces", () => {
    const accrualSync = resolveSurfaceMathSync(ACCRUAL_V2_SNAPSHOT);
    expect(accrualSync.localCalculator).toBeTypeOf("function");
    const dm = new Map(ACCRUAL_V2_SNAPSHOT.data_model.map((e) => [e.path, e.value]));
    const noLag = accrualSync.localCalculator!(
      { ...extractInputMap(ACCRUAL_V2_SNAPSHOT), "/inputs/collection_lag_quarters": "0" },
      dm,
      ACCRUAL_V2_SNAPSHOT.surface_id,
    );
    expect(noLag).not.toBeNull();
    const byPath = new Map(noLag!.map((e) => [e.path, e.value]));
    // With 0 collection lag, Q1 FCF = Q1 NI (14250) + Dep (3750) - CapEx (15000) = 3000
    expect(byPath.get("/computed/q1_net_income")).toBe(14250);
    expect(byPath.get("/computed/q1_fcf")).toBe(3000);

    const annotatedSync = resolveSurfaceMathSync({
      ...ACCRUAL_V2_SNAPSHOT,
      surface_id: "surf.custom_ratios",
      data_model: [{ path: "/annotations/finance_operation", value: "accounting_ratios" }],
    });
    expect(annotatedSync.localCalculator).toBeTypeOf("function");
  });

  it("formats visual action clicks cleanly in plain English", () => {
    expect(
      formatVisualActionMessage({
        kind: "action",
        surface_id: "surf.clinic_scenario",
        component_id: "prompt_1",
        action_name: "commit_call",
        send_data_model: true,
        changed_inputs: [
          { path: "/inputs/verdict", value: "Hold" },
          { path: "/inputs/falsifier", value: "Receivables double next quarter" },
        ],
      }),
    ).toBe('My call is "Hold". What would change my mind: Receivables double next quarter');

    expect(
      formatVisualActionMessage({
        kind: "action",
        surface_id: "surf.clinic_scenario",
        component_id: "btn_1",
        action_name: "check",
        send_data_model: true,
        changed_inputs: [],
      }),
    ).toBe("I updated the visual and want to check my answer.");
  });
});
