import { NextResponse, type NextRequest } from "next/server";
import { getSignInUrl } from "@workos-inc/authkit-nextjs";
import {
  isAuthEnforced,
  isWorkosAuthConfigured,
  resolvePreviewRedirectUri,
  sanitizeReturnTo,
} from "@/lib/auth/config";
import {
  buildWorkosProviderAuthorizationUrl,
  parseOAuthProvider,
} from "@/lib/auth/googleOAuth";

export async function GET(request: NextRequest) {
  const returnTo = sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo"));
  // Supports GoogleOAuth / AppleOAuth as well as provider=google / provider=apple shorthands.
  const provider = parseOAuthProvider(request.nextUrl.searchParams.get("provider"));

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
    const baseAuthorizationUrl = await getSignInUrl(
      redirectUri ? { returnTo, redirectUri } : { returnTo },
    );
    const authorizationUrl = provider
      ? buildWorkosProviderAuthorizationUrl(baseAuthorizationUrl, provider)
      : baseAuthorizationUrl;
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
