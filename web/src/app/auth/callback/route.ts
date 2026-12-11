import { NextResponse, type NextRequest } from "next/server";
import { handleAuth } from "@workos-inc/authkit-nextjs";
import {
  DEFAULT_POST_LOGIN_PATH,
  isAuthEnforced,
  isWorkosAuthConfigured,
  resolvePreviewOrigin,
} from "@/lib/auth/config";
import { mapCallbackErrorCode } from "@/lib/auth/googleOAuth";

function redirectToLoginWithError(request: NextRequest, errorCode: string): NextResponse {
  const previewOrigin = resolvePreviewOrigin(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
  );
  const loginUrl = new URL("/login", previewOrigin ?? request.url);
  loginUrl.searchParams.set("error", errorCode);
  return NextResponse.redirect(loginUrl, {
    status: 307,
    headers: { "cache-control": "no-store" },
  });
}

const handleWorkosCallback = handleAuth({
  returnPathname: DEFAULT_POST_LOGIN_PATH,
  onError: ({ error, request }) => {
    const requestUrl = request.nextUrl ?? new URL(request.url);
    const errorCode = mapCallbackErrorCode(error, requestUrl.searchParams.get("error"));
    return redirectToLoginWithError(request, errorCode);
  },
});

export async function GET(request: NextRequest) {
  if (!isAuthEnforced()) {
    return NextResponse.redirect(new URL(DEFAULT_POST_LOGIN_PATH, request.url), {
      status: 307,
      headers: { "cache-control": "no-store" },
    });
  }

  if (!isWorkosAuthConfigured()) {
    return redirectToLoginWithError(request, "auth_unconfigured");
  }

  const oauthError = request.nextUrl.searchParams.get("error");
  if (oauthError) {
    const hasStateOnly =
      request.nextUrl.searchParams.has("state") && !request.nextUrl.searchParams.has("code");
    if (!hasStateOnly) {
      return redirectToLoginWithError(request, mapCallbackErrorCode(undefined, oauthError));
    }
  }

  return handleWorkosCallback(request);
}
