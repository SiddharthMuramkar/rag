import { NextResponse, type NextRequest } from "next/server";
import { authkit, handleAuthkitProxy } from "@workos-inc/authkit-nextjs";
import {
  getOfflineMockUser,
  isOfflineAuthBypassEnabled,
  isOfflineMockSignedOutValues,
  isWorkosAuthConfigured,
  OFFLINE_MOCK_COOKIE_NAME,
  OFFLINE_MOCK_SESSION_PATH,
  OFFLINE_MOCK_SIGNED_IN_VALUE,
  parseCookieValues,
  resolvePreviewRedirectUri,
  resolveSameOriginRedirect,
  sanitizeReturnTo,
} from "@/lib/auth/config";

function isProtectedApiPath(pathname: string): boolean {
  return (
    pathname === "/api/bff" ||
    pathname.startsWith("/api/bff/") ||
    pathname === "/api/rag/api/course/history"
  );
}

function isProtectedPagePath(pathname: string): boolean {
  return (
    pathname === "/learn" ||
    pathname.startsWith("/learn/") ||
    pathname === "/history" ||
    pathname === "/progress" ||
    pathname.startsWith("/progress/") ||
    pathname === "/test" ||
    pathname.startsWith("/test/")
  );
}

/** The old concept map now lives at /progress. */
function isRetiredMapPath(pathname: string): boolean {
  return pathname === "/map" || pathname.startsWith("/map/");
}

function shouldRedirectSignedInFromLogin(request: NextRequest): boolean {
  return (
    request.nextUrl.pathname === "/login" &&
    !request.nextUrl.searchParams.has("error")
  );
}

function clearStaleOfflineMockCookie(request: NextRequest, response: NextResponse): NextResponse {
  if (request.cookies.has(OFFLINE_MOCK_COOKIE_NAME)) {
    response.cookies.delete(OFFLINE_MOCK_COOKIE_NAME);
  }
  return response;
}

function isOfflineMockRequestSignedOut(request: NextRequest): boolean {
  const headerValues = parseCookieValues(request.headers.get("cookie"), OFFLINE_MOCK_COOKIE_NAME);
  if (headerValues.length > 0) {
    return isOfflineMockSignedOutValues(headerValues);
  }
  const cookieValues = request.cookies
    .getAll(OFFLINE_MOCK_COOKIE_NAME)
    .map((cookie) => cookie.value);
  return isOfflineMockSignedOutValues(cookieValues);
}

function withOfflineMockCookie(response: NextResponse): NextResponse {
  response.cookies.set(OFFLINE_MOCK_COOKIE_NAME, OFFLINE_MOCK_SIGNED_IN_VALUE, {
    path: "/",
    sameSite: "lax",
    httpOnly: false,
  });
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isDevPage = pathname === "/dev" || pathname.startsWith("/dev/");

  if (isRetiredMapPath(pathname)) {
    return NextResponse.redirect(new URL("/progress", request.url), 308);
  }

  if (pathname === OFFLINE_MOCK_SESSION_PATH) {
    const mockUser = getOfflineMockUser();
    if (!mockUser) {
      return NextResponse.json(
        { enabled: false, user: null },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (isOfflineMockRequestSignedOut(request)) {
      return NextResponse.json(
        { enabled: true, user: null },
        { status: 200, headers: { "Cache-Control": "no-store" } },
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
        const destination = resolveSameOriginRedirect(
          request.nextUrl.searchParams.get("returnTo"),
          request.url,
        );
        return withOfflineMockCookie(NextResponse.redirect(destination, 307));
      }
      // After "Sign out" (or duplicate/malformed mock cookie), stay signed out until /login.
      if (isOfflineMockRequestSignedOut(request)) {
        if (!isProtectedPagePath(pathname)) return NextResponse.next();
        const loginUrl = new URL("/login", request.url);
        loginUrl.searchParams.set("returnTo", sanitizeReturnTo(`${pathname}${search}`));
        return NextResponse.redirect(loginUrl, 307);
      }

      const response = NextResponse.next();
      return pathname.startsWith("/api/") ? response : withOfflineMockCookie(response);
    }

    return clearStaleOfflineMockCookie(request, NextResponse.next());
  }

  if (!isWorkosAuthConfigured()) {
    if (isDevPage) return new NextResponse(null, { status: 404 });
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
    return clearStaleOfflineMockCookie(request, NextResponse.next());
  }

  const previewRedirectUri = resolvePreviewRedirectUri(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host,
  );
  const { session, headers } = await authkit(
    request,
    previewRedirectUri ? { redirectUri: previewRedirectUri } : undefined,
  );

  if (isDevPage) {
    const maintainers = (process.env.RAGBOT_MAINTAINER_IDS ?? "").split(",").map((id) => id.trim());
    if (!session.user || !maintainers.includes(session.user.id)) {
      return new NextResponse(null, { status: 404 });
    }
  }

  if (isProtectedApiPath(pathname) && !session.user) {
    return NextResponse.json(
      { message: "Authentication required." },
      { status: 401 },
    );
  }

  if (isProtectedPagePath(pathname) && !session.user) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("returnTo", sanitizeReturnTo(`${pathname}${search}`));
    return handleAuthkitProxy(request, headers, { redirect: loginUrl.toString() });
  }

  if (session.user && shouldRedirectSignedInFromLogin(request)) {
    const destination = resolveSameOriginRedirect(
      request.nextUrl.searchParams.get("returnTo"),
      request.url,
    );
    return handleAuthkitProxy(request, headers, { redirect: destination.toString() });
  }

  return clearStaleOfflineMockCookie(request, handleAuthkitProxy(request, headers));
}

export const config = {
  matcher: [
    // Always protect every BFF route, including proxied slide PNG assets under /api/bff/api/assets/*.png.
    "/api/bff/:path*",
    // Run on all app routes while excluding Next.js static assets, anchored crawler/OG metadata, and public static files.
    "/((?!_next/static|_next/image|(?:robots\\.txt|sitemap\\.xml|favicon\\.ico|icon\\.svg|apple-icon\\.png|opengraph-image(?:-[a-z0-9]+)?|curriculum/opengraph-image(?:-[a-z0-9]+)?)$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?)$).*)",
    // Explicitly match protected dynamic routes even if the final segment ends with a static file extension or double slash.
    "/api/bff/(.*)",
    "/learn/:path*",
    "/test/:path*",
    "/progress/:path*",
    "/history/:path*",
    "/dev/:path*",
  ],
};
