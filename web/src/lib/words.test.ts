import { describe, expect, it } from "vitest";
import { findWords, type TaughtWord } from "./words";

const equity: TaughtWord = { term: "equity", forms: ["equity"], say: "The owner's part.", slug: "1_00_preview", step: 2 };
const sheet: TaughtWord = { term: "balance sheet", forms: ["balance sheets", "balance sheet"], say: "A photo of one day.", slug: "1_01", step: 2 };

describe("findWords", () => {
  it("makes a word tappable the first time only", () => {
    const [[a, b, c]] = findWords(["Your equity grew. That equity is yours."], [equity]);
    expect([a.text, b.word?.term, c.text]).toEqual(["Your ", "equity", " grew. That equity is yours."]);
  });
  it("leaves a word alone on the step that teaches it, and where it is being explained in bold", () => {
    expect(findWords(["Your equity grew."], [equity], { slug: "1_00_preview", step: 2 })).toEqual([[{ text: "Your equity grew." }]]);
    expect(findWords(["That's your **equity**. Equity can shrink."], [equity]).flat().some((p) => p.word)).toBe(false);
  });
  it("prefers the longest spelling and never matches inside another word", () => {
    expect(findWords(["Two balance sheets, one inequity."], [equity, sheet]).flat().filter((p) => p.word).map((p) => p.text)).toEqual(["balance sheets"]);
  });
  it("copes with no words at all", () => expect(findWords(["Plain **bold** text."], [])).toEqual([[{ text: "Plain " }, { text: "bold", bold: true }, { text: " text." }]]));
});
