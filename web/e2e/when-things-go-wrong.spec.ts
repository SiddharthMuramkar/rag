/**
 * Real-browser resilience checks for the things that go wrong mid-lesson or mid-test:
 * accidental double taps, lost connections while the tutor writes or a lesson finishes,
 * navigating away mid-draft, expiring sign-in, and browser translation rewriting the DOM.
 */
import { PLAYER } from "../src/copy/player";
import { SHORT_TEST } from "../src/copy/shortTest";
import { ACCOUNT_MENU, NAV } from "../src/copy/strings";
import {
  answerStep,
  assertCleanDiagnostics,
  assertNoHorizontalOverflow,
  attachPageDiagnostics,
  beat,
  createAttempt,
  expect,
  expectStep,
  expectWrapUp,
  fetchAttempt,
  firstLessonIds,
  goOn,
  lessonFile,
  lessonPath,
  lessonWords,
  openLesson,
  orderedLessons,
  ownQuestions,
  resetLearner,
  test,
  unlockAll,
  URLS,
  VIEWPORTS,
} from "./fixtures";

const [FIRST, SECOND] = firstLessonIds(2);

test.beforeEach(() => {
  resetLearner();
});

test("1. double tap on Continue moves one step, not two", async ({ signedInPage: page }) => {
  await openLesson(page, FIRST);
  // Answer both step 1 and step 2 so Continue would jump straight past step 2 without the unhurried guard.
  await answerStep(page, FIRST, 1);
  await goOn(page);
  await expectStep(page, FIRST, 2);
  await answerStep(page, FIRST, 2);

  await page.getByTestId("step-pill").click();
  await page.getByTestId("step-popover").locator('button[data-step-place="1"]').click();
  await expectStep(page, FIRST, 1);
  await beat(page);

  await lessonWords(page).getByRole("button", { name: PLAYER.next, exact: true }).dblclick();
  await expectStep(page, FIRST, 2);
  await beat(page);
  await expectStep(page, FIRST, 2);
});

test("2. double tap on the last button of a short test doesn't skip the still-blank warning", async ({
  signedInPage: page,
}) => {
  const lesson = orderedLessons().find((entry) => ownQuestions(entry.sessionId).length > 0);
  if (!lesson) throw new Error("No lesson in content/lessons has its own test.");
  const total = ownQuestions(lesson.sessionId).length;

  await unlockAll(page);
  const attemptId = await createAttempt(page.request, lesson.sessionId);
  await page.goto(`/test/${encodeURIComponent(attemptId)}`);
  await expect(page.getByText(SHORT_TEST.question(1, total), { exact: true })).toBeVisible();

  await page
    .getByRole("navigation", { name: SHORT_TEST.dots })
    .getByRole("button", { name: new RegExp(`^Question ${total},`) })
    .click();
  await expect(page.getByText(SHORT_TEST.question(total, total), { exact: true })).toBeVisible();
  await beat(page);

  const finish = page.getByRole("button", { name: SHORT_TEST.finish, exact: true });
  await finish.dblclick();

  const warning = page.getByRole("main").getByRole("alert");
  await expect(warning).toContainText("still blank");
  await expect(page.getByText(SHORT_TEST.question(total, total), { exact: true })).toBeVisible();
  await expect(page.getByTestId("test-result")).toHaveCount(0);
  await beat(page);
  await expect(warning).toContainText("still blank");
  expect((await fetchAttempt(page.request, attemptId)).status).toBe("in_progress");

  // A deliberate press after reading the warning hands the test in.
  await finish.click();
  await expect(page.getByTestId("test-result").filter({ visible: true })).toBeVisible();
});

test("3. connection lost while the tutor writes: the reply arrives after reconnecting, once", async ({
  signedInPage: page,
  signedInDiagnostics,
}) => {
  await openLesson(page, FIRST);
  const talk = page.getByRole("region", { name: PLAYER.talk }).filter({ visible: true });
  const ask = page.getByRole("textbox", { name: PLAYER.ask });
  const askUrl = `**/api/bff/api/classroom/${encodeURIComponent(FIRST)}/ask`;

  // Part A: stream drops mid-reply after the backend writes the turn; quiet retry brings the one reply.
  const quietIds: string[] = [];
  let quietCalls = 0;
  await page.route(askUrl, async (route) => {
    const body = route.request().postDataJSON() as { client_turn_id?: string } | null;
    if (body?.client_turn_id) quietIds.push(body.client_turn_id);
    quietCalls += 1;
    if (quietCalls === 1) {
      // Let the backend finish and store the turn, then deliver a cut-off stream with no final frame.
      await route.fetch();
      await route.fulfill({
        status: 200,
        headers: { "content-type": "text/event-stream; charset=utf-8" },
        body: 'event: status\ndata: {"message":"Thinking..."}\n\nevent: delta\ndata: {"say":["Half a reply"]}\n\n',
      });
      return;
    }
    await route.continue();
  });

  const firstQuestion = "Why does the clinic owe money to the bank?";
  await ask.fill(firstQuestion);
  await ask.press("Enter");
  await expect(talk.locator(".pl-mine")).toHaveCount(1);
  await expect(talk.locator(".pl-mine")).toContainText(firstQuestion);
  await expect(page.getByRole("button", { name: PLAYER.example, exact: true })).toBeEnabled();
  await expect(talk.locator(".pl-tutor")).toHaveCount(1);
  await expect(talk.getByRole("alert")).toHaveCount(0);
  expect(quietIds).toHaveLength(2);
  expect(quietIds[0]).toBe(quietIds[1]);

  await page.unroute(askUrl);

  // Part B: connection stays down across both automatic tries, then comes back; Try again delivers once.
  const retryIds: string[] = [];
  let retryCalls = 0;
  await page.route(askUrl, async (route) => {
    const body = route.request().postDataJSON() as { client_turn_id?: string } | null;
    if (body?.client_turn_id) retryIds.push(body.client_turn_id);
    retryCalls += 1;
    if (retryCalls === 1) await route.fetch();
    if (retryCalls <= 2) {
      await route.abort("failed");
      return;
    }
    await route.continue();
  });

  const secondQuestion = "Does borrowing change what the owner put in?";
  await ask.fill(secondQuestion);
  await ask.press("Enter");
  const alert = talk.getByRole("alert");
  await expect(alert).toBeVisible();
  await expect(alert.getByRole("button", { name: PLAYER.retry, exact: true })).toBeVisible();
  expect(retryIds).toHaveLength(2);
  expect(retryIds[0]).toBe(retryIds[1]);

  // Reconnect and press Try again.
  await alert.getByRole("button", { name: PLAYER.retry, exact: true }).click();
  await expect(alert).toHaveCount(0);
  await expect(talk.locator(".pl-mine")).toHaveCount(2);
  await expect(talk.locator(".pl-tutor")).toHaveCount(2);
  expect(retryIds).toHaveLength(3);
  expect(new Set(retryIds).size).toBe(1);

  await page.unroute(askUrl);
  await page.reload();
  await expect(talk.locator(".pl-mine")).toHaveCount(2);
  await expect(talk.locator(".pl-tutor")).toHaveCount(2);

  expect(signedInDiagnostics.pageErrors).toEqual([]);
  expect(signedInDiagnostics.reactWarnings).toEqual([]);
  expect(signedInDiagnostics.badResponses).toEqual([]);
  expect(
    signedInDiagnostics.consoleErrors.filter((line) => !line.includes("ERR_FAILED")),
  ).toEqual([]);
  signedInDiagnostics.clear();
});

test("4. a typed question survives leaving the step and coming back", async ({ signedInPage: page }) => {
  await openLesson(page, FIRST);
  const draft = "Wait — if the clinic sells equipment, where does that show up?";
  const ask = page.getByRole("textbox", { name: PLAYER.ask });
  await ask.fill(draft);
  await expect(ask).toHaveValue(draft);

  // Move to step 2 and return to step 1.
  const stepTwoSaved = page.waitForResponse(
    (res) =>
      res.request().method() === "PUT" &&
      res.url().includes("/progress") &&
      (res.request().postDataJSON() as { step?: number } | null)?.step === 2 &&
      res.ok(),
  );
  await page.getByTestId("step-pill").click();
  await page.getByTestId("step-popover").locator('button[data-step-place="2"]').click();
  await expectStep(page, FIRST, 2);
  await stepTwoSaved;
  await page.getByTestId("step-pill").click();
  await page.getByTestId("step-popover").locator('button[data-step-place="1"]').click();
  await expectStep(page, FIRST, 1);
  await expect(ask).toHaveValue(draft);

  // Leave the lesson page completely, come back, and also reload.
  await page.getByRole("link", { name: PLAYER.backLabel }).click();
  await expect(page).toHaveURL(/\/learn$/);
  await openLesson(page, FIRST, 2);
  await expect(page.getByRole("textbox", { name: PLAYER.ask })).toHaveValue(draft);

  await page.reload();
  await expectStep(page, FIRST, 2);
  await expect(page.getByRole("textbox", { name: PLAYER.ask })).toHaveValue(draft);
});

test("5. signed out mid-lesson: a line says so, nothing is lost, and the question goes out after signing in", async ({
  signedInPage: page,
  signedInDiagnostics,
}) => {
  signedInDiagnostics.allowResponse((res) => res.status() === 401);
  await openLesson(page, FIRST);
  const savedAnswer = page.waitForResponse(
    (res) => res.request().method() === "PUT" && res.url().includes("/progress") && res.ok(),
  );
  await answerStep(page, FIRST, 1);
  await savedAnswer;

  // Session expires mid-lesson.
  await page.route("**/api/bff/**", (route) =>
    route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Authentication required" }),
    }),
  );

  const parkedQuestion = "Why does the bank's share stay separate from mine?";
  const ask = page.getByRole("textbox", { name: PLAYER.ask });
  await ask.fill(parkedQuestion);
  await ask.press("Enter");

  const notice = page.getByTestId("signed-out");
  await expect(notice).toBeVisible();
  await expect(notice).toContainText(ACCOUNT_MENU.signedOut);
  const signInLink = notice.getByRole("link", { name: NAV.signIn, exact: true });
  await expect(signInLink).toHaveAttribute(
    "href",
    `/login?returnTo=${encodeURIComponent(lessonPath(FIRST))}`,
  );

  const talk = page.getByRole("region", { name: PLAYER.talk }).filter({ visible: true });
  await expect(talk).toContainText(parkedQuestion);
  await expect(talk).toContainText(PLAYER.waitsForSignIn);
  await expect(talk.getByRole("alert")).toHaveCount(0);
  await expect(lessonWords(page).getByRole("region", { name: "Question" }).getByRole("button", { pressed: true })).toHaveCount(1);

  // Dismissing the banner and typing another draft keeps the draft and brings the sign-in line back.
  await notice.getByRole("button", { name: ACCOUNT_MENU.dismiss, exact: true }).click();
  await expect(notice).toHaveCount(0);
  const nextDraft = "And what about unpaid bills?";
  await ask.fill(nextDraft);
  await ask.press("Enter");
  await expect(notice).toBeVisible();
  await expect(ask).toHaveValue(nextDraft);

  // Sign back in via the banner link; it returns to this lesson, keeps everything, and sends the parked question.
  await page.unroute("**/api/bff/**");
  await signInLink.click();
  await expect(page).toHaveURL(new RegExp(`${lessonPath(FIRST)}$`));
  await expectStep(page, FIRST, 1);
  await expect(page.getByTestId("signed-out")).toHaveCount(0);
  await expect(lessonWords(page).getByRole("region", { name: "Question" }).getByRole("button", { pressed: true })).toHaveCount(1);
  await expect(page.getByRole("textbox", { name: PLAYER.ask })).toHaveValue(nextDraft);

  const returnedTalk = page.getByRole("region", { name: PLAYER.talk }).filter({ visible: true });
  await expect(returnedTalk.locator(".pl-mine")).toHaveCount(1);
  await expect(returnedTalk.locator(".pl-mine")).toContainText(parkedQuestion);
  await expect(returnedTalk).not.toContainText(PLAYER.waitsForSignIn);
  await expect(page.getByRole("button", { name: PLAYER.example, exact: true })).toBeEnabled();
  await expect(returnedTalk.locator(".pl-tutor")).toHaveCount(1);
  await expect(returnedTalk.getByRole("alert")).toHaveCount(0);

  expect(signedInDiagnostics.pageErrors).toEqual([]);
  expect(signedInDiagnostics.reactWarnings).toEqual([]);
  expect(signedInDiagnostics.badResponses).toEqual([]);
  expect(
    signedInDiagnostics.consoleErrors.filter((line) => !line.includes("status of 401")),
  ).toEqual([]);
  signedInDiagnostics.clear();
});

test("6. a lesson finished offline is saved after reconnecting", async ({
  signedInPage: page,
  signedInDiagnostics,
  browser,
}) => {
  const initialLoad = page.waitForResponse(
    (res) =>
      res.request().method() === "GET" &&
      new URL(res.url()).pathname === `/api/bff/api/classroom/${encodeURIComponent(FIRST)}` &&
      res.ok(),
  );
  await openLesson(page, FIRST);
  await initialLoad;

  // Go offline and finish the entire lesson.
  await page.context().setOffline(true);
  await answerStep(page, FIRST, 1);
  await goOn(page);
  await expectStep(page, FIRST, 2);
  await answerStep(page, FIRST, 2);
  await goOn(page);
  await expectStep(page, FIRST, 3);
  await answerStep(page, FIRST, 3);
  await goOn(page);
  await expectWrapUp(page);

  // Tapping Next lesson while offline stays on the page with a calm notice instead of a browser error page.
  await lessonWords(page).getByRole("link", { name: PLAYER.nextLesson }).click();
  await expect(lessonWords(page).getByRole("alert")).toHaveText(PLAYER.offline);
  await expectWrapUp(page);

  // Reconnect: the finish request flushes automatically, the notice clears, and Next lesson opens lesson 2.
  const finished = page.waitForResponse(
    (res) =>
      res.request().method() === "POST" &&
      new URL(res.url()).pathname === `/api/bff/api/classroom/${encodeURIComponent(FIRST)}/finish` &&
      res.ok(),
  );
  await page.context().setOffline(false);
  expect((await finished).ok()).toBe(true);
  await expect(lessonWords(page).getByRole("alert")).toHaveCount(0);
  await lessonWords(page).getByRole("link", { name: PLAYER.nextLesson }).click();
  await expectStep(page, SECOND, 1);

  // Verify on a fresh device (no localStorage) that the server saved the finish and unlocked lesson 2.
  const fresh = await browser.newContext({ baseURL: URLS.signedIn });
  try {
    const other = await fresh.newPage();
    await openLesson(other, SECOND, 1);
  } finally {
    await fresh.close();
  }

  expect(signedInDiagnostics.pageErrors).toEqual([]);
  expect(signedInDiagnostics.reactWarnings).toEqual([]);
  expect(signedInDiagnostics.badResponses).toEqual([]);
  expect(
    signedInDiagnostics.consoleErrors.filter((line) => !line.includes("ERR_INTERNET_DISCONNECTED")),
  ).toEqual([]);
  signedInDiagnostics.clear();
});

test("7. a page translated by the browser still works when the picture and the question change", async ({
  signedInPage: page,
}) => {
  // Capture the browser's native DOM mutators BEFORE instrumentation-client.ts installs keepTranslatedPagesAlive,
  // matching how Chrome/Edge Translate modifies the DOM outside page scripts.
  await page.addInitScript(() => {
    const { insertBefore, removeChild, appendChild } = Node.prototype;
    const setData = Object.getOwnPropertyDescriptor(CharacterData.prototype, "data")!.set!;
    (
      window as unknown as {
        __translateLikeChrome?: (root: Node) => number;
      }
    ).__translateLikeChrome = (root: Node) => {
      const textsIn = (node: Node): Text[] => {
        const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        const found: Text[] = [];
        while (walk.nextNode()) {
          const text = walk.currentNode as Text;
          const parent = text.parentElement;
          if (!parent || !text.data.trim()) continue;
          if (parent.closest("svg, script, style, [translate='no']")) continue;
          found.push(text);
        }
        return found;
      };
      for (const text of textsIn(root)) {
        while (text.parentNode && text.nextSibling?.nodeType === Node.TEXT_NODE) {
          setData.call(text, text.data + text.nextSibling.textContent);
          removeChild.call(text.parentNode, text.nextSibling);
        }
      }
      let wrapped = 0;
      for (const text of textsIn(root)) {
        if (text.data.startsWith("‹")) continue;
        const outer = document.createElement("font");
        const inner = document.createElement("font");
        appendChild.call(inner, document.createTextNode(`‹${text.data}›`));
        appendChild.call(outer, inner);
        insertBefore.call(text.parentNode!, outer, text);
        removeChild.call(text.parentNode!, text);
        wrapped += 1;
      }
      return wrapped;
    };
  });

  const translateMain = async (): Promise<number> =>
    page.evaluate(() => {
      const fn = (window as unknown as { __translateLikeChrome?: (root: Node) => number })
        .__translateLikeChrome;
      const main = document.querySelector("main");
      if (!fn || !main) return 0;
      return fn(main);
    });

  await openLesson(page, FIRST);
  expect(await translateMain()).toBeGreaterThan(5);
  await expect(lessonWords(page).locator("font font").first()).toBeVisible();

  // Change the picture (slider moves takeaway to $150,000) while translated.
  const slider = lessonWords(page).getByRole("slider").first();
  await slider.fill("80000");
  await expect(slider).toHaveAttribute("aria-valuetext", "$80,000");
  await expect(lessonWords(page).locator(".scene-say")).toContainText("$150,000");

  // Translate again, then change the question (wrong choice -> right choice) while translated.
  await translateMain();
  const choices = lessonFile(FIRST).steps[0].question.choices;
  const wrongIdx = choices.findIndex((c) => !c.correct);
  const rightIdx = choices.findIndex((c) => c.correct);
  const buttons = lessonWords(page).getByRole("region", { name: "Question" }).getByRole("button");

  await buttons.nth(wrongIdx).click();
  await expect(buttons.nth(wrongIdx).locator(".pl-reply")).toContainText(
    choices[wrongIdx].reply.replaceAll("**", "").slice(0, 30),
  );
  await buttons.nth(rightIdx).click();
  await expect(buttons.nth(rightIdx)).toHaveAttribute("aria-pressed", "true");
  await expect(buttons.nth(rightIdx).locator(".pl-reply")).toContainText(
    choices[rightIdx].reply.replaceAll("**", "").slice(0, 30),
  );

  // Move to step 2 while translated, translate step 2, and answer it cleanly.
  await translateMain();
  await beat(page);
  await lessonWords(page).getByRole("button", { name: new RegExp(PLAYER.next) }).click();
  await expectStep(page, FIRST, 2);
  expect(await translateMain()).toBeGreaterThan(5);
  await answerStep(page, FIRST, 2);
});

test("8. mobile 390px fixed bar: touch/second-tap on Finish keeps the button stationary and submits only after the warning", async ({
  signedInPage: page,
  browser,
}) => {
  const lesson = orderedLessons().find((entry) => ownQuestions(entry.sessionId).length > 0);
  if (!lesson) throw new Error("No lesson in content/lessons has its own test.");
  const total = ownQuestions(lesson.sessionId).length;

  await unlockAll(page);
  const attemptId = await createAttempt(page.request, lesson.sessionId);

  const mobile = await browser.newContext({
    baseURL: URLS.signedIn,
    viewport: VIEWPORTS.mobile,
    hasTouch: true,
    isMobile: true,
  });
  try {
    const mobilePage = await mobile.newPage();
    const diag = attachPageDiagnostics(mobilePage);

    await mobilePage.goto(`/test/${encodeURIComponent(attemptId)}`);
    await expect(mobilePage.getByText(SHORT_TEST.question(1, total), { exact: true })).toBeVisible();
    await assertNoHorizontalOverflow(mobilePage, "short test mobile q1");

    await mobilePage
      .getByRole("navigation", { name: SHORT_TEST.dots })
      .getByRole("button", { name: new RegExp(`^Question ${total},`) })
      .tap();
    await expect(mobilePage.getByText(SHORT_TEST.question(total, total), { exact: true })).toBeVisible();
    await beat(mobilePage);

    const finish = mobilePage.getByRole("button", { name: SHORT_TEST.finish, exact: true });
    const before = await finish.boundingBox();
    expect(before).not.toBeNull();
    const cx = before!.x + before!.width / 2;
    const cy = before!.y + before!.height / 2;

    // First touch tap triggers the still-blank warning above Finish without shifting Finish under the thumb.
    await mobilePage.touchscreen.tap(cx, cy);
    const warning = mobilePage.getByRole("main").getByRole("alert");
    await expect(warning).toContainText("still blank");
    const goToFirst = warning.getByRole("button", { name: SHORT_TEST.goTo(1), exact: true });
    await expect(goToFirst).toBeVisible();

    const after = await finish.boundingBox();
    const warnBox = await warning.boundingBox();
    expect(after).not.toBeNull();
    expect(warnBox).not.toBeNull();
    expect(Math.abs(after!.x - before!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.y - before!.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.width - before!.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(after!.height - before!.height)).toBeLessThanOrEqual(1);
    // Mobile CSS uses `.st-bar .st-row { order: 1; }`, so the alert renders above the button row.
    expect(warnBox!.y + warnBox!.height).toBeLessThanOrEqual(after!.y + 1);

    // Hit target at the exact first-tap coordinates must still belong to Finish (not occluded by alert ::after).
    const hitFinish = await mobilePage.evaluate(
      ([x, y, label]) => {
        const hit = document.elementFromPoint(x, y);
        const btn = hit?.closest("button");
        return btn?.textContent?.trim() === label;
      },
      [cx, cy, SHORT_TEST.finish] as const,
    );
    expect(hitFinish).toBe(true);

    // An immediate second touch tap (<250ms) is ignored by useUnhurried so the learner cannot accidentally hand in.
    await mobilePage.touchscreen.tap(cx, cy);
    expect((await fetchAttempt(page.request, attemptId)).status).toBe("in_progress");
    await assertNoHorizontalOverflow(mobilePage, "short test mobile warning");

    // After a deliberate pause, tapping the exact same thumb coordinates submits cleanly.
    await beat(mobilePage);
    await mobilePage.touchscreen.tap(cx, cy);
    await expect(mobilePage.getByTestId("test-result").filter({ visible: true })).toBeVisible();
    expect((await fetchAttempt(page.request, attemptId)).status).toBe("submitted");
    assertCleanDiagnostics(diag, "mobile 390px short test touch/second-tap");
  } finally {
    await mobile.close();
  }
});

test("9. short test keyboard navigation responds immediately after the warning and across questions", async ({
  signedInPage: page,
}) => {
  const lesson = orderedLessons().find((entry) => ownQuestions(entry.sessionId).length > 0);
  if (!lesson) throw new Error("No lesson in content/lessons has its own test.");
  const total = ownQuestions(lesson.sessionId).length;

  await unlockAll(page);
  const attemptId = await createAttempt(page.request, lesson.sessionId);
  await page.goto(`/test/${encodeURIComponent(attemptId)}`);
  await expect(page.getByText(SHORT_TEST.question(1, total), { exact: true })).toBeVisible();

  await page
    .getByRole("navigation", { name: SHORT_TEST.dots })
    .getByRole("button", { name: new RegExp(`^Question ${total},`) })
    .click();
  await expect(page.getByText(SHORT_TEST.question(total, total), { exact: true })).toBeVisible();
  await beat(page);

  // Space on Finish triggers the still-blank warning and keeps focus on Finish.
  const finish = page.getByRole("button", { name: SHORT_TEST.finish, exact: true });
  await finish.focus();
  await page.keyboard.press("Space");
  const warning = page.getByRole("main").getByRole("alert");
  await expect(warning).toContainText("still blank");
  await expect(finish).toBeFocused();

  // Tab lands on "Go to question 1" and immediate Enter (no beat) jumps back to Question 1 + focuses the heading.
  await page.keyboard.press("Tab");
  const goToFirst = warning.getByRole("button", { name: SHORT_TEST.goTo(1), exact: true });
  await expect(goToFirst).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(SHORT_TEST.question(1, total), { exact: true })).toBeVisible();
  await expect(page.locator("#st-prompt")).toBeFocused();

  // Immediate ArrowRight / ArrowLeft / number key 1 work without waiting for the unhurried timer.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(SHORT_TEST.question(2, total), { exact: true })).toBeVisible();
  await expect(page.locator("#st-prompt")).toBeFocused();

  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText(SHORT_TEST.question(1, total), { exact: true })).toBeVisible();
  await page.keyboard.press("1");
  await expect(page.locator("[data-answer]").first()).toHaveAttribute("aria-pressed", "true");

  // Jump back to the last question, verify Back button + immediate Enter moves back one question.
  await page
    .getByRole("navigation", { name: SHORT_TEST.dots })
    .getByRole("button", { name: new RegExp(`^Question ${total},`) })
    .click();
  await expect(page.getByText(SHORT_TEST.question(total, total), { exact: true })).toBeVisible();
  const back = page.getByRole("button", { name: SHORT_TEST.previous, exact: true });
  await back.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText(SHORT_TEST.question(total - 1, total), { exact: true })).toBeVisible();

  // Return to the last question (heading focused): Space triggers warning, then deliberate Enter hands it in.
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(SHORT_TEST.question(total, total), { exact: true })).toBeVisible();
  await expect(page.locator("#st-prompt")).toBeFocused();
  await beat(page);
  await page.keyboard.press("Space");
  await expect(warning).toContainText("still blank");
  expect((await fetchAttempt(page.request, attemptId)).status).toBe("in_progress");

  await beat(page);
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("test-result").filter({ visible: true })).toBeVisible();
  expect((await fetchAttempt(page.request, attemptId)).status).toBe("submitted");
});
