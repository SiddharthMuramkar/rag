import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LESSONS } from "@/copy/lessons";
import type { Scene } from "@/generated/lesson-steps";
import { LessonPicture } from "./LessonPicture";
import { LessonRow } from "./LessonRow";
import type { ListInfo } from "./listInfo";

vi.mock("next/link", async (original) => ({ ...(await original<typeof import("next/link")>()), useLinkStatus: () => ({ pending: true }) }));

const info: ListInfo = { markOf: () => "open", hereLabel: "", hereId: null, doneCount: () => 0, before: () => null, openAll: { on: true, busy: false, error: null, toggle: () => undefined } };

describe("a tapped lesson", () => {
  it("says it's opening until it's on screen", () => {
    render(<LessonRow id="a" title="Cash" href="/learn/a" tag="Accounting" info={info} />);
    expect(screen.getByRole("link")).toHaveTextContent(`Cash${LESSONS.opening}`);
    expect(screen.getByRole("link").querySelector(".lessons-wait")).not.toBeNull();
  });
});

describe("the picture beside the button", () => {
  it("can't be tapped, focused or read out", () => {
    const { container } = render(<LessonPicture scene={{} as Scene} />);
    expect(container.firstElementChild).toHaveAttribute("inert");
  });
});
