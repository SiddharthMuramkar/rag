"use client";

// The right-hand corner of a header. The account menu has the light and dark switch in it, so a visitor who has no
// account menu gets the switch on its own.

import { useEffect } from "react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { passOn } from "@/lib/finishLesson";
import { AuthNavControl, type AuthNavControlProps } from "./AuthNavControl";
import { useDiversifiedAuth } from "./authContext";

/** Every signed-in page has this corner. So wherever someone goes next, answers given without a connection go along. */
function usePassOn(isSignedIn: boolean): void {
  useEffect(() => {
    if (!isSignedIn) return;
    const send = () => void passOn().catch(() => undefined); // the next page tries again
    send();
    window.addEventListener("online", send);
    return () => window.removeEventListener("online", send);
  }, [isSignedIn]);
}

export function AuthOrThemeSlot(props: AuthNavControlProps) {
  const { enabled, user } = useDiversifiedAuth();
  usePassOn(user !== null);
  return (
    <>
      {enabled && user ? null : <ThemeToggle />}
      <AuthNavControl {...props} />
    </>
  );
}
