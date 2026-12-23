import { getSignInUrl } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import {
  isAuthEnforced,
  isWorkosAuthConfigured,
  resolvePreviewRedirectUri,
  sanitizeReturnTo,
} from "@/lib/auth/config";
import {
  buildWorkosProviderAuthorizationUrl,
  FRIENDLY_LOGIN_ERRORS,
  GOOGLE_OAUTH_PROVIDER,
} from "@/lib/auth/googleOAuth";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

/** The page to come back to, from the body our own page sends. Throws when it's anything else. */
function askedFor(body: unknown): string | null {
  if (typeof body !== "object" || body === null || Array.isArray(body)) throw new TypeError("not a sign-in request");
  const { returnTo = null } = body as { returnTo?: unknown };
  if (returnTo !== null && typeof returnTo !== "string") throw new TypeError("not a sign-in request");
  return returnTo;
}

export async function POST(request: NextRequest) {
  const text = (await request.text()).trim();
  let rawReturnTo: string | null = null;
  try {
    if (text) rawReturnTo = askedFor(JSON.parse(text));
  } catch (error) {
    const code = error instanceof SyntaxError ? "invalid_json" : "invalid_request";
    return NextResponse.json({ ok: false, code, message: FRIENDLY_LOGIN_ERRORS.oauth_failed }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const returnTo = sanitizeReturnTo(rawReturnTo);

  if (!isAuthEnforced()) {
    return NextResponse.json(
      { ok: true, offlineBypass: true, url: returnTo },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  if (!isWorkosAuthConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        code: "auth_unconfigured",
        message: FRIENDLY_LOGIN_ERRORS.auth_unconfigured,
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const redirectUri = resolvePreviewRedirectUri(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host,
  );

  try {
    const authkitUrl = await getSignInUrl(
      redirectUri ? { returnTo, redirectUri } : { returnTo },
    );
    const url = buildWorkosProviderAuthorizationUrl(authkitUrl, GOOGLE_OAUTH_PROVIDER);
    return NextResponse.json(
      { ok: true, provider: GOOGLE_OAUTH_PROVIDER, url },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (process.env.NODE_ENV === "development") {
      console.error("[auth] Failed to initiate Google OAuth sign-in:", error);
    }
    return NextResponse.json(
      {
        ok: false,
        code: "oauth_failed",
        message: FRIENDLY_LOGIN_ERRORS.oauth_failed,
      },
      { status: 502, headers: NO_STORE_HEADERS },
    );
  }
}
