"use client";

// Compatibility alias over RoomHeader for callers expecting the StudioHeader symbol.
// Preserves the /learn/[sessionId] initial JS budget: zero tailwind-merge, lucide-react, or static drawer imports.

import type { ReactNode } from "react";
import {
  RoomHeader,
  type RoomHeaderPage,
  type RoomHeaderProps,
} from "@/components/player/RoomHeader";
import { NAV } from "@/copy/glass/strings";
import { PLAYER } from "@/copy/player";
import type { Place } from "@/lib/lessonMemory";
import { LESSONS_HREF } from "@/lib/links";

export type { RoomHeaderPage };

export interface StudioHeaderProps
  extends Omit<
    RoomHeaderProps,
    "back" | "title" | "pagesLabel" | "pages" | "at" | "onGo" | "returnTo"
  > {
  back?: RoomHeaderProps["back"];
  title?: ReactNode;
  /** Compatibility alias for `title`. */
  lessonTitle?: string | null;
  pagesLabel?: string;
  pages?: ReadonlyArray<RoomHeaderPage>;
  at?: Place;
  onGo?: (to: Place) => void;
  returnTo?: string;
}

const DEFAULT_BACK: RoomHeaderProps["back"] = {
  href: LESSONS_HREF,
  text: NAV.backToLessons,
  label: PLAYER.backLabel,
};

const NOOP_GO = () => undefined;

export function StudioHeader({
  back = DEFAULT_BACK,
  title,
  lessonTitle = null,
  pagesLabel = PLAYER.steps,
  pages = [],
  at = 1,
  onGo = NOOP_GO,
  returnTo = LESSONS_HREF,
  ...rest
}: StudioHeaderProps) {
  return (
    <RoomHeader
      back={back}
      title={title ?? lessonTitle ?? ""}
      pagesLabel={pagesLabel}
      pages={pages}
      at={at}
      onGo={onGo}
      returnTo={returnTo}
      {...rest}
    />
  );
}
