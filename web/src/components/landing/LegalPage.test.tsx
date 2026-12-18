import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PrivacyPage, { metadata as privacyMetadata } from "@/app/privacy/page";
import TermsPage, { metadata as termsMetadata } from "@/app/terms/page";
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
  {
    name: "Privacy",
    Page: PrivacyPage,
    copy: PRIVACY,
    meta: privacyMetadata,
    canonical: "/privacy",
  },
  {
    name: "Terms",
    Page: TermsPage,
    copy: TERMS,
    meta: termsMetadata,
    canonical: "/terms",
  },
])("$name page", ({ Page, copy, meta, canonical }) => {
  it("shows plain editorial sections with canonical metadata, public surface, and zero jargon", () => {
    const { container } = renderWithAuth(<Page />);

    expect(meta.alternates?.canonical).toBe(canonical);
    expect(meta.robots).toEqual({ index: true, follow: true });

    expect(screen.getByRole("heading", { level: 1, name: copy.title })).toBeInTheDocument();
    for (const section of copy.sections) {
      expect(screen.getByRole("heading", { level: 2, name: section.title })).toBeInTheDocument();
    }

    const main = screen.getByRole("main");
    expect(main).toHaveAttribute("id", "main-content");
    expect(main).toHaveAttribute("data-public-surface", "");

    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent(DISCLAIMER);
    expect(footer).toHaveTextContent(ATTRIBUTION);

    const text = container.textContent ?? "";
    expect(text).not.toMatch(/WorkOS|AuthKit|WORKOS_|ragbot|widget|assessment/i);
    expect(text).not.toMatch(/\bfree\b/i);
    expect(text).not.toMatch(/[$€£]\s?\d/);
    assertNoJargon(container);
  });
});

describe("Privacy disclosures", () => {
  it("discloses real processors and storage, and states no ad trackers or third-party analytics", () => {
    const { container } = renderWithAuth(<PrivacyPage />);
    const text = container.textContent ?? "";

    expect(text).toContain("Neon Postgres");
    expect(text).toContain("AI language-model providers");
    expect(text).toContain("retrieval and search services");
    expect(text).toContain("essential authentication cookies");
    expect(text).toContain("localStorage");
    expect(text).toContain("diversified-split-ratio");
    expect(text).toMatch(/no third-party advertising trackers/i);
    expect(text).toMatch(/no third-party analytics scripts/i);
  });
});

describe("Terms disclosures", () => {
  it("states educational-only scope, checkout status, and Damodaran attribution without invented emails", () => {
    const { container } = renderWithAuth(<TermsPage />);
    const text = container.textContent ?? "";

    expect(text).toMatch(/educational study only/i);
    expect(text).toMatch(/online checkout is not open yet/i);
    expect(text).toContain("Prof. Aswath Damodaran");
    expect(text).not.toMatch(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
    expect(text).not.toMatch(/refund/i);
  });
});
