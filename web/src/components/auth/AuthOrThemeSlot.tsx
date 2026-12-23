"use client";

// The right-hand corner of a header. The account menu has the light and dark switch in it, so a visitor who has no
// account menu gets the switch on its own.

import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { AuthNavControl, type AuthNavControlProps } from "./AuthNavControl";
import { useDiversifiedAuth } from "./authContext";

export function AuthOrThemeSlot(props: AuthNavControlProps) {
  const { enabled, user } = useDiversifiedAuth();
  return (
    <>
      {enabled && user ? null : <ThemeToggle />}
      <AuthNavControl {...props} />
    </>
  );
}
