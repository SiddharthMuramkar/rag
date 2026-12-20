import { describe, expect, it } from "vitest";
import type { DataModelValue } from "@/generated/visuals";
import { flattenComputedEntries, inputsRecordToParams } from "./financeSync";
import {
  encodeJsonPointer,
  formatVisualValue,
  hasForbiddenPointerSegment,
  isAnnotationPath,
  isComputedPath,
  isInputPath,
  isValidDataModelPath,
  parseJsonPointer,
  resolveAnnotation,
  resolveComputed,
  resolveInput,
  resolvePointer,
} from "./pointer";
import { applyVisualEnvelope, createInitialSurfaceState } from "./reducer";

describe("RFC 6901 JSON Pointer resolver and visual value formatter", () => {
  it("parses and encodes RFC 6901 escapes (~1 -> /, ~0 -> ~) in canonical order", () => {
    expect(parseJsonPointer("")).toEqual([]);
    expect(parseJsonPointer("/computed/net_income")).toEqual(["computed", "net_income"]);
    // ~01 must become ~1 (not /) per RFC 6901 section 4
    expect(parseJsonPointer("/computed/a~1b/m~0n/x~01y")).toEqual([
      "computed",
      "a/b",
      "m~n",
      "x~1y",
    ]);
    expect(encodeJsonPointer(["computed", "a/b", "m~n"])).toBe("/computed/a~1b/m~0n");
    expect(() => parseJsonPointer("computed/missing_slash")).toThrow(/RFC 6901/);
  });

  it("validates namespace boundaries strictly (/inputs/*, /computed/*, /annotations/*)", () => {
    expect(isComputedPath("/computed/wacc")).toBe(true);
    expect(isComputedPath("/inputs/wacc")).toBe(false);
    expect(isInputPath("/inputs/revenue_shock")).toBe(true);
    expect(isInputPath("/computed/revenue_shock")).toBe(false);
    expect(isAnnotationPath("/annotations/note")).toBe(true);
    expect(isAnnotationPath("/other/note")).toBe(false);
    expect(isValidDataModelPath("/computed/a/b")).toBe(true);
    expect(isValidDataModelPath("/computed")).toBe(false);
    expect(isValidDataModelPath("/secret/x")).toBe(false);
  });

  it("resolves exact flat paths, array indices inside stored arrays, and relative scoped paths", () => {
    const model = new Map<string, DataModelValue>([
      ["/computed/assets", 1250],
      ["/computed/series", [100, 140, 185]],
      ["/inputs/debt_rate", 5.5],
      ["/annotations/highlight", "Cash rises on collection"],
    ]);

    expect(resolvePointer(model, "/computed/assets")).toBe(1250);
    expect(resolvePointer(model, "/computed/series/1")).toBe(140);
    expect(resolvePointer(model, "/computed/series/99")).toBeUndefined();
    expect(resolvePointer(model, "1", "/computed/series")).toBe(140);
    expect(resolvePointer(model, "assets", "/computed")).toBe(1250);

    expect(resolveComputed(model, { "@path": "/computed/assets" })).toBe(1250);
    expect(resolveComputed(model, { "@path": "/inputs/debt_rate" })).toBeUndefined();
    expect(resolveInput(model, { "@path": "/inputs/debt_rate" })).toBe(5.5);
    expect(resolveInput(model, { "@path": "/computed/assets" })).toBeUndefined();
    expect(resolveAnnotation(model, { "@path": "/annotations/highlight" })).toBe(
      "Cash rises on collection",
    );
  });

  it("formats currency, percentages, multiples, numbers, booleans, and empty values deterministically", () => {
    expect(formatVisualValue(undefined)).toBe("—");
    expect(formatVisualValue(null)).toBe("—");
    expect(formatVisualValue(1250, "$")).toBe("$1,250");
    expect(formatVisualValue(-45.5, "$")).toBe("-$45.50");
    expect(formatVisualValue(12.345, "%")).toBe("12.3%");
    expect(formatVisualValue(2.5, "x")).toBe("2.5x");
    expect(formatVisualValue(420, "$M")).toBe("$420M");
    expect(formatVisualValue(-12.4, "$B")).toBe("-$12.4B");
    expect(formatVisualValue(true)).toBe("Yes");
    expect(formatVisualValue(false)).toBe("No");
    expect(formatVisualValue("Cash-Backed")).toBe("Cash-Backed");
    expect(formatVisualValue(["A", "B"])).toBe("A, B");
  });
});

describe("B1 prototype-pollution hardening for JSON Pointers and financeSync", () => {
  const maliciousPaths = [
    "/inputs/__proto__/polluted",
    "/inputs/nested/__proto__/polluted",
    "/inputs/constructor/prototype/polluted",
    "/inputs/prototype/polluted",
    "/computed/__proto__/polluted",
    "/computed/constructor/polluted",
    "/annotations/__proto__/polluted",
    "/annotations/prototype/polluted",
  ];

  it("rejects __proto__, constructor, and prototype segments across all pointer helpers", () => {
    for (const path of maliciousPaths) {
      expect(hasForbiddenPointerSegment(path.split("/"))).toBe(true);
      expect(isValidDataModelPath(path)).toBe(false);
      expect(isInputPath(path)).toBe(false);
      expect(isComputedPath(path)).toBe(false);
      expect(isAnnotationPath(path)).toBe(false);
      expect(() => parseJsonPointer(path)).toThrow(/forbidden/i);
    }

    expect(() => encodeJsonPointer(["inputs", "__proto__", "polluted"])).toThrow(/forbidden/i);
    expect(() => encodeJsonPointer(["inputs", "constructor", "prototype"])).toThrow(/forbidden/i);
    expect(() => encodeJsonPointer(["computed", "prototype"])).toThrow(/forbidden/i);

    const model = new Map<string, DataModelValue>([["/inputs/rate", 5]]);
    expect(resolvePointer(model, "/inputs/__proto__/polluted")).toBeUndefined();
    expect(resolvePointer(model, "__proto__", "/inputs")).toBeUndefined();
    expect(resolvePointer(model, "constructor", "/inputs")).toBeUndefined();
  });

  it("never pollutes Object.prototype in inputsRecordToParams or flattenComputedEntries", () => {
    const baseParams: Record<string, unknown> = {
      nested: { rate: 5, items: [10, 20] },
      list: [1, 2, 3],
    };

    const params = inputsRecordToParams(
      {
        "/inputs/__proto__/polluted": "yes",
        "/inputs/constructor/prototype/polluted": "yes",
        "/inputs/nested/__proto__/polluted": "yes",
        "/inputs/prototype/polluted": "yes",
        "/inputs/nested/rate": 8,
        "/inputs/list": [4, 5],
      },
      baseParams,
    );

    expect("polluted" in {}).toBe(false);
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    expect((params.nested as Record<string, unknown>).rate).toBe(8);
    expect(params.list).toEqual([4, 5]);

    // Deep-clone guarantee: caller's baseParams must NOT be mutated
    expect((baseParams.nested as Record<string, unknown>).rate).toBe(5);
    expect((baseParams.nested as Record<string, unknown>).items).toEqual([10, 20]);
    expect(baseParams.list).toEqual([1, 2, 3]);
    expect(params.nested).not.toBe(baseParams.nested);

    // flattenComputedEntries skips dangerous keys even when crafted via Object.defineProperty
    const tricky: Record<string, unknown> = { safe: 42 };
    Object.defineProperty(tricky, "__proto__", {
      value: { polluted: "yes" },
      enumerable: true,
    });
    Object.defineProperty(tricky, "constructor", {
      value: { polluted: "yes" },
      enumerable: true,
    });
    const entries = flattenComputedEntries(tricky);
    expect(entries).toEqual([{ path: "/computed/safe", value: 42 }]);
    expect("polluted" in {}).toBe(false);
  });

  it("rejects poisoned updateDataModel envelopes containing forbidden pointers", () => {
    let state = createInitialSurfaceState();
    state = applyVisualEnvelope(state, {
      kind: "createSurface",
      surface_id: "surf.sec_test",
      catalog_id: "diversified.v2",
      mode: "lesson",
      title: "Security Check",
    });
    // Poisoned envelope is atomically rejected with errors and zero writes
    state = applyVisualEnvelope(state, {
      kind: "updateDataModel",
      surface_id: "surf.sec_test",
      entries: [
        { path: "/inputs/rate", value: 7 },
        { path: "/inputs/__proto__/polluted", value: "bad" },
        { path: "/computed/constructor/polluted", value: "bad" },
      ],
    });
    expect(state.errors.length).toBeGreaterThan(0);
    expect(state.dataModel.size).toBe(0);
    expect(state.dataModel.has("/inputs/__proto__/polluted")).toBe(false);
    expect(state.dataModel.has("/computed/constructor/polluted")).toBe(false);
    expect("polluted" in {}).toBe(false);

    // Subsequent valid envelope still applies cleanly
    state = applyVisualEnvelope(state, {
      kind: "updateDataModel",
      surface_id: "surf.sec_test",
      entries: [{ path: "/inputs/rate", value: 7 }],
    });
    expect(state.dataModel.get("/inputs/rate")).toBe(7);
  });
});
