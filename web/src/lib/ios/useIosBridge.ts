"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  getNativeEnv,
  iosBridge,
  isNativeBridgeHost,
  onNativeEvent,
  type NativeEnvSnapshot,
  type NativeSafeAreaInsets,
} from "./bridge";

export interface UseIosBridgeOptions {
  onNavigate?: (path: string, source?: string) => void;
  onLifecycleChange?: (
    state: "active" | "inactive" | "background",
    isOnline?: boolean,
  ) => void;
  syncPushTokens?: boolean;
}

export interface UseIosBridgeResult {
  isNative: boolean;
  env: NativeEnvSnapshot | null;
  bridge: typeof iosBridge;
}

interface BridgeStoreSnapshot {
  isNative: boolean;
  env: NativeEnvSnapshot | null;
}

const SERVER_SNAPSHOT: BridgeStoreSnapshot = Object.freeze({
  isNative: false,
  env: null,
});

let cachedClientSnapshot: BridgeStoreSnapshot | null = null;
let safeAreaOverride: NativeSafeAreaInsets | null = null;
let storeVersion = 0;

function sameSafeArea(
  a: NativeSafeAreaInsets | undefined,
  b: NativeSafeAreaInsets | undefined,
): boolean {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.top === b.top && a.bottom === b.bottom && a.left === b.left && a.right === b.right;
}

function sameEnv(a: NativeEnvSnapshot | null, b: NativeEnvSnapshot | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.protocolVersion === b.protocolVersion &&
    a.platform === b.platform &&
    a.iosVersion === b.iosVersion &&
    a.appVersion === b.appVersion &&
    a.buildNumber === b.buildNumber &&
    a.notificationStatus === b.notificationStatus &&
    sameSafeArea(a.safeArea, b.safeArea)
  );
}

export function getIosBridgeServerSnapshot(): BridgeStoreSnapshot {
  return SERVER_SNAPSHOT;
}

function getClientSnapshot(): BridgeStoreSnapshot {
  const isNative = isNativeBridgeHost();
  const baseEnv = getNativeEnv();
  const env =
    baseEnv && safeAreaOverride ? { ...baseEnv, safeArea: safeAreaOverride } : baseEnv;

  if (
    cachedClientSnapshot &&
    cachedClientSnapshot.isNative === isNative &&
    sameEnv(cachedClientSnapshot.env, env)
  ) {
    return cachedClientSnapshot;
  }

  cachedClientSnapshot = { isNative, env };
  return cachedClientSnapshot;
}

function subscribe(onStoreChange: () => void): () => void {
  const unsubscribeSafeArea = onNativeEvent("native:safeAreaChanged", (insets) => {
    safeAreaOverride = {
      top: insets.top,
      bottom: insets.bottom,
      left: insets.left,
      right: insets.right,
    };
    storeVersion += 1;
    cachedClientSnapshot = null;
    onStoreChange();
  });

  const unsubscribeAuth = onNativeEvent("native:authChanged", () => {
    storeVersion += 1;
    cachedClientSnapshot = null;
    onStoreChange();
  });

  return () => {
    unsubscribeSafeArea();
    unsubscribeAuth();
  };
}

/** Resets cached client snapshot state between unit tests. */
export function _resetIosBridgeStoreForTests(): void {
  cachedClientSnapshot = null;
  safeAreaOverride = null;
  storeVersion = 0;
}

/** Exposes store update counter for deterministic testing. */
export function _getIosBridgeStoreVersionForTests(): number {
  return storeVersion;
}

/**
 * React 19 hydration-safe hook exposing native iOS bridge host status,
 * `.atDocumentStart` environment snapshot, and typed `iosBridge` client.
 *
 * `getServerSnapshot` ALWAYS returns `{ isNative: false, env: null }` so SSR HTML
 * and initial client hydration match with zero React hydration warnings.
 */
export function useIosBridge(options?: UseIosBridgeOptions): UseIosBridgeResult {
  const snap = useSyncExternalStore(subscribe, getClientSnapshot, getIosBridgeServerSnapshot);

  const onNavigate = options?.onNavigate;
  const onLifecycleChange = options?.onLifecycleChange;
  const syncPushTokens = options?.syncPushTokens ?? false;

  useEffect(() => {
    if (!snap.isNative || !onNavigate) return;
    return onNativeEvent("native:navigate", (detail) => {
      onNavigate(detail.path, detail.source);
    });
  }, [snap.isNative, onNavigate]);

  useEffect(() => {
    if (!snap.isNative || !onLifecycleChange) return;
    return onNativeEvent("native:lifecycleChanged", (detail) => {
      onLifecycleChange(detail.state, detail.isOnline);
    });
  }, [snap.isNative, onLifecycleChange]);

  useEffect(() => {
    if (!snap.isNative || !syncPushTokens) return;
    return onNativeEvent("push:tokenUpdated", (detail) => {
      void iosBridge.push.registerToken({
        token: detail.token,
        kind: detail.kind,
        activityId: detail.activityId ?? null,
        bundleId: detail.bundleId ?? "com.diversified.app",
        environment: detail.environment ?? "production",
      });
    });
  }, [snap.isNative, syncPushTokens]);

  return { ...snap, bridge: iosBridge };
}
