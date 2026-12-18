"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { signOut } from "@workos-inc/authkit-nextjs";
import {
  OFFLINE_MOCK_COOKIE_NAME,
  OFFLINE_MOCK_SIGNED_OUT_VALUE,
  isAuthEnforced,
  isOfflineMockUserEnabled,
  isWorkosAuthConfigured,
  resolvePreviewOrigin,
} from "@/lib/auth/config";

export async function signOutAction(): Promise<void> {
  if (!isAuthEnforced() || !isWorkosAuthConfigured()) {
    const cookieStore = await cookies();
    if (isOfflineMockUserEnabled()) {
      // The offline mock learner is always known to the server; this marker makes "/" and the
      // header treat the browser as signed out until it visits /login again.
      cookieStore.set(OFFLINE_MOCK_COOKIE_NAME, OFFLINE_MOCK_SIGNED_OUT_VALUE, {
        path: "/",
        sameSite: "lax",
        httpOnly: false,
      });
    } else if (cookieStore.has(OFFLINE_MOCK_COOKIE_NAME)) {
      cookieStore.delete(OFFLINE_MOCK_COOKIE_NAME);
    }
    redirect("/");
  }
  const headerList = await headers();
  const previewOrigin = resolvePreviewOrigin(
    headerList.get("x-forwarded-host") ?? headerList.get("host"),
  );
  await signOut(previewOrigin ? { returnTo: `${previewOrigin}/` } : undefined);
}
