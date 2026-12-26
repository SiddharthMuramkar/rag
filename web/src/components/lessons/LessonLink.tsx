"use client";

// A link to a lesson. The lesson is fetched as soon as someone looks likely to open it, so the tap is usually instant.
// When it isn't ready yet, whatever is inside the link can say so straight away with useOpening().

import Link, { useLinkStatus } from "next/link";
import { useState, type ComponentProps } from "react";

export type LessonLinkProps = Omit<ComponentProps<typeof Link>, "prefetch"> & {
  /** Fetch it now, for the one they'll most likely open. */
  eager?: boolean;
};

export function LessonLink({ eager = false, onPointerEnter, onFocus, ...rest }: LessonLinkProps) {
  const [near, setNear] = useState(false);
  // A plain prefetch only brings the frame that every lesson shares; `true` brings this lesson.
  return (
    <Link
      {...rest}
      prefetch={eager || near ? true : "auto"}
      onPointerEnter={(event) => {
        setNear(true);
        onPointerEnter?.(event);
      }}
      onFocus={(event) => {
        setNear(true);
        onFocus?.(event);
      }}
    />
  );
}

/** True from the tap until the lesson is on screen. Works inside a LessonLink. */
export const useOpening = (): boolean => useLinkStatus().pending;
