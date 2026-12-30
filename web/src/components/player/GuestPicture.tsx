"use client";

// A live widget from another lesson, brought into the tutor chat on demand.
// Kept in a separate chunk so /learn/[sessionId] does not bundle useOtherStep/loadLesson on initial load.

import Link from "next/link";
import { SceneView } from "@/components/scene/SceneView";
import { PLAYER } from "@/copy/player";
import type { PictureRef } from "@/generated/classroom";
import { lessonHref } from "@/lib/links";
import { useOtherStep } from "./useOtherStep";

export function GuestPicture({ picture }: { picture: PictureRef }) {
  const other = useOtherStep(picture);
  if (!other) return null;
  return (
    <div className="pl-guest lg-glass-card min-w-0 overflow-hidden rounded-[18px] p-2.5 sm:p-3">
      <SceneView scene={other.step.scene} />
      <small className="mt-2 block px-1 text-[13px] leading-[1.45] text-[var(--muted)]">
        {PLAYER.fromPicture}{" "}
        <Link
          href={lessonHref(picture.session_id)}
          data-course-content=""
          className="font-medium text-[var(--blue)] underline underline-offset-[3px] transition-colors hover:text-[var(--ink)] motion-reduce:transition-none"
        >
          {other.course ? `${other.course}: ` : ""}
          {other.step.title}
        </Link>
      </small>
    </div>
  );
}
