import { NextResponse, type NextRequest } from "next/server";
import { authkit, handleAuthkitProxy } from "@workos-inc/authkit-nextjs";
import { verifyWorkosBearerToken } from "@/lib/auth/bearer";
import {
  getOfflineMockUser,
  isOfflineAuthBypassEnabled,
  isWorkosAuthConfigured,
  OFFLINE_MOCK_COOKIE_NAME,
  OFFLINE_MOCK_SESSION_PATH,
  resolvePreviewRedirectUri,
  sanitizeReturnTo,
} from "@/lib/auth/config";

const SPOOFABLE_IDENTITY_HEADERS = [
  "x-learner-id",
  "x-learner-sig",
  "x-learner-profile",
  "x-learner-profile-sig",
] as const;

function isProtectedApiPath(pathname: string): boolean {
  return (
    pathname === "/api/rag" ||
    pathname.startsWith("/api/rag/") ||
    pathname === "/api/account" ||
    pathname.startsWith("/api/account/")
  );
}

function isProtectedPagePath(pathname: string): boolean {
  return pathname === "/learn" || pathname.startsWith("/learn/");
}

function shouldRedirectSignedInFromLogin(request: NextRequest): boolean {
  return (
    request.nextUrl.pathname === "/login" &&
    !request.nextUrl.searchParams.has("error")
  );
}

function sanitizeIncomingRequestHeaders(request: NextRequest): Headers {
  const sanitized = new Headers(request.headers);
  for (const name of SPOOFABLE_IDENTITY_HEADERS) {
    sanitized.delete(name);
  }
  return sanitized;
}

function stripSpoofedAuthkitHeaders(headers: Headers): void {
  for (const name of SPOOFABLE_IDENTITY_HEADERS) {
    headers.delete(name);
  }
}

function copySetCookieHeaders(source: Headers, target: NextResponse): void {
  const setCookies =
    typeof source.getSetCookie === "function"
      ? source.getSetCookie()
      : source.get("set-cookie")
        ? [source.get("set-cookie") as string]
        : [];
  for (const cookieHeader of setCookies) {
    target.headers.append("set-cookie", cookieHeader);
  }
}

function clearStaleOfflineMockCookie(request: NextRequest, response: NextResponse): NextResponse {
  if (request.cookies.has(OFFLINE_MOCK_COOKIE_NAME)) {
    response.cookies.delete(OFFLINE_MOCK_COOKIE_NAME);
  }
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === OFFLINE_MOCK_SESSION_PATH) {
    const mockUser = getOfflineMockUser();
    if (!mockUser) {
      return NextResponse.json(
        { enabled: false, user: null },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.json(
      { enabled: true, user: mockUser },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (isOfflineAuthBypassEnabled()) {
    const mockUser = getOfflineMockUser();
    if (mockUser) {
      if (shouldRedirectSignedInFromLogin(request)) {
        const destination = new URL(
          sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo")),
          request.url,
        );
        const redirectResponse = NextResponse.redirect(destination, 307);
        redirectResponse.cookies.set(OFFLINE_MOCK_COOKIE_NAME, "1", {
          path: "/",
          sameSite: "lax",
          httpOnly: false,
        });
        return redirectResponse;
      }

      const response = NextResponse.next({
        request: { headers: sanitizeIncomingRequestHeaders(request) },
      });
      if (!pathname.startsWith("/api/")) {
        response.cookies.set(OFFLINE_MOCK_COOKIE_NAME, "1", {
          path: "/",
          sameSite: "lax",
          httpOnly: false,
        });
      }
      return response;
    }

    return clearStaleOfflineMockCookie(
      request,
      NextResponse.next({
        request: { headers: sanitizeIncomingRequestHeaders(request) },
      }),
    );
  }

  if (!isWorkosAuthConfigured()) {
    if (isProtectedApiPath(pathname)) {
      return NextResponse.json(
        { message: "Authentication is not configured." },
        { status: 503 },
      );
    }
    if (isProtectedPagePath(pathname)) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("error", "auth_unconfigured");
      return NextResponse.redirect(loginUrl, 307);
    }
    return clearStaleOfflineMockCookie(
      request,
      NextResponse.next({
        request: { headers: sanitizeIncomingRequestHeaders(request) },
      }),
    );
  }

  const previewRedirectUri = resolvePreviewRedirectUri(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host,
  );
  const { session, headers } = await authkit(
    request,
    previewRedirectUri ? { redirectUri: previewRedirectUri } : undefined,
  );
  stripSpoofedAuthkitHeaders(headers);

  if (isProtectedApiPath(pathname) && !session.user) {
    const bearerSession = await verifyWorkosBearerToken(request);
    if (bearerSession) {
      const sanitizedHeaders = sanitizeIncomingRequestHeaders(request);
      const allowed = clearStaleOfflineMockCookie(
        request,
        NextResponse.next({ request: { headers: sanitizedHeaders } }),
      );
      copySetCookieHeaders(headers, allowed);
      return allowed;
    }

    const unauthorized = NextResponse.json(
      { message: "Authentication required." },
      { status: 401 },
    );
    copySetCookieHeaders(headers, unauthorized);
    return unauthorized;
  }

  if (isProtectedPagePath(pathname) && !session.user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("returnTo", sanitizeReturnTo(`${pathname}${search}`));
    return handleAuthkitProxy(request, headers, { redirect: loginUrl.toString() });
  }

  if (session.user && shouldRedirectSignedInFromLogin(request)) {
    const destination = new URL(
      sanitizeReturnTo(request.nextUrl.searchParams.get("returnTo")),
      request.url,
    );
    return handleAuthkitProxy(request, headers, { redirect: destination.toString() });
  }

  return clearStaleOfflineMockCookie(request, handleAuthkitProxy(request, headers));
}

export const config = {
  matcher: [
    // Always protect every BFF route, including proxied slide PNG assets under /api/rag/api/assets/*.png.
    "/api/rag/:path*",
    // Run on all app routes while excluding Next.js static assets, Apple Universal Links AASA,
    // PWA manifest, crawl metadata, and public image/font files.
    "/((?!_next/static|_next/image|\\.well-known/apple-app-site-association|apple-app-site-association|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml|favicon\\.ico|icon\\.svg|apple-icon\\.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?)$).*)",
  ],
};
