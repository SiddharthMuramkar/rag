"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
import { useDiversifiedAuth } from "@/components/auth/authContext";
import { useIosBridge } from "@/lib/ios/useIosBridge";

/**
 * Listens for native Swift -> JS `native:navigate` deep-link events (from Dynamic Island
 * buttons, WidgetKit, Siri App Intents, or Spotlight) and routes client-side via Next.js App Router.
 */
export function NativeNavigationBridge() {
  const router = useRouter();
  const { user } = useDiversifiedAuth();

  const handleNativeNavigate = useCallback(
    (path: string) => {
      if (path.startsWith("/") && !path.startsWith("//")) {
        router.push(path);
      }
    },
    [router],
  );

  useIosBridge({
    onNavigate: handleNativeNavigate,
    syncPushTokens: Boolean(user),
  });

  return null;
}
