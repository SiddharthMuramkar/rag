"use client";

// The real picture from a step, to look at and not to touch: no focus, no taps, nothing read out twice.

import dynamic from "next/dynamic";
import type { Scene } from "@/generated/lesson-steps";
import type { Positions } from "@/lib/scene/state";

const SceneView = dynamic(() => import("@/components/scene/SceneView").then((m) => m.SceneView), { ssr: false });

export function LessonPicture({ scene, positions }: { scene: Scene; positions?: Positions }) {
  return <div className="now-scene" inert><SceneView scene={scene} positions={positions} /></div>;
}
