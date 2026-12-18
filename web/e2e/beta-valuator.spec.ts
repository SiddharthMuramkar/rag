/**
 * Valuation Workbench (/learn/beta): guest sign-in gate, Guided walkthrough across all 4 steps,
 * local Valuation guide slide-over (zero dead /api/rag/ network requests), Full workbook model
 * starter presets & reset, quiet chrome, zero banned jargon, and zero "Studio" copy.
 */
import { expect, resetLearner, test, type E2EFixtures } from "./fixtures";
import { expectNoJargon, expectQuietHeader } from "./helpers/chrome";

type Page = E2EFixtures["signedInPage"];

const STUDIO_WORD_RE = /\bstudio\b/i;

function trackRagRequests(page: Page): string[] {
  const ragUrls: string[] = [];
  page.on("request", (req) => {
    if (/\/api\/rag\//i.test(req.url())) {
      ragUrls.push(`${req.method()} ${req.url()}`);
    }
  });
  return ragUrls;
}

async function expectNoStudioCopy(page: Page, label: string): Promise<void> {
  const hits = await page.evaluate((patternSource) => {
    const re = new RegExp(patternSource, "i");
    const found: string[] = [];
    if (re.test(document.title)) found.push(`title: ${document.title}`);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = (node as Text).parentElement;
      if (!parent || parent.closest("script, style, noscript, template, [data-course-content]")) continue;
      const text = node.textContent?.trim() ?? "";
      if (text && re.test(text)) found.push(`<${parent.tagName.toLowerCase()}>: ${text.slice(0, 80)}`);
    }
    return found;
  }, STUDIO_WORD_RE.source);
  expect(hits, `${label}: banned "Studio" copy`).toEqual([]);
}

test.describe("Valuation Workbench (/learn/beta)", () => {
  test("offline local visitors open Valuation Workbench directly with zero jargon and zero /api/rag/ requests", async ({
    page,
  }) => {
    const ragRequests = trackRagRequests(page);
    await page.goto("/learn/beta");

    await expect(page.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sample clinic", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expectQuietHeader(page, { signedIn: false, label: "offline /learn/beta" });

    expect(ragRequests, "offline /learn/beta must not call /api/rag/").toEqual([]);
    await expectNoJargon(page, "offline /learn/beta");
    await expectNoStudioCopy(page, "offline /learn/beta");
  });

  test("guided walkthrough runs all 4 steps and opens the pure-local Valuation guide slide-over", async ({
    signedInPage: page,
  }) => {
    resetLearner();
    const ragRequests = trackRagRequests(page);

    await page.goto("/learn/beta");
    await expect(page.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();
    await expectQuietHeader(page, { signedIn: true, label: "/learn/beta guided" });

    // Business selector starts on the fictional Sample clinic.
    const clinicBtn = page.getByRole("button", { name: "Sample clinic", exact: true });
    const ownBtn = page.getByRole("button", { name: "My business", exact: true });
    await expect(clinicBtn).toHaveAttribute("aria-pressed", "true");
    await expect(ownBtn).toHaveAttribute("aria-pressed", "false");

    // Step 1: Read the accounts.
    const stepsList = page.locator('ol[aria-label="Valuation steps"]');
    await expect(stepsList.getByRole("button")).toHaveCount(4);
    await expect(stepsList.getByRole("button", { name: "Read the accounts" })).toHaveAttribute(
      "aria-current",
      "step",
    );
    const bridge = page.getByTestId("guided-profit-to-cash-bridge");
    await expect(bridge).toBeVisible();
    const bridgeBefore = await bridge.innerText();
    const unusualCheckbox = page.getByRole("checkbox", { name: "Carry this expense into Year 1" });
    await unusualCheckbox.click();
    await expect(bridge).not.toHaveText(bridgeBefore);
    await unusualCheckbox.click();

    // Switch to My business briefly to verify local draft inputs, then return to Sample clinic.
    await ownBtn.click();
    await expect(ownBtn).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByLabel("Currency code")).toBeVisible();
    await clinicBtn.click();
    await expect(clinicBtn).toHaveAttribute("aria-pressed", "true");

    // Step 2: Forecast the cash.
    await page.getByRole("button", { name: "Continue to forecast the cash" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Forecast the cash" })).toBeVisible();
    await expect(page.getByText("Follow the cash from each year")).toBeVisible();

    // Step 3: Decide how risky it is.
    await page.getByRole("button", { name: "Continue to decide how risky it is" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Decide how risky it is" })).toBeVisible();
    await expect(page.getByText(/The combined discount rate \(WACC\) is/)).toBeVisible();
    const riskDetails = page.getByText("What do bonds, ratings and risk premiums mean?");
    await riskDetails.click();
    await expect(page.getByRole("link", { name: "WACC lesson" })).toBeVisible();

    // Step 4: Estimate a value.
    await page.getByRole("button", { name: "Continue to estimate a value" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Estimate a value" })).toBeVisible();
    await expect(page.getByText("What changes when the discount rate changes?")).toBeVisible();
    await expect(page.getByRole("button", { name: "Download one-page summary" })).toBeVisible();

    // Open Valuation guide slide-over (pure local — zero /api/rag/ requests).
    const guideBtn = page.getByRole("button", { name: "Valuation guide", exact: true });
    await expect(guideBtn).toHaveAttribute("aria-expanded", "false");
    await guideBtn.click();
    await expect(guideBtn).toHaveAttribute("aria-expanded", "true");

    const dialog = page.getByRole("dialog", { name: "Valuation guide" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByTestId("valuation-two-rate-comparison")).toBeVisible();

    const bump3 = dialog.getByRole("button", { name: "+3 pts", exact: true });
    await bump3.click();
    await expect(bump3).toHaveAttribute("aria-pressed", "true");

    const topicGroup = dialog.getByRole("group", { name: "Valuation guide topics" });
    const profitTopic = topicGroup.getByRole("button", { name: "Profit vs. free cash flow" });
    await profitTopic.click();
    await expect(profitTopic).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.getByTestId("valuation-tutor-fallback")).toContainText("Profit vs. free cash flow");
    await expect(dialog.getByRole("link", { name: "Course 5 Valuation lessons" })).toBeVisible();
    await expect(dialog.getByRole("link", { name: "WACC lesson" })).toBeVisible();

    await expectNoJargon(page, "/learn/beta guided with Valuation guide open");
    await expectNoStudioCopy(page, "/learn/beta guided with Valuation guide open");

    await dialog.getByRole("button", { name: "Return to valuation" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(guideBtn).toHaveAttribute("aria-expanded", "false");

    // Escape also dismisses the guide cleanly.
    await guideBtn.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    expect(ragRequests, "Valuation guide must stay local with zero /api/rag/ calls").toEqual([]);
  });

  test("switches cleanly between Guided walkthrough and Full workbook model", async ({
    signedInPage: page,
  }) => {
    resetLearner();
    const ragRequests = trackRagRequests(page);

    await page.goto("/learn/beta");
    await expect(page.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();

    await page.getByRole("button", { name: "Full workbook model" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "FCFF Intrinsic Valuator" })).toBeVisible();
    await expectQuietHeader(page, { signedIn: true, label: "/learn/beta full workbook" });

    const valueHeading = page.getByTestId("valuator-intrinsic-value");
    await expect(valueHeading).toBeVisible();
    await expect(page.getByTestId("valuator-verdict-pill")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Reality Check & Industry Benchmarks" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Reset preset defaults" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Download valuation CSV" })).toBeVisible();

    const initialValue = (await valueHeading.innerText()).trim();
    const presets = page.getByRole("group", { name: "Valuation starter presets" });
    const inactivePreset = presets.locator('button[aria-pressed="false"]').first();
    await expect(inactivePreset).toBeVisible();
    const otherPresetName = (await inactivePreset.innerText()).replace(/\s+/g, " ").trim();
    const otherPreset = presets.getByRole("button", { name: otherPresetName, exact: true });
    await otherPreset.click();
    await expect(otherPreset).toHaveAttribute("aria-pressed", "true");
    await expect(valueHeading).not.toHaveText(initialValue);

    await page.getByRole("button", { name: "Reset preset defaults" }).click();
    await expect(valueHeading).toBeVisible();

    await expectNoJargon(page, "/learn/beta full workbook");
    await expectNoStudioCopy(page, "/learn/beta full workbook");

    // Return to Guided walkthrough.
    await page.getByRole("button", { name: "Guided walkthrough" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();

    expect(ragRequests, "Full workbook must not call /api/rag/").toEqual([]);
  });
});
