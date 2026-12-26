import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LESSONS } from "@/copy/lessons";
import type { Scene } from "@/generated/lesson-steps";
import { LessonLink, useOpening } from "./LessonLink";
import { LessonPicture } from "./LessonPicture";
import { LessonRow } from "./LessonRow";
import type { ListInfo } from "./listInfo";

const linkSpy = vi.hoisted(() => ({ pending: true, prefetches: [] as unknown[] }));

vi.mock("next/link", async (original) => {
  const real = await original<typeof import("next/link")>();
  return {
    ...real,
    default: function SpyLink(props: Parameters<typeof real.default>[0]) {
      linkSpy.prefetches.push(props.prefetch);
      return <real.default {...props} />;
    },
    useLinkStatus: () => ({ pending: linkSpy.pending }),
  };
});

const info: ListInfo = { markOf: () => "open", hereLabel: "", hereId: null, doneCount: () => 0, before: () => null, openAll: { on: true, busy: false, error: null, toggle: () => undefined } };

function OpeningProbe() {
  const opening = useOpening();
  return <span>{opening ? LESSONS.opening : "Ready"}</span>;
}

describe("a tapped lesson", () => {
  it("says it's opening until it's on screen", () => {
    linkSpy.pending = true;
    render(<LessonRow id="a" title="Cash" href="/learn/a" tag="Accounting" info={info} />);
    expect(screen.getByRole("link")).toHaveTextContent(`Cash${LESSONS.opening}`);
    expect(screen.getByRole("link").querySelector(".lessons-wait")).not.toBeNull();
  });

  it("warms prefetch on pointer enter and focus while forwarding caller handlers", () => {
    linkSpy.pending = false;
    linkSpy.prefetches.length = 0;
    const onPointerEnter = vi.fn();
    const onFocus = vi.fn();

    render(
      <LessonLink href="/learn/a" onPointerEnter={onPointerEnter} onFocus={onFocus}>
        <OpeningProbe />
      </LessonLink>,
    );

    const anchor = screen.getByRole("link");
    expect(anchor).toHaveTextContent("Ready");
    expect(linkSpy.prefetches.at(-1)).toBe("auto");

    fireEvent.pointerEnter(anchor);
    expect(onPointerEnter).toHaveBeenCalledTimes(1);
    expect(linkSpy.prefetches.at(-1)).toBe(true);

    fireEvent.focus(anchor);
    expect(onFocus).toHaveBeenCalledTimes(1);
  });

  it("prefetches immediately when marked eager", () => {
    linkSpy.pending = false;
    linkSpy.prefetches.length = 0;

    render(
      <LessonLink href="/learn/next" eager>
        Next lesson
      </LessonLink>,
    );

    expect(linkSpy.prefetches.at(-1)).toBe(true);
  });
});

describe("the picture beside the button", () => {
  it("can't be tapped, focused or read out", () => {
    const { container } = render(<LessonPicture scene={{} as Scene} />);
    expect(container.firstElementChild).toHaveAttribute("inert");
  });
});
