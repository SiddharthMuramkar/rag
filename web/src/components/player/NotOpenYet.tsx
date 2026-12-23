"use client";

// Someone followed a link to a lesson that comes later. Say what comes first, and let them in anyway if they want.

import Link from "next/link";
import { useState } from "react";
import { dispatchPreferencesChanged } from "@/components/chrome/preferencesEvent";
import type { CurriculumPreferencesResponse } from "@/generated/api";
import type { LessonLocked } from "@/generated/classroom";
import { PLAYER } from "@/copy/player";
import { bffPut } from "@/lib/bff";
import { lessonHref, LESSONS_HREF } from "@/lib/links";

export function NotOpenYet({ why, title = PLAYER.lockedTitle, onOpened }: { why: LessonLocked; title?: string; onOpened: () => void }) {
  const [state, setState] = useState<"idle" | "opening" | "failed">("idle");
  const first = why.finish_first;
  const openAll = async () => {
    setState("opening");
    try {
      const saved = await bffPut<CurriculumPreferencesResponse>("/api/curriculum/preferences", { unlock_all: true });
      dispatchPreferencesChanged({ unlock_all: saved.unlock_all });
      onOpened();
    } catch {
      setState("failed");
    }
  };
  return (
    <div className="pl-read pl-shut" role="alert">
      <h2 className="pl-title">{title}</h2>
      <div className="pl-text">
        <p>{first ? PLAYER.lockedAfter(first.title) : why.locked_reason}</p>
        <p>{PLAYER.lockedChoice}</p>
      </div>
      <div className="pl-ends">
        {first ? <Link className="pl-go" data-ready="true" href={first.id.startsWith("session.") ? lessonHref(first.id) : LESSONS_HREF}>{PLAYER.goThere}</Link> : null}
        <button type="button" className="pl-go" disabled={state === "opening"} onClick={() => void openAll()}>{state === "opening" ? PLAYER.openingAll : PLAYER.openAll}</button>
      </div>
      {state === "failed" ? <p className="pl-note">{PLAYER.openAllFailed}</p> : null}
    </div>
  );
}
