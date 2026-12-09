import { describe, expect, it } from "vitest";
import { safeHref } from "./shared";

describe("safeHref", () => {
  it("allows absolute http and https URLs", () => {
    expect(safeHref("https://example.com")).toBe("https://example.com");
    expect(safeHref("http://example.com/a?b=1")).toBe("http://example.com/a?b=1");
  });

  it("allows a same-origin path with a single leading slash", () => {
    expect(safeHref("/ok/path")).toBe("/ok/path");
  });

  it("rejects a backslash after the leading slash (browsers read it as another host)", () => {
    expect(safeHref("/\\evil.example/x")).toBeUndefined();
  });

  it("rejects a tab inside a leading-slash path", () => {
    expect(safeHref("/\t/evil.example/x")).toBeUndefined();
  });

  it("rejects other control characters in a same-origin path", () => {
    expect(safeHref("/ok\n/path")).toBeUndefined();
    expect(safeHref("/ok\r/path")).toBeUndefined();
  });

  it("rejects protocol-relative URLs", () => {
    expect(safeHref("//evil.example")).toBeUndefined();
  });

  it("rejects javascript: URLs", () => {
    expect(safeHref("javascript:alert(1)")).toBeUndefined();
  });

  it("rejects empty, relative and non-http schemes", () => {
    expect(safeHref("")).toBeUndefined();
    expect(safeHref("   ")).toBeUndefined();
    expect(safeHref("page.html")).toBeUndefined();
    expect(safeHref("mailto:someone@example.com")).toBeUndefined();
    expect(safeHref("data:text/html,hi")).toBeUndefined();
  });

  it("rejects an absolute URL that contains a control character", () => {
    expect(safeHref("https://exam\tple.com")).toBeUndefined();
  });
});
