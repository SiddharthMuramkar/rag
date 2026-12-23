/** Runs axe-core (already in node_modules through the lint rules) against the page as it stands. */
import { readdirSync } from "node:fs";
import path from "node:path";

import { expect, type E2EFixtures } from "../fixtures";

type Page = E2EFixtures["signedInPage"];

interface Violation {
  id: string;
  description: string;
  nodes: Array<{ target: string[] }>;
}

function axePath(): string {
  const store = path.resolve(__dirname, "../../node_modules/.pnpm");
  const folder = readdirSync(store).find((name) => name.startsWith("axe-core@"));
  if (!folder) throw new Error(`axe-core is missing from ${store}`);
  return path.join(store, folder, "node_modules/axe-core/axe.min.js");
}

/** No WCAG 2.2 A or AA violations, contrast included. */
export async function expectAxeClean(page: Page, label: string): Promise<void> {
  await page.addScriptTag({ path: axePath() });
  const found = await page.evaluate(async () => {
    const { axe } = window as unknown as { axe: { run: (ctx: Document, opts: object) => Promise<{ violations: Violation[] }> } };
    return (await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] } })).violations;
  });
  expect(found.map((v) => `${v.id}: ${v.description} [${v.nodes.map((n) => n.target.join(" ")).join(", ")}]`), `${label}: axe`).toEqual([]);
}
