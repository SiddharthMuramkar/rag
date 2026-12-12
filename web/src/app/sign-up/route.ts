import { NextResponse, type NextRequest } from "next/server";
import { getSignUpUrl } from "@workos-inc/authkit-nextjs";
import {
  isAuthEnforced,
  isWorkosAuthConfigured,
  resolvePreviewRedirectUri,
  sanitizeReturnTo,
} from "@/lib/auth/config";

export async function GET(request: NextRequest) {
  const returnTo = sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo"));

  if (!isAuthEnforced()) {
    return NextResponse.redirect(new URL(returnTo, request.url), {
      status: 307,
      headers: { "cache-control": "no-store" },
    });
  }

  if (!isWorkosAuthConfigured()) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "auth_unconfigured");
    return NextResponse.redirect(loginUrl, {
      status: 307,
      headers: { "cache-control": "no-store" },
    });
  }

  const redirectUri = resolvePreviewRedirectUri(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host,
  );
  try {
    const authorizationUrl = await getSignUpUrl(
      redirectUri ? { returnTo, redirectUri } : { returnTo },
    );
    return NextResponse.redirect(authorizationUrl, {
      status: 307,
      headers: { "cache-control": "no-store" },
    });
  } catch {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("error", "oauth_failed");
    return NextResponse.redirect(loginUrl, {
      status: 307,
      headers: { "cache-control": "no-store" },
    });
  }
}
