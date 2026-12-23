"use client";

// What a lesson and a practice do alike: a new page starts at its top, a clip plays where the picture was, "Continue"
// goes further down before it goes on, and what changes is said once to someone who can't see it.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { StepClip } from "@/generated/lesson-steps";
import type { Place } from "@/lib/lessonMemory";

/** Scroll gently, or at once for people who asked for less motion. */
export function bringIntoView(part: Element | null, block: ScrollLogicalPosition): void {
  part?.scrollIntoView({ block, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

export function useRoomPage(place: Place) {
  const heading = useRef<HTMLHeadingElement>(null);
  const picture = useRef<HTMLElement>(null);
  const words = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const shown = useRef<Place>(place);
  const [clip, setClip] = useState<StepClip | null>(null);
  const [spoken, say] = useState("");
  // Once it's been said it goes, or someone reading through the page would meet it a second time.
  useEffect(() => {
    if (!spoken) return;
    const t = setTimeout(() => say(""), 2000);
    return () => clearTimeout(t);
  }, [spoken]);

  // A new page starts at its top, and its title gets the focus so a screen reader reads it out.
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [place]);

  useEffect(() => { if (clip) bringIntoView(picture.current, "nearest"); }, [clip]);

  const openClip = useCallback((next: StepClip) => {
    opener.current = document.activeElement as HTMLElement | null;
    setClip(next);
  }, []);
  const closeClip = useCallback(() => {
    setClip(null);
    // The last page has no picture on a phone, so there they go back to where they pressed play.
    opener.current?.focus({ preventScroll: shown.current !== 4 });
  }, []);
  const forgetClip = useCallback(() => setClip(null), []);

  /** If the question is still below the row of actions, go down to the words, or else to the question, and say so. */
  const goFurtherDown = useCallback((actions: Element): boolean => {
    const question = words.current?.querySelector<HTMLElement>(".pl-q");
    const prompt = question?.querySelector("h3");
    if (!question || !prompt || prompt.getBoundingClientRect().top <= actions.getBoundingClientRect().top) return false;
    const read = words.current!;
    const next = read.getBoundingClientRect().top > window.innerHeight / 4 ? read : question;
    bringIntoView(next, "start");
    next.focus({ preventScroll: true });
    return true;
  }, []);
  const seePicture = useCallback(() => bringIntoView(picture.current, "start"), []);

  return useMemo(
    () => ({ heading, picture, words, clip, openClip, closeClip, forgetClip, goFurtherDown, seePicture, spoken, say }),
    [clip, openClip, closeClip, forgetClip, goFurtherDown, seePicture, spoken],
  );
}

export type RoomPage = ReturnType<typeof useRoomPage>;
