import { getSignInUrl } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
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

const GoogleSignInBodySchema = z.object({
  returnTo: z.string().optional().nullable(),
});

export async function POST(request: NextRequest) {
  let rawReturnTo: string | null | undefined;
  const rawText = await request.text();
  if (rawText.trim().length > 0) {
    let rawBody: unknown;
    try {
      rawBody = JSON.parse(rawText);
    } catch {
      return NextResponse.json(
        {
          ok: false,
          code: "invalid_json",
          message: FRIENDLY_LOGIN_ERRORS.oauth_failed,
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const parsed = GoogleSignInBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          ok: false,
          code: "invalid_request",
          message: FRIENDLY_LOGIN_ERRORS.oauth_failed,
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    rawReturnTo = parsed.data.returnTo;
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
