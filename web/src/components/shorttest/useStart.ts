"use client";

// The button that opens a lesson's test. It says so the moment it's pressed, and a test that opens late never pulls back
// someone who has gone elsewhere in the meantime.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isSignedOut } from "@/lib/bff";
import { needsSignIn } from "@/lib/signIn";
import { handOver, startTest } from "./start";

/** `first` is what has to be saved before a test can open. */
export function useStart(sessionId: string | null, first?: () => Promise<unknown>) {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "opening" | "failed">("idle");
  const visit = useRef(0);
  useEffect(() => () => {
    visit.current += 1;
    // Back from the test finds this page as it was left, and the button has to work again.
    setState("idle");
  }, []);
  const start = async () => {
    if (!sessionId || state === "opening") return;
    const pressedOn = visit.current;
    const stillHere = () => visit.current === pressedOn;
    setState("opening");
    try {
      await first?.();
      const test = await startTest(sessionId);
      if (stillHere()) router.push(handOver(test));
    } catch (error) {
      if (!stillHere()) return;
      if (isSignedOut(error)) needsSignIn();
      setState(isSignedOut(error) ? "idle" : "failed");
    }
  };
  return { state, start };
}
