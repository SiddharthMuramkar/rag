import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LABS } from "@/copy/labs";
import type { LabView } from "@/generated/labs";
import { BffError } from "@/lib/bff";
import { COMPANIES, labHref, PRACTICE_LABS } from "@/lib/curriculum/practiceLabs";
import { keepPractice, NOTHING_YET } from "@/lib/practiceMemory";
import { assertNoJargon } from "@/test/assertNoJargon";
import { ChooseCompany } from "./ChooseCompany";

const net = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("@/lib/bff")>()), bffGet: net.get }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("@/components/auth/AuthOrThemeSlot", () => ({ AuthOrThemeSlot: () => null }));

const [lab] = PRACTICE_LABS;
const view = (over: Partial<LabView> = {}): LabView => ({ lab_id: lab.id, learner: "me", finished: false, company: null, decisions: [], talk: null, ...over });
const decided = (ticker: string) => ({ ticker, calls: ["Cash-Backed"], change_mind: "", decided_at: "2026-12-01T00:00:00Z" });
const others = () => screen.getByRole("region", { name: LABS.others });
const row = (ticker: string) => within(others()).getByRole("link", { name: (name) => name.startsWith(COMPANIES.find((c) => c.ticker === ticker)!.name) });
const start = () => screen.getByRole("link", { name: (name) => name.startsWith(LABS.startWith("")) });

beforeEach(() => {
  window.localStorage.clear();
  net.get.mockResolvedValue(view());
});
afterEach(() => vi.clearAllMocks());

describe("choosing a company", () => {
  it("says what they'll find out and how long it takes, suggests one, and has the rest a tap away", () => {
    net.get.mockReturnValue(new Promise(() => {}));
    const { container } = render(<ChooseCompany lab={lab} />);
    expect(screen.getByRole("heading", { level: 1, name: lab.title })).toBeInTheDocument();
    expect(screen.getByText(LABS.intro(lab.minutes, lab.findOut))).toBeInTheDocument();
    expect(start()).toHaveAttribute("href", labHref(lab.id, COMPANIES[0].ticker));
    for (const c of COMPANIES.slice(1)) expect(row(c.ticker)).toHaveAttribute("href", labHref(lab.id, c.ticker));
    assertNoJargon(container);
  });

  it("marks what they've done and suggests one they haven't", async () => {
    net.get.mockResolvedValue(view({ company: "COST", decisions: [decided("COST"), decided("MSFT")] }));
    render(<ChooseCompany lab={lab} />);
    await waitFor(() => expect(row("COST")).toHaveTextContent(LABS.done));
    expect(row("MSFT")).toHaveTextContent(LABS.done);
    expect(row("NVDA")).not.toHaveTextContent(LABS.done);
    expect(start()).toHaveAttribute("href", labHref(lab.id, "CMG"));
  });

  it("suggests the company they looked at in the other practice", async () => {
    net.get.mockResolvedValue(view({ company: "NVDA" }));
    render(<ChooseCompany lab={lab} />);
    await waitFor(() => expect(start()).toHaveAttribute("href", labHref(lab.id, "NVDA")));
  });

  it("knows what this device saw before the backend answers, but not what someone else did on it", async () => {
    keepPractice(lab.id, "PG", { ...NOTHING_YET, learner: "me", calls: ["Cash-Backed"], decision: "unsent" });
    keepPractice(lab.id, "XOM", { ...NOTHING_YET, learner: "someone else", calls: ["Cash-Backed"], decision: "sent" });
    render(<ChooseCompany lab={lab} />);
    expect(row("PG")).toHaveTextContent(LABS.done);
    await waitFor(() => expect(row("XOM")).not.toHaveTextContent(LABS.done));
    expect(row("PG")).toHaveTextContent(LABS.done);
  });

  it("says which lesson comes first when the practice isn't open yet", async () => {
    net.get.mockRejectedValue(new BffError("lesson_locked", 403, { error: "session_locked", session_id: lab.id, missing_prerequisites: [], finish_first: { id: lab.after, title: "Cash flow statements" }, locked_reason: "", message: "" }));
    render(<ChooseCompany lab={lab} />);
    expect(await screen.findByRole("heading", { name: LABS.lockedTitle })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: LABS.others })).toBeNull();
  });
});
