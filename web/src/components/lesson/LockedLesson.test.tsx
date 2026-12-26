import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onPreferencesChanged } from "@/components/chrome/preferencesEvent";
import { NotOpenYet } from "@/components/player/NotOpenYet";
import { LOCKED } from "@/copy/glass/lesson";
import { LABS } from "@/copy/labs";
import { PLAYER } from "@/copy/player";
import type { LessonLocked } from "@/generated/classroom";
import { assertNoJargon } from "@/test/assertNoJargon";

const net = vi.hoisted(() => ({ put: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("@/lib/bff")>()), bffPut: net.put }));

const PREV_ID = "session.1_01_financial_statements_overview";
const PREV_TITLE = "Financial statements overview";

const lockedWithPrev = (overrides: Partial<LessonLocked> = {}): LessonLocked => ({
  error: "session_locked",
  session_id: "session.1_02_income_statements",
  finish_first: { id: PREV_ID, title: PREV_TITLE },
  locked_reason: "",
  message: "",
  ...overrides,
});

beforeEach(() => {
  net.put.mockResolvedValue({ unlock_all: true });
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("NotOpenYet (locked lesson card)", () => {
  it("renders a centered Liquid Glass alert card naming the lesson to finish first and linking straight to it", () => {
    const { container } = render(<NotOpenYet why={lockedWithPrev()} onOpened={vi.fn()} />);

    const card = screen.getByRole("alert");
    expect(card).toHaveAttribute("data-testid", "locked-lesson");
    expect(card).toHaveClass("lg-glass-card");

    expect(screen.getByRole("heading", { level: 2, name: PLAYER.lockedTitle })).toBeInTheDocument();
    expect(card).toHaveTextContent(PLAYER.lockedAfter(PREV_TITLE));
    expect(card.querySelector("[data-course-content]")).toHaveTextContent(PREV_TITLE);
    expect(card).toHaveTextContent(PLAYER.lockedChoice);

    const goThere = screen.getByRole("link", { name: PLAYER.goThere });
    expect(goThere).toHaveAttribute("href", `/learn/${PREV_ID}`);
    expect(goThere).toHaveClass("lg-btn-primary");

    const backLink = screen.getByRole("link", { name: PLAYER.backLabel });
    expect(backLink).toHaveAttribute("href", "/learn");
    expect(backLink).toHaveClass("lg-btn-glass");

    assertNoJargon(container);
  });

  it("falls back cleanly when finish_first is null and links to the lessons list", () => {
    const { container } = render(
      <NotOpenYet why={lockedWithPrev({ finish_first: null, locked_reason: "" })} onOpened={vi.fn()} />,
    );
    expect(screen.getByText(LOCKED.fallbackBody)).toBeInTheDocument();
    const backLink = screen.getByRole("link", { name: PLAYER.backLabel });
    expect(backLink).toHaveAttribute("href", "/learn");
    expect(backLink).toHaveClass("lg-btn-primary");
    assertNoJargon(container);
  });

  it("shows server locked_reason when finish_first is null and locked_reason is provided", () => {
    const { container } = render(
      <NotOpenYet
        why={lockedWithPrev({ finish_first: null, locked_reason: "Complete the earlier course first." })}
        onOpened={vi.fn()}
      />,
    );
    expect(screen.getByText("Complete the earlier course first.")).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("falls back to /learn when finish_first.id is not a lesson id", () => {
    render(
      <NotOpenYet
        why={lockedWithPrev({ finish_first: { id: "lab.1_1", title: "Is this profit real?" } })}
        onOpened={vi.fn()}
      />,
    );
    expect(screen.getByRole("link", { name: PLAYER.goThere })).toHaveAttribute("href", "/learn");
  });

  it("supports a custom title for locked practices", () => {
    const { container } = render(
      <NotOpenYet why={lockedWithPrev()} title={LABS.lockedTitle} onOpened={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { level: 2, name: LABS.lockedTitle })).toBeInTheDocument();
    assertNoJargon(container);
  });

  it("never links to the home page or the old map", () => {
    const { container } = render(<NotOpenYet why={lockedWithPrev()} onOpened={vi.fn()} />);
    const hrefs = Array.from(container.querySelectorAll("a")).map((a) => a.getAttribute("href"));
    expect(hrefs).not.toContain("/");
    expect(hrefs).not.toContain("/map");
  });

  it("saves unlock_all, notifies listeners, and invokes onOpened when Open every lesson is pressed", async () => {
    let resolvePut: (v: { unlock_all: boolean }) => void = () => {};
    net.put.mockReturnValue(new Promise((resolve) => { resolvePut = resolve; }));

    const onOpened = vi.fn();
    const prefListener = vi.fn();
    const off = onPreferencesChanged(prefListener);

    try {
      render(<NotOpenYet why={lockedWithPrev()} onOpened={onOpened} />);
      const button = screen.getByRole("button", { name: PLAYER.openAll });
      expect(button).toHaveClass("lg-btn-glass");

      fireEvent.click(button);
      expect(screen.getByRole("button", { name: PLAYER.openingAll })).toBeDisabled();

      resolvePut({ unlock_all: true });
      await waitFor(() => expect(onOpened).toHaveBeenCalledTimes(1));

      expect(net.put).toHaveBeenCalledWith("/api/curriculum/preferences", { unlock_all: true });
      expect(prefListener).toHaveBeenCalledWith({ unlock_all: true });
    } finally {
      off();
    }
  });

  it("shows a calm error and allows retry when unlocking fails", async () => {
    net.put.mockRejectedValueOnce(new Error("offline"));
    const onOpened = vi.fn();

    render(<NotOpenYet why={lockedWithPrev()} onOpened={onOpened} />);
    fireEvent.click(screen.getByRole("button", { name: PLAYER.openAll }));

    expect(await screen.findByText(PLAYER.openAllFailed)).toBeInTheDocument();
    expect(onOpened).not.toHaveBeenCalled();

    const retry = screen.getByRole("button", { name: PLAYER.openAll });
    expect(retry).toBeEnabled();
    fireEvent.click(retry);
    await waitFor(() => expect(onOpened).toHaveBeenCalledTimes(1));
  });
});
