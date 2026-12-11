"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { signOut } from "@workos-inc/authkit-nextjs";
import {
  isAuthEnforced,
  isWorkosAuthConfigured,
  resolvePreviewOrigin,
} from "@/lib/auth/config";

export async function signOutAction(): Promise<void> {
  if (!isAuthEnforced() || !isWorkosAuthConfigured()) {
    redirect("/");
  }
  const headerList = await headers();
  const previewOrigin = resolvePreviewOrigin(
    headerList.get("x-forwarded-host") ?? headerList.get("host"),
  );
  await signOut(previewOrigin ? { returnTo: `${previewOrigin}/` } : undefined);
}
