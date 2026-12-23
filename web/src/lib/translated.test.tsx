import { act, cleanup, render, screen } from "@testing-library/react";
import { useEffect, useState } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keepTranslatedPagesAlive } from "./translated";

// Translators run outside the page's scripts, so they get the browser's own functions, from before the page changed any.
const { insertBefore, removeChild, appendChild } = Node.prototype;
const setData = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data")!.set!;

const textsIn = (root: Node): Text[] => {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const found: Text[] = [];
  while (walk.nextNode()) if (walk.currentNode.textContent!.trim()) found.push(walk.currentNode as Text);
  return found;
};
const isDone = (text: Text): boolean => text.data.startsWith("‹");
const foreign = (words: string): string => `‹${words}›`;

/** Chrome and Edge: join neighbouring texts, then swap each for two nested font elements. */
function likeChrome(root: Node): void {
  for (const text of textsIn(root)) {
    while (text.parentNode && text.nextSibling?.nodeType === Node.TEXT_NODE) {
      setData.call(text, text.data + text.nextSibling.textContent);
      removeChild.call(text.parentNode, text.nextSibling);
    }
  }
  for (const text of textsIn(root).filter((t) => !isDone(t))) {
    const [outer, inner] = [document.createElement("font"), document.createElement("font")];
    appendChild.call(inner, document.createTextNode(foreign(text.data)));
    appendChild.call(outer, inner);
    insertBefore.call(text.parentNode!, outer, text);
    removeChild.call(text.parentNode!, text);
  }
}

/** Firefox: empty the block, then put everything back with all the words in the first text. (jsdom doesn't report what
 *  happens to a node while it's out of the page, so here the first text goes in before the rest comes out.) */
function likeFirefox(root: Node): void {
  for (const block of (root as Element).querySelectorAll("p")) {
    const [first, ...rest] = textsIn(block);
    if (!first || [first, ...rest].every(isDone)) continue;
    const children = [...block.childNodes].filter((child) => child !== first);
    const words = foreign([first, ...rest].map((text) => text.data).join(""));
    insertBefore.call(block, first, block.firstChild);
    setData.call(first, words);
    for (const child of children) removeChild.call(block, child);
    for (const child of children) if (child instanceof Element) appendChild.call(block, child);
  }
}

const TRANSLATORS = { Chrome: likeChrome, Firefox: likeFirefox };
const said = (): string => document.querySelector("main")!.textContent.replace(/[‹›]/g, "");

/** Lets a test change what a component shows. */
let set: (next: never) => void;
function useShown<T>(first: T): T {
  const [shown, show] = useState(first);
  useEffect(() => { set = show; }, []);
  return shown;
}
const show = (next: unknown): void => act(() => set(next as never));

function Lesson() {
  const at = useShown<number>(1);
  return (
    <main>
      <p>You owe <b>${at * 100}</b> and keep {at} of {3}.</p>
      <p>{at > 1 ? "Look again. " : null}<i>Step</i> {at}</p>
      <p>{at === 2 ? <b>New</b> : null}Same words</p>
      <p>{at}</p>
      <ul>{[at, at + 1, at + 2].map((n) => <li key={n}><p>Item {n}</p></li>)}</ul>
    </main>
  );
}
const expected = (at: number): string =>
  `You owe $${at * 100} and keep ${at} of 3.${at > 1 ? "Look again. " : ""}Step ${at}${at === 2 ? "New" : ""}Same words${at}${[at, at + 1, at + 2].map((n) => `Item ${n}`).join("")}`;

/** Everything waiting to be looked at has been. */
const settle = () => act(async () => { await Promise.resolve(); });

describe("a page the browser translates", () => {
  let stop: () => void;
  beforeEach(() => {
    stop = keepTranslatedPagesAlive();
  });
  afterEach(() => {
    cleanup();
    stop();
  });

  it.each(Object.entries(TRANSLATORS))("shows every new word after %s has been over it, however often", async (_, translate) => {
    render(<Lesson />);
    await settle();
    for (const at of [2, 3, 1, 2, 4, 5]) {
      translate(document.body);
      await settle();
      expect(document.querySelector("main")!.textContent).toContain("‹");
      show(at);
      expect(said()).toBe(expected(at));
    }
  });

  it("copes with a translator that answers within the same moment as React", async () => {
    render(<Lesson />);
    await settle();
    let busy = false;
    const eager = new MutationObserver(() => {
      if (busy) return;
      busy = true;
      likeChrome(document.body);
      busy = false;
    });
    eager.observe(document.body, { subtree: true, childList: true, characterData: true });
    likeChrome(document.body);
    await settle();
    for (const at of [2, 3, 1, 4, 2]) {
      show(at);
      await settle();
      expect(said()).toBe(expected(at));
      expect(textsIn(document.querySelector("main")!).every(isDone)).toBe(true);
    }
    eager.disconnect();
  });

  it("puts a word back where it belongs when the translation moved it next door", async () => {
    function Price() {
      const n = useShown<number>(1);
      return <main><span id="one">Pay <b>${n}</b></span><span id="two">today or {n} days later</span></main>;
    }
    render(<Price />);
    await settle();
    const [one, two] = [document.getElementById("one")!, document.getElementById("two")!];
    const amount = one.querySelector("b")!;
    likeChrome(document.body);
    insertBefore.call(two, removeChild.call(one, amount), two.firstChild);
    await settle();
    show(2);
    expect(said()).toBe("Pay $2today or 2 days later");
    expect(amount.parentElement).toBe(one);
  });

  it("keeps the button someone is on, and its place", async () => {
    function Bar() {
      const n = useShown<number>(1);
      return <main>Question {n} <button>Next</button> of 5</main>;
    }
    render(<Bar />);
    await settle();
    const button = screen.getByRole("button");
    button.focus();
    likeChrome(document.body);
    await settle();
    show(2);
    expect(document.activeElement).toBe(button);
    expect(said()).toBe("Question 2 Next of 5");
  });

  it("leaves a page nobody translates alone, also when React moves its own words", async () => {
    function Words() {
      return <main>{useShown(["a", "b", "c"])}</main>;
    }
    render(<Words />);
    await settle();
    for (const list of [["c", "a", "b"], ["b"], ["x", "b", "y"], ["y", "x"], []]) {
      show(list);
      await settle();
      expect(said()).toBe(list.join(""));
    }
  });

  it("doesn't mind being asked to take out what's already gone", () => {
    const [place, lost] = [document.createElement("p"), document.createTextNode("gone")];
    expect(place.removeChild(lost)).toBe(lost);
    place.insertBefore(document.createTextNode("new"), lost);
    expect(place.textContent).toBe("new");
  });
});

describe("without it", () => {
  it("the same page breaks or freezes, which is why it's here", async () => {
    render(<Lesson />);
    likeChrome(document.body);
    let works = true;
    try {
      show(2);
      works = said() === expected(2);
    } catch {
      works = false;
    }
    expect(works).toBe(false);
    document.body.replaceChildren();
  });
});
