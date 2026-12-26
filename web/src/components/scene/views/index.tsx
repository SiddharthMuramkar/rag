// Loads a lesson drawing by its kind, so a lesson only fetches the kinds it shows.

import { lazy, useState, type ComponentType } from "react";
import type { SceneKind } from "@/generated/lesson-steps";
import type { ViewProps } from "../kit";
import { BarsPic } from "./bars";
import { SortPic } from "./sort";

type View = ComponentType<ViewProps<unknown>>;

const LOAD = {
  bridge: () => import("./blocks").then((m) => m.BridgePic), timeline: () => import("./blocks").then((m) => m.TimelinePic),
  towers: () => import("./towers").then((m) => m.TowersPic),
  curve: () => import("./charts").then((m) => m.CurvePic), scatter: () => import("./charts").then((m) => m.ScatterPic),
  hill: () => import("./spread").then((m) => m.HillPic), dots: () => import("./spread").then((m) => m.DotsPic), map: () => import("./spread").then((m) => m.MapPic),
  people: () => import("./people").then((m) => m.PeoplePic), flow: () => import("./flow").then((m) => m.FlowPic),
  cards: () => import("./cards").then((m) => m.CardsPic), receipt: () => import("./cards").then((m) => m.ReceiptPic),
  gauge: () => import("./paths").then((m) => m.GaugePic), tree: () => import("./paths").then((m) => m.TreePic),
} as unknown as Partial<Record<SceneKind, () => Promise<View>>>;

const loaded = { bars: BarsPic, sort: SortPic } as unknown as Partial<Record<SceneKind, View>>;

export const ALL_KINDS = [...Object.keys(loaded), ...Object.keys(LOAD)] as SceneKind[];

/** Fetches a drawing ahead of time, so that it shows at once. */
export const loadView = async (kind: SceneKind): Promise<View> => (loaded[kind] ??= await LOAD[kind]!());

const later: Partial<Record<SceneKind, View>> = {};

const viewOf = (kind: SceneKind): View =>
  loaded[kind] ?? (later[kind] ??= lazy(() => loadView(kind).then((View) => ({ default: View }))));

/** One drawing. It suspends until its code is here. */
export function Drawing({ kind, ...props }: ViewProps<unknown> & { kind: SceneKind }) {
  const [View] = useState(() => viewOf(kind)); // kept, so that a drawing on the page never starts over when its code arrives
  return <View {...props} />;
}
