import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";

const PAT: DiversifiedAuthState = {
  enabled: true,
  loading: false,
  user: { id: "pat", email: "pat@example.com", firstName: "Pat", lastName: "Learner" },
  signOutAction: async () => undefined,
};

/** Shows a page to someone who is signed in. */
export const renderSignedIn = (page: ReactElement, auth: Partial<DiversifiedAuthState> = {}) =>
  render(<DiversifiedAuthContext.Provider value={{ ...PAT, ...auth }}>{page}</DiversifiedAuthContext.Provider>);
