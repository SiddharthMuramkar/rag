import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetHapticThrottleForTests } from "./haptics";
import {
  _resetIosBridgeForTests,
  callNativeBridge,
  getNativeEnv,
  iosBridge,
  isNativeBridgeHost,
  onNativeEvent,
  type NativeEnvSnapshot,
} from "./bridge";

const VALID_ENV: NativeEnvSnapshot = {
  protocolVersion: 1,
  platform: "ios",
  iosVersion: "26.1",
  appVersion: "2.0.0",
  buildNumber: "42",
  safeArea: { top: 62, bottom: 34, left: 0, right: 0 },
  notificationStatus: "authorized",
  features: {
    liveActivities: true,
    dynamicIsland: true,
    widgets: true,
    haptics: true,
    coreHaptics: true,
    appleSignIn: true,
    webAuthSession: true,
    nativeShare: true,
    nativeFileImport: true,
    pushNotifications: true,
    spotlight: true,
    appIntents: true,
    liquidGlass: true,
  },
};

const VALID_LIVE_STATE = {
  courseTitle: "Valuation",
  lessonTitle: "Cost of Equity & CAPM",
  lessonStep: "visual" as const,
  tutorPhase: "waiting_answer" as const,
  progressPct: 40,
  activeWidgetName: "WACC Calc",
  isConfusionMode: false,
  stepIndex: 2,
  activeStepId: "val-02--s2",
  quizAnswered: null,
  quizTotal: null,
  examScorePct: null,
  examUnlocked: false,
  streakCount: 3,
  sessionStartedAtEpoch: 1765500000,
};

function installNativeBridge(
  postMessageImpl: (envelope: Record<string, unknown>) => unknown = () => ({
    ok: true,
    data: { ok: true },
  }),
) {
  const postMessage = vi.fn(postMessageImpl);
  Object.defineProperty(window, "webkit", {
    configurable: true,
    writable: true,
    value: {
      messageHandlers: {
        diversifiedBridge: { postMessage },
      },
    },
  });
  return postMessage;
}

function clearNativeGlobals() {
  if (typeof window === "undefined") return;
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "__DIVERSIFIED_NATIVE_ENV__");
}

beforeEach(() => {
  _resetIosBridgeForTests();
  _resetHapticThrottleForTests();
  clearNativeGlobals();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearNativeGlobals();
  _resetIosBridgeForTests();
});

describe("web/src/lib/ios/bridge", () => {
  it("detects host availability and validates frozen native env snapshots", () => {
    expect(isNativeBridgeHost()).toBe(false);
    expect(getNativeEnv()).toBeNull();

    // Malformed native env returns null
    Object.defineProperty(window, "__DIVERSIFIED_NATIVE_ENV__", {
      configurable: true,
      writable: true,
      value: { platform: "android" },
    });
    expect(getNativeEnv()).toBeNull();

    Object.defineProperty(window, "__DIVERSIFIED_NATIVE_ENV__", {
      configurable: true,
      writable: true,
      value: Object.freeze(VALID_ENV),
    });
    expect(getNativeEnv()).toEqual(VALID_ENV);

    installNativeBridge();
    expect(isNativeBridgeHost()).toBe(true);
  });

  it("handles SSR (window undefined) gracefully", () => {
    vi.stubGlobal("window", undefined);
    expect(isNativeBridgeHost()).toBe(false);
    expect(getNativeEnv()).toBeNull();
  });

  it("sends versioned v1 envelopes with monotonic ids and handles errors/malformed replies", async () => {
    // Non-native host returns capability_unavailable
    const noHost = await callNativeBridge("capabilities.get");
    expect(noHost).toEqual({
      ok: false,
      error: { code: "capability_unavailable", message: expect.any(String) },
    });

    const postMessage = installNativeBridge((env) => {
      if (env.method === "capabilities.get") {
        return { ok: true, data: VALID_ENV };
      }
      if (env.method === "fail.known") {
        return { ok: false, error: { code: "permission_denied", message: "Denied" } };
      }
      if (env.method === "fail.unknown_code") {
        return { ok: false, error: { code: "something_else", message: "Mystery" } };
      }
      if (env.method === "fail.malformed") {
        return "not-an-envelope";
      }
      if (env.method === "fail.throw") {
        throw new Error("XPC dropped");
      }
      return { ok: true, data: { ok: true } };
    });

    const caps = await iosBridge.capabilities.get();
    expect(caps).toEqual({ ok: true, data: VALID_ENV });
    expect(postMessage).toHaveBeenCalledWith({
      v: 1,
      id: "bridge-1",
      method: "capabilities.get",
      payload: {},
    });

    // Invalid capabilities data from native host
    postMessage.mockReturnValueOnce({ ok: true, data: { bad: true } });
    expect(await iosBridge.capabilities.get()).toMatchObject({
      ok: false,
      error: { code: "internal_error" },
    });

    expect(await callNativeBridge("fail.known")).toEqual({
      ok: false,
      error: { code: "permission_denied", message: "Denied" },
    });
    expect(await callNativeBridge("fail.unknown_code")).toEqual({
      ok: false,
      error: { code: "internal_error", message: "Mystery" },
    });
    expect(await callNativeBridge("fail.malformed")).toMatchObject({
      ok: false,
      error: { code: "internal_error" },
    });
    expect(await callNativeBridge("fail.throw")).toEqual({
      ok: false,
      error: { code: "internal_error", message: "XPC dropped" },
    });

    postMessage.mockRejectedValueOnce("non-error rejection");
    expect(await callNativeBridge("fail.string")).toEqual({
      ok: false,
      error: { code: "internal_error", message: "non-error rejection" },
    });
  });

  it("validates and routes liveActivity, widget, haptics, auth, push, navigation, theme, and viewport namespaces", async () => {
    const postMessage = installNativeBridge((env) => {
      if (env.method === "share.jsonExport") {
        return { ok: true, data: { completed: true } };
      }
      if (env.method === "share.importJson") {
        return { ok: true, data: { cancelled: false, filename: "backup.json", json: '{"v":2}' } };
      }
      if (env.method === "share.text") {
        return { ok: true, data: { shared: true } };
      }
      return { ok: true, data: { ok: true } };
    });

    // liveActivity start / update / end + validation + 4KB ceiling
    expect(
      await iosBridge.liveActivity.start({
        courseSlug: "valuation",
        courseCode: "VAL-301",
        lessonId: "val-02",
        lessonTitle: "CAPM",
        totalSteps: 4,
        state: VALID_LIVE_STATE,
      }),
    ).toEqual({ ok: true, data: { ok: true } });

    expect(await iosBridge.liveActivity.start({ courseSlug: "" })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });
    expect(
      await iosBridge.liveActivity.start({
        courseSlug: "valuation",
        courseCode: "VAL-301",
        lessonId: "val-02",
        lessonTitle: "x".repeat(4200),
        totalSteps: 4,
        state: VALID_LIVE_STATE,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });

    expect(
      await iosBridge.liveActivity.update({
        lessonId: "val-02",
        state: VALID_LIVE_STATE,
      }),
    ).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.liveActivity.update({ lessonId: "" })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });
    expect(
      await iosBridge.liveActivity.update({
        lessonId: "val-02",
        alertBody: "x".repeat(4200),
        state: VALID_LIVE_STATE,
      }),
    ).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });

    expect(await iosBridge.liveActivity.end({ lessonId: "val-02" })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(await iosBridge.liveActivity.end({ dismissalPolicy: "invalid" })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });

    // widget.syncProgress
    expect(
      await iosBridge.widget.syncProgress({
        masteredLessons: 5,
        totalLessons: 45,
        completedCourses: 1,
        totalCourses: 7,
        updatedAtEpochMs: Date.now(),
      }),
    ).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.widget.syncProgress({ masteredLessons: -1 })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });

    // haptics namespace (reuses triggerHaptic + typed methods)
    expect(await iosBridge.haptics.trigger("optimal_star")).toBe(true);
    expect(await iosBridge.haptics.impact({ style: "medium", intensity: 0.8 })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(
      await iosBridge.haptics.impact({ style: "invalid" as "light" }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });
    expect(await iosBridge.haptics.selection()).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.haptics.notification({ type: "success" })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(
      await iosBridge.haptics.notification({ type: "bad" as "success" }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });
    expect(await iosBridge.haptics.pattern({ preset: "credit_cliff" })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(
      await iosBridge.haptics.pattern({ preset: "nope" as "credit_cliff" }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });

    // share native paths
    expect(
      await iosBridge.share.jsonExport({
        filename: "progress.json",
        content: '{"ok":1}',
        title: "Backup",
      }),
    ).toEqual({ ok: true, data: { shared: true } });
    expect(await iosBridge.share.jsonExport({ filename: "", content: "{}" })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });
    expect(await iosBridge.share.text({ title: "Hi", text: "Notes" })).toEqual({
      ok: true,
      data: { shared: true },
    });
    expect(await iosBridge.share.text({ title: "", text: "" })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });
    expect(await iosBridge.share.importJson()).toEqual({
      ok: true,
      data: { content: '{"v":2}', filename: "backup.json" },
    });
    expect(await iosBridge.share.importJson({ maxBytes: -5 })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });
    postMessage.mockReturnValueOnce({ ok: true, data: { cancelled: true } });
    expect(await iosBridge.share.importJson()).toEqual({
      ok: true,
      data: { content: null, filename: null },
    });

    // auth namespace
    expect(await iosBridge.auth.signIn({ provider: "apple", returnTo: "/learn" })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(
      await iosBridge.auth.signIn({ provider: "github" as "apple" }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });
    expect(await iosBridge.auth.signOut()).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.auth.getSession()).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.auth.deleteAccount({ confirm: "DELETE" })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(
      await iosBridge.auth.deleteAccount({ confirm: 123 as unknown as string }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });
    expect(await iosBridge.auth.syncSession({ authenticated: false, user: null })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(
      await iosBridge.auth.syncSession({ authenticated: "yes" as unknown as boolean }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });
    expect(await iosBridge.auth.refreshSession()).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.auth.requestAppleReauth()).toEqual({ ok: true, data: { ok: true } });

    // push namespace
    expect(await iosBridge.push.requestPermission({ provisional: true })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(
      await iosBridge.push.requestPermission({ provisional: "no" as unknown as boolean }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });
    expect(await iosBridge.push.getTokens()).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.push.registerToken({ provisional: false })).toEqual({
      ok: true,
      data: { ok: true },
    });

    // navigation namespace
    expect(await iosBridge.navigation.openExternal({ url: "https://example.com" })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(await iosBridge.navigation.openExternal({ url: "javascript:alert(1)" })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });
    expect(
      await iosBridge.navigation.setRouteState({ path: "/learn", title: "Journey" }),
    ).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.navigation.setRouteState({ path: "", title: "" })).toMatchObject({
      ok: false,
      error: { code: "invalid_payload" },
    });

    // theme namespace sends Swift-compatible ThemeSyncPayload fields
    await iosBridge.theme.sync({ theme: "dark" });
    expect(postMessage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "theme.sync",
        payload: expect.objectContaining({
          theme: "dark",
          resolved: "dark",
          preference: "dark",
          backgroundHex: "#0d0f12",
          statusBarStyle: "lightContent",
        }),
      }),
    );
    await iosBridge.theme.sync({ theme: "light" });
    expect(
      await iosBridge.theme.sync({ theme: "sepia" as "light" }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });

    // viewport namespace
    expect(await iosBridge.viewport.getMetrics()).toEqual({ ok: true, data: { ok: true } });
    expect(await iosBridge.viewport.setTurnActive({ active: true, turnId: "t1" })).toEqual({
      ok: true,
      data: { ok: true },
    });
    expect(
      await iosBridge.viewport.setTurnActive({ active: "yes" as unknown as boolean }),
    ).toMatchObject({ ok: false, error: { code: "invalid_payload" } });
  });

  it("provides graceful non-native fallbacks for share, openExternal, and push.registerToken", async () => {
    // Web Share fallback for jsonExport + text
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "share", { configurable: true, value: shareMock });
    Object.defineProperty(navigator, "canShare", { configurable: true, value: canShareMock });

    expect(
      await iosBridge.share.jsonExport({ filename: "p.json", content: "{}" }),
    ).toEqual({ ok: true, data: { shared: true } });
    expect(await iosBridge.share.text({ title: "T", text: "Body" })).toEqual({
      ok: true,
      data: { shared: true },
    });

    // User cancellation
    const abortErr = Object.assign(new Error("cancelled"), { name: "AbortError" });
    shareMock.mockRejectedValueOnce(abortErr);
    expect(
      await iosBridge.share.jsonExport({ filename: "p.json", content: "{}" }),
    ).toMatchObject({ ok: false, error: { code: "user_cancelled" } });

    shareMock.mockRejectedValueOnce(abortErr);
    expect(await iosBridge.share.text({ title: "T", text: "Body" })).toMatchObject({
      ok: false,
      error: { code: "user_cancelled" },
    });

    // Unavailable web share
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    expect(
      await iosBridge.share.jsonExport({ filename: "p.json", content: "{}" }),
    ).toMatchObject({ ok: false, error: { code: "capability_unavailable" } });
    expect(await iosBridge.share.text({ title: "T", text: "Body" })).toMatchObject({
      ok: false,
      error: { code: "capability_unavailable" },
    });

    // openExternal web fallback
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    expect(await iosBridge.navigation.openExternal({ url: "https://example.com" })).toEqual({
      ok: true,
      data: { opened: true },
    });
    expect(openSpy).toHaveBeenCalledWith("https://example.com", "_blank", "noopener,noreferrer");

    // push.registerToken with token posts to BFF endpoint
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ registered: true }), { status: 200 }))
      .mockResolvedValueOnce(new Response("err", { status: 500 }))
      .mockRejectedValueOnce(new Error("offline"));
    vi.stubGlobal("fetch", fetchMock);

    expect(
      await iosBridge.push.registerToken({
        token: "a".repeat(64),
        kind: "live_activity_update",
        activityId: "acc-01",
      }),
    ).toEqual({ ok: true, data: { registered: true } });
    expect(
      await iosBridge.push.registerToken({ token: "a".repeat(64), kind: "apns_alert" }),
    ).toMatchObject({ ok: false, error: { code: "io_failed" } });
    expect(
      await iosBridge.push.registerToken({ token: "a".repeat(64), kind: "apns_alert" }),
    ).toMatchObject({ ok: false, error: { code: "io_failed", message: "offline" } });
  });

  it("dispatches normalized Swift -> JS events via __diversifiedNativeEmit and isolates errors", () => {
    const navHandler = vi.fn();
    const throwingHandler = vi.fn(() => {
      throw new Error("boom");
    });
    const lifecycleHandler = vi.fn();
    const authHandler = vi.fn();
    const safeAreaHandler = vi.fn();
    const appearanceHandler = vi.fn();
    const viewportHandler = vi.fn();
    const pushHandler = vi.fn();
    const laHandler = vi.fn();

    const unsubs = [
      onNativeEvent("native:navigate", throwingHandler),
      onNativeEvent("native:navigate", navHandler),
      onNativeEvent("native:lifecycleChanged", lifecycleHandler),
      onNativeEvent("native:authChanged", authHandler),
      onNativeEvent("native:safeAreaChanged", safeAreaHandler),
      onNativeEvent("native:appearanceChanged", appearanceHandler),
      onNativeEvent("native:viewportChanged", viewportHandler),
      onNativeEvent("push:tokenUpdated", pushHandler),
      onNativeEvent("liveActivity:stateChanged", laHandler),
    ];

    const emit = (window as unknown as { __diversifiedNativeEmit: (e: unknown) => void })
      .__diversifiedNativeEmit;

    // JSON string & object payloads
    emit(JSON.stringify({ event: "native:navigate", detail: { path: "/learn", source: "widget" } }));
    expect(navHandler).toHaveBeenCalledWith({ path: "/learn", source: "widget" });

    emit({ event: "native:lifecycleChanged", detail: { state: "active", isOnline: true } });
    expect(lifecycleHandler).toHaveBeenCalledWith({ state: "active", isOnline: true });

    emit({
      event: "native:authChanged",
      detail: {
        authenticated: true,
        user: { id: "u1", email: "a@b.com", firstName: "A", lastName: null },
      },
    });
    expect(authHandler).toHaveBeenCalledWith(
      expect.objectContaining({ authenticated: true, userId: "u1" }),
    );

    // Nested Swift safeArea shape normalizes to top-level insets
    emit({
      event: "native:safeAreaChanged",
      detail: { safeArea: { top: 68, bottom: 34, left: 0, right: 0 }, orientation: "portrait" },
    });
    expect(safeAreaHandler).toHaveBeenCalledWith({
      top: 68,
      bottom: 34,
      left: 0,
      right: 0,
      orientation: "portrait",
    });

    // Swift appearance shape (systemTheme) normalizes to theme + systemTheme
    emit({
      event: "native:appearanceChanged",
      detail: { systemTheme: "dark", reducedMotion: true, reducedTransparency: false, highContrast: false },
    });
    expect(appearanceHandler).toHaveBeenCalledWith({
      theme: "dark",
      systemTheme: "dark",
      reducedMotion: true,
      reducedTransparency: false,
      highContrast: false,
    });

    // Swift viewport shape (windowSize) normalizes to width + height
    emit({
      event: "native:viewportChanged",
      detail: {
        windowSize: { width: 393, height: 852 },
        safeArea: { top: 59, bottom: 34, left: 0, right: 0 },
        keyboard: { visible: true, height: 302, animationDurationMs: 250 },
        orientation: "portrait",
      },
    });
    expect(viewportHandler).toHaveBeenCalledWith({
      width: 393,
      height: 852,
      safeArea: { top: 59, bottom: 34, left: 0, right: 0 },
      keyboard: { visible: true, height: 302, animationDurationMs: 250 },
      orientation: "portrait",
    });

    emit({
      event: "push:tokenUpdated",
      detail: {
        kind: "live_activity_update",
        token: "abcd",
        activityId: "acc-01",
        bundleId: "com.diversified.app",
        environment: "sandbox",
      },
    });
    expect(pushHandler).toHaveBeenCalledWith({
      kind: "live_activity_update",
      token: "abcd",
      activityId: "acc-01",
      bundleId: "com.diversified.app",
      environment: "sandbox",
    });

    emit({
      event: "liveActivity:stateChanged",
      detail: { lessonId: "acc-01", state: "active" },
    });
    expect(laHandler).toHaveBeenCalledWith({
      activityId: "acc-01",
      lessonId: "acc-01",
      state: "active",
    });

    // Invalid JSON, unknown events, and malformed details are ignored silently
    emit("{invalid json");
    emit(null);
    emit({ event: "unknown:event", detail: {} });
    emit({ event: "native:navigate", detail: { path: "" } });
    emit({ event: "native:lifecycleChanged", detail: { state: "weird" } });
    emit({ event: "native:authChanged", detail: { authenticated: "yes" } });
    emit({ event: "native:safeAreaChanged", detail: { top: "bad" } });
    emit({ event: "native:appearanceChanged", detail: { theme: "blue" } });
    emit({ event: "native:viewportChanged", detail: { width: "x" } });
    emit({ event: "push:tokenUpdated", detail: { kind: "apns", token: "" } });
    emit({ event: "liveActivity:stateChanged", detail: { state: "active" } });

    expect(navHandler).toHaveBeenCalledTimes(1);

    // Unsubscribe cleans up cleanly
    for (const unsub of unsubs) unsub();
    // Double unsubscribe is safe
    unsubs[0]?.();
    emit({ event: "native:navigate", detail: { path: "/learn/accounting" } });
    expect(navHandler).toHaveBeenCalledTimes(1);
  });
});
