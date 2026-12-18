import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import { DiversifiedAuthContext, type DiversifiedAuthState } from "@/components/auth/authContext";
import { ATTRIBUTION, DISCLAIMER, PRIVACY, TERMS } from "@/copy/landing";
import { assertNoJargon } from "@/test/assertNoJargon";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const GUEST: DiversifiedAuthState = { enabled: false, loading: false, user: null };

function renderWithAuth(node: ReactNode) {
  return render(
    <DiversifiedAuthContext.Provider value={GUEST}>{node}</DiversifiedAuthContext.Provider>,
  );
}

describe.each([
  { name: "Privacy", Page: PrivacyPage, copy: PRIVACY },
  { name: "Terms", Page: TermsPage, copy: TERMS },
])("$name page", ({ Page, copy }) => {
  it("shows the plain sections with the public header and site footer", () => {
    const { container } = renderWithAuth(<Page />);

    expect(screen.getByRole("heading", { level: 1, name: copy.title })).toBeInTheDocument();
    for (const section of copy.sections) {
      expect(screen.getByRole("heading", { level: 2, name: section.title })).toBeInTheDocument();
    }
    expect(screen.getByRole("main")).toHaveAttribute("id", "main-content");
    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent(DISCLAIMER);
    expect(footer).toHaveTextContent(ATTRIBUTION);
    expect(container.textContent).not.toMatch(/WorkOS|AuthKit|WORKOS_|widget|assessment/i);
    assertNoJargon(container);
  });
});
