import { readFileSync } from "node:fs";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StepLesson } from "@/generated/lesson-steps";
import { PLAYER } from "@/copy/player";
import { BffError } from "@/lib/bff";
import { readSignIn, signedIn } from "@/lib/signIn";
import type { Classroom } from "./useClassroom";
import { WrapUp } from "./WrapUp";

const net = vi.hoisted(() => ({ put: vi.fn(), post: vi.fn(), push: vi.fn() }));
vi.mock("@/lib/bff", async (original) => ({ ...(await original<typeof import("@/lib/bff")>()), bffPut: net.put, bffPost: net.post }));
const router = vi.hoisted(() => ({ push: (...a: unknown[]) => net.push(...a), prefetch: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const lesson = JSON.parse(readFileSync("src/generated/lessons/1_01_financial_statements_overview.json", "utf8")) as StepLesson;
const show = (room: Partial<Classroom> = {}) => render(<WrapUp lesson={lesson} room={{ view: null, finished: true, ...room } as Classroom} next={null} onClip={() => {}} onSay={() => {}} />);
const take = () => screen.getByRole("button", { name: PLAYER.takeTest });

beforeEach(() => {
  net.put.mockResolvedValue({});
  net.post.mockResolvedValue({ assessment_id: "asmt.new" });
});
afterEach(() => vi.clearAllMocks());

describe("the button that opens the short test", () => {
  it("says so the moment it's tapped, then goes to the test", async () => {
    show();
    fireEvent.click(take());
    expect(screen.getByRole("button", { name: PLAYER.openingTest })).toBeDisabled();
    await waitFor(() => expect(net.push).toHaveBeenCalledWith("/test/asmt.new"));
    expect(net.post).toHaveBeenCalledWith("/api/assessment/create", { session_id: lesson.session_id, resume_existing: true });
    expect(net.put).not.toHaveBeenCalled();
  });

  it("saves the last step first when the lesson's own save hasn't landed yet", async () => {
    show({ finished: false });
    fireEvent.click(take());
    await waitFor(() => expect(net.push).toHaveBeenCalled());
    expect(net.put).toHaveBeenCalledWith(`/api/classroom/${encodeURIComponent(lesson.session_id)}/progress`, { step: 3 });
    expect(net.put.mock.invocationCallOrder[0]).toBeLessThan(net.post.mock.invocationCallOrder[0]);
  });

  it("can be tried again when it didn't open", async () => {
    net.post.mockRejectedValueOnce(new Error("offline"));
    show();
    fireEvent.click(take());
    expect(await screen.findByRole("alert")).toHaveTextContent(PLAYER.testError);
    fireEvent.click(take());
    await waitFor(() => expect(net.push).toHaveBeenCalledWith("/test/asmt.new"));
  });

  it("never pulls back someone who left before the test opened", async () => {
    let arrive: (test: object) => void = () => {};
    net.post.mockReturnValue(new Promise((r) => { arrive = r; }));
    const page = (mode: "visible" | "hidden") => <Activity mode={mode}><WrapUp lesson={lesson} room={{ view: null, finished: true } as Classroom} next={null} onClip={() => {}} onSay={() => {}} /></Activity>;
    const { rerender } = render(page("visible"));
    fireEvent.click(take());
    rerender(page("hidden"));
    rerender(page("visible"));
    expect(take()).toBeEnabled();
    await act(async () => arrive({ assessment_id: "asmt.late" }));
    expect(net.push).not.toHaveBeenCalled();
  });

  it("leaves it to the notice about signing in when that's what is missing", async () => {
    net.post.mockRejectedValueOnce(new BffError("auth_required", 401, null));
    show();
    fireEvent.click(take());
    await waitFor(() => expect(readSignIn()).toBe("out"));
    expect(take()).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    signedIn();
  });

  it("isn't there when the server says this lesson has no test", () => {
    show({ view: { has_test: false } as Classroom["view"] });
    expect(screen.queryByRole("button", { name: PLAYER.takeTest })).not.toBeInTheDocument();
  });
});

describe("the end of a lesson a practice follows", () => {
  it("offers the practice without putting it in the way of the next lesson", () => {
    render(<WrapUp lesson={lesson} room={{ view: null, finished: true } as Classroom} next={{ id: "session.next", title: "Next" }} practice={{ id: "lab.1_1", title: "Is this profit real?", minutes: 5 }} onClip={() => {}} onSay={() => {}} />);
    expect(screen.getByText(PLAYER.practice(5))).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Is this profit real?" })).toHaveAttribute("href", "/learn/lab/lab.1_1");
    expect(screen.getByRole("link", { name: PLAYER.nextLesson })).toHaveAttribute("href", "/learn/session.next");
  });

  it("says nothing of the kind anywhere else", () => {
    show();
    expect(document.querySelector(".pl-offer")).toBeNull();
  });
});
