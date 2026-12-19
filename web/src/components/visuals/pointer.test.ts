import { describe, expect, it } from "vitest";
import type { DataModelValue } from "@/generated/visuals";
import {
  encodeJsonPointer,
  formatVisualValue,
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
