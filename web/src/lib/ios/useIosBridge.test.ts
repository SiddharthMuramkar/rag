import { createElement } from "react";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { _resetIosBridgeForTests, type NativeEnvSnapshot } from "./bridge";
import {
  _getIosBridgeStoreVersionForTests,
  _resetIosBridgeStoreForTests,
  getIosBridgeServerSnapshot,
  useIosBridge,
} from "./useIosBridge";

const NATIVE_ENV: NativeEnvSnapshot = {
  protocolVersion: 1,
  platform: "ios",
  iosVersion: "26.1",
  appVersion: "2.0.0",
  buildNumber: "10",
  safeArea: { top: 59, bottom: 34, left: 0, right: 0 },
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

function installNativeHost() {
  Object.defineProperty(window, "__DIVERSIFIED_NATIVE_ENV__", {
    configurable: true,
    writable: true,
    value: Object.freeze(NATIVE_ENV),
  });
  Object.defineProperty(window, "webkit", {
    configurable: true,
    writable: true,
    value: {
      messageHandlers: {
        diversifiedBridge: {
          postMessage: vi.fn().mockResolvedValue({ ok: true, data: { ok: true } }),
        },
      },
    },
  });
}

function clearNativeHost() {
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "webkit");
  Reflect.deleteProperty(window as unknown as Record<string, unknown>, "__DIVERSIFIED_NATIVE_ENV__");
}

beforeEach(() => {
  _resetIosBridgeForTests();
  _resetIosBridgeStoreForTests();
  clearNativeHost();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  clearNativeHost();
  _resetIosBridgeForTests();
  _resetIosBridgeStoreForTests();
});

describe("useIosBridge", () => {
  it("always returns { isNative: false, env: null } from getServerSnapshot and SSR renderToString", () => {
    installNativeHost();
    expect(getIosBridgeServerSnapshot()).toEqual({ isNative: false, env: null });

    function Probe() {
      const { isNative, env } = useIosBridge();
      return createElement("span", {
        "data-native": String(isNative),
        "data-env": env ? "present" : "null",
      });
    }

    const html = renderToString(createElement(Probe));
    expect(html).toContain('data-native="false"');
    expect(html).toContain('data-env="null"');
  });

  it("returns isNative=false on web browsers and isNative=true with env inside native host", () => {
    const webHook = renderHook(() => useIosBridge());
    expect(webHook.result.current.isNative).toBe(false);
    expect(webHook.result.current.env).toBeNull();
    webHook.unmount();

    installNativeHost();
    _resetIosBridgeStoreForTests();
    const nativeHook = renderHook(() => useIosBridge());
    expect(nativeHook.result.current.isNative).toBe(true);
    expect(nativeHook.result.current.env).toEqual(NATIVE_ENV);
    expect(nativeHook.result.current.bridge).toBeDefined();
    nativeHook.unmount();
  });

  it("reacts to native:safeAreaChanged and native:authChanged events", () => {
    installNativeHost();
    const { result } = renderHook(() => useIosBridge());
    expect(result.current.env?.safeArea?.top).toBe(59);

    const emit = (window as unknown as { __diversifiedNativeEmit: (e: unknown) => void })
      .__diversifiedNativeEmit;

    act(() => {
      emit({
        event: "native:safeAreaChanged",
        detail: { safeArea: { top: 68, bottom: 34, left: 0, right: 0 }, orientation: "portrait" },
      });
    });

    expect(result.current.env?.safeArea?.top).toBe(68);
    expect(_getIosBridgeStoreVersionForTests()).toBe(1);

    act(() => {
      emit({
        event: "native:authChanged",
        detail: { authenticated: false },
      });
    });
    expect(_getIosBridgeStoreVersionForTests()).toBe(2);
  });

  it("wires optional navigate, lifecycle, and push token callbacks only when native", async () => {
    installNativeHost();
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify({ registered: true }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const onNavigate = vi.fn();
    const onLifecycleChange = vi.fn();

    function Consumer() {
      useIosBridge({ onNavigate, onLifecycleChange, syncPushTokens: true });
      return null;
    }

    const { unmount } = render(createElement(Consumer));
    const emit = (window as unknown as { __diversifiedNativeEmit: (e: unknown) => void })
      .__diversifiedNativeEmit;

    act(() => {
      emit({
        event: "native:navigate",
        detail: { path: "/learn/valuation?lesson=val-02", source: "live_activity" },
      });
      emit({
        event: "native:lifecycleChanged",
        detail: { state: "background", isOnline: true },
      });
      emit({
        event: "push:tokenUpdated",
        detail: {
          kind: "live_activity_update",
          token: "a".repeat(64),
          activityId: "val-02",
          bundleId: "com.diversified.app",
          environment: "sandbox",
        },
      });
    });

    expect(onNavigate).toHaveBeenCalledWith("/learn/valuation?lesson=val-02", "live_activity");
    expect(onLifecycleChange).toHaveBeenCalledWith("background", true);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/rag/api/mobile/push/register",
        expect.objectContaining({ method: "POST" }),
      );
    });

    unmount();
  });
});
