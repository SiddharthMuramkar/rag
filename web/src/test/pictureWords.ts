// What a lesson picture says under itself at given control positions, so tests follow the lesson instead of quoting it.

import type { Scene } from "@/generated/lesson-steps";
import { readScene, takeaway, type Positions } from "@/lib/scene/state";

/** The takeaway a learner reads, without the marks that make part of it bold. */
export const saidAt = (scene: Scene, positions: Positions = {}): string =>
  takeaway(scene, readScene(scene, positions)).replaceAll("**", "");

/** The first on-off control of a picture, turned the other way. */
export function flipped(scene: Scene): Positions {
  const control = scene.controls?.find((c) => c.type === "switch");
  if (!control || control.type !== "switch") throw new Error("this picture has no switch");
  return { [control.id]: !control.start };
}
