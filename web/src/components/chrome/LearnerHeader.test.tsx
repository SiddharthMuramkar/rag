import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { assertNoJargon } from "@/test/assertNoJargon";
import { renderSignedIn } from "@/test/signedIn";
import { LearnerHeader } from "./LearnerHeader";

const nav = () => screen.getByRole("navigation", { name: "Main" });

describe("LearnerHeader", () => {
  it("has the name, Lessons, Progress and the account menu, and nothing else", () => {
    const { container } = renderSignedIn(<LearnerHeader returnTo="/value" />);
    expect(screen.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/", "/learn", "/progress"]);
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Account menu"]);
    expect(nav().querySelector("[aria-current]")).toBeNull();
    assertNoJargon(container);
  });

  it("marks the page someone is on", () => {
    renderSignedIn(<LearnerHeader current="progress" returnTo="/progress" />);
    expect(within(nav()).getByRole("link", { current: "page" })).toHaveTextContent("Progress");
  });
});
