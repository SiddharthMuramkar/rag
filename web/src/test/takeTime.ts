import { vi } from "vitest";

/** A test presses faster than anyone could. This makes every look at the clock a second later than the last, so every press counts. */
export function takeTime(): void {
  let now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => (now += 1000));
}
