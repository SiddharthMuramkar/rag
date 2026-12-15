import {
  assertViewportFit,
  expect,
  journeyReady,
  SIGNED_IN_URL,
  test,
  VIEWPORTS,
  WEB_URL,
} from "./fixtures";

test.describe("FCFF Valuator (Beta) — strict auth boundary & signed-in UX", () => {
  test("never exposes Beta link on public site or signed-out /learn, and gates /learn/beta when signed out", async ({
    page,
  }) => {
    await page.setViewportSize(VIEWPORTS.desktop);

    // 1. Public home page has zero Beta link
    await page.goto(`${WEB_URL}/`);
    await expect(page.getByRole("link", { name: /^Valuation workbench$/i })).toHaveCount(0);

    // 2. Signed-out /learn has zero Beta link
    await page.goto(`${WEB_URL}/learn`);
    await journeyReady(page);
    await expect(page.getByRole("link", { name: /^Valuation workbench$/i })).toHaveCount(0);

    // 3. Direct /learn/beta while signed out shows sign-in gate and leaks zero valuator data
    await page.goto(`${WEB_URL}/learn/beta`);
    await expect(
      page.getByRole("heading", { level: 1, name: /Sign in to open Valuation Studio/i }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/login?returnTo=%2Flearn%2Fbeta",
    );
    await expect(page.getByTestId("valuator-intrinsic-value")).toHaveCount(0);
  });

  test("signed-in /learn shows Beta button and opens interactive FCFF Valuator cleanly across viewports", async ({
    page,
  }) => {
    for (const [label, viewport] of Object.entries(VIEWPORTS) as Array<
      [keyof typeof VIEWPORTS, (typeof VIEWPORTS)[keyof typeof VIEWPORTS]]
    >) {
      await page.setViewportSize(viewport);
      await page.goto(`${SIGNED_IN_URL}/learn`);
      await journeyReady(page);

      const header = page.locator("header:visible").first();
      const betaLink = header.getByRole("link", { name: "Valuation workbench" });
      await expect(betaLink).toBeVisible();
      await expect(betaLink).toHaveAttribute("href", "/learn/beta");
      await assertViewportFit(page, { label: `Signed-in /learn with Beta (${label})` });
    }

    // Navigate via Beta button on desktop and exercise interactive valuation
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto(`${SIGNED_IN_URL}/learn`);
    await journeyReady(page);
    await page.locator("header:visible").first().getByRole("link", { name: "Valuation workbench" }).click();

    await expect(page).toHaveURL(new RegExp(`^${SIGNED_IN_URL}/learn/beta$`));
    await expect(page.getByRole("heading", { level: 1, name: "Value a business" })).toBeVisible();
    await page.getByRole("button", { name: "Continue to forecast the cash" }).click();
    await expect(page.getByRole("row", { name: /cash available to lenders and owners.*90.*96.*102/i })).toBeVisible();
    await page.getByRole("button", { name: "Continue to decide how risky it is" }).click();
    await expect(page.getByText("9%", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Continue to estimate a value" }).click();
    await expect(page.getByRole("row", { name: /Base.*9%.*1,594.23.*1,454.23/i })).toBeVisible();
    await assertViewportFit(page, { label: "Guided valuation (desktop)" });
    await page.setViewportSize(VIEWPORTS.mobile);
    await assertViewportFit(page, { label: "Guided valuation (mobile)" });

    await page.getByRole("button", { name: "Full workbook model" }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: /FCFF Intrinsic Valuator/i }),
    ).toBeVisible();
    await page.setViewportSize(VIEWPORTS.desktop);
    await expect(page.getByTestId("valuator-intrinsic-value")).toHaveText("SAR 7.19");
    await assertViewportFit(page, { label: "Signed-in /learn/beta (desktop)" });

    // Switch preset to Cloud Software and confirm live Guided WACC & valuation update
    await page.getByRole("button", { name: /Cloud Software/i }).click();
    await expect(page.getByTestId("valuator-guided-wacc")).toBeVisible();
    await expect(page.getByTestId("valuator-intrinsic-value")).not.toHaveText("SAR 7.19");

    // Verify clean mobile fit on /learn/beta
    await page.setViewportSize(VIEWPORTS.mobile);
    await assertViewportFit(page, { label: "Signed-in /learn/beta (mobile)" });
  });
});
