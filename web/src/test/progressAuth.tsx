import type { ReactNode } from "react";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";

export const PROGRESS_TEST_USER_ID = "default";

/** Existing course fixtures use the default learner. Keep the account chrome out of course-only tests. */
export function ProgressTestAuth({ children }: { children: ReactNode }) {
  const auth: DiversifiedAuthState = {
    enabled: false,
    loading: false,
    user: { id: PROGRESS_TEST_USER_ID, email: "course-test@example.com", firstName: null, lastName: null },
  };
  return <DiversifiedAuthContext.Provider value={auth}>{children}</DiversifiedAuthContext.Provider>;
}
