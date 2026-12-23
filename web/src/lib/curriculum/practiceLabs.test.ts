import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COURSE_CATALOG } from "./courseCatalog";
import { COMPANIES, companyName, labHref, loadPractice, PRACTICE_LABS } from "./practiceLabs";

const fromRoot = (path: string) => readFileSync(join(process.cwd(), "..", path), "utf8");

/** The labs the backend has switched on, read from its own list. */
function backendLabs() {
  const source = fromRoot("core/lab_milestones.py");
  return source.split("LabMilestone(").slice(1).filter((entry) => /enabled=True/.test(entry)).map((entry) => ({
    id: entry.match(/lab_id="([^"]+)"/)?.[1],
    after: entry.match(/after_session_id="([^"]+)"/)?.[1],
    title: entry.match(/title="([^"]+)"/)?.[1],
  }));
}

describe("the practice labs", () => {
  it("are the ones the backend has switched on, each after a real lesson", () => {
    expect(PRACTICE_LABS.map(({ id, after, title }) => ({ id, after, title }))).toEqual(backendLabs());
    const lessons = COURSE_CATALOG.flatMap((c) => c.lessons.map((l) => l.id));
    for (const lab of PRACTICE_LABS) expect(lessons).toContain(lab.after);
  });

  it("have a page for every company the figures cover, under a name people use", async () => {
    const { companies } = JSON.parse(fromRoot("content/datasets/real_world_lab_library.json")) as { companies: Array<{ ticker: string }> };
    expect(COMPANIES.map((c) => c.ticker).sort()).toEqual(companies.map((c) => c.ticker).sort());
    for (const lab of PRACTICE_LABS) {
      for (const { ticker, slug, name } of COMPANIES) {
        const practice = await loadPractice(lab.id, slug);
        expect(practice, `${lab.id} ${slug}`).toMatchObject({ lab_id: lab.id, ticker, company: name });
        expect(labHref(lab.id, ticker)).toBe(`/learn/lab/${lab.id}/${slug}`);
      }
    }
  });

  it("send an address we don't have nowhere, and show letters we have no name for as they are", async () => {
    expect(await loadPractice("lab.1_1", "acme")).toBeNull();
    expect(await loadPractice("lab.9_9", COMPANIES[0].slug)).toBeNull();
    expect(companyName("ZZZ")).toBe("ZZZ");
    expect(labHref("lab.1_1", "ZZZ")).toBe("/learn/lab/lab.1_1");
  });
});
