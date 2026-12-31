import { NextResponse, type NextRequest } from "next/server";
import { authkit, handleAuthkitProxy } from "@workos-inc/authkit-nextjs";
import {
  getOfflineMockUser,
  isMaintainer,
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

/** Pages that need someone signed in, with everything under them. */
const LEARNER_PAGES = ["/learn", "/test", "/notebook", "/progress", "/value", "/history"] as const;

const isUnder = (pathname: string, page: string): boolean => pathname === page || pathname.startsWith(`${page}/`);

const isProtectedPagePath = (pathname: string): boolean => LEARNER_PAGES.some((page) => isUnder(pathname, page));

/**
 * A GET/HEAD fetch from page code (such as a Next.js link prefetch) is not a top-level document visit.
 * Next.js strips its own prefetch headers before proxy runs, so we recognize background fetches by sec-fetch-dest.
 * Redirecting a segment prefetch to /login replays the protected segment header against /login, which 404s;
 * answering 200 with an empty text/plain body avoids Next 16's null-body InvariantError on 204, lets prefetches
 * drop quietly, and turns any real client navigation into a document visit that redirects cleanly to /login.
 */
function isBackgroundFetch(request: NextRequest): boolean {
  return (
    (request.method === "GET" || request.method === "HEAD") &&
    request.headers.get("sec-fetch-dest") === "empty"
  );
}

function dropSignedOutPrefetch(): NextResponse {
  return new NextResponse("", {
    status: 200,
    headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" },
  });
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
  const isDevPage = isUnder(pathname, "/dev");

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
      // A page the browser fetches ahead of time is not a visit. Right after "Sign out" it would sign them back in.
      if (shouldRedirectSignedInFromLogin(request) && !isBackgroundFetch(request)) {
        const destination = resolveSameOriginRedirect(
          request.nextUrl.searchParams.get("returnTo"),
          request.url,
        );
        return withOfflineMockCookie(NextResponse.redirect(destination, 307));
      }
      // After "Sign out" (or duplicate/malformed mock cookie), stay signed out until /login.
      if (isOfflineMockRequestSignedOut(request)) {
        if (!isProtectedPagePath(pathname)) return NextResponse.next();
        if (isBackgroundFetch(request)) return dropSignedOutPrefetch();
        const loginUrl = new URL("/login", request.url);
        loginUrl.searchParams.set("returnTo", sanitizeReturnTo(`${pathname}${search}`));
        return NextResponse.redirect(loginUrl, 307);
      }

      // Only a browser without the cookie needs it. Sent with every page, a late answer would undo a "Sign out".
      const response = NextResponse.next();
      const known = request.cookies.has(OFFLINE_MOCK_COOKIE_NAME);
      return known || pathname.startsWith("/api/") ? response : withOfflineMockCookie(response);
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
      if (isBackgroundFetch(request)) return dropSignedOutPrefetch();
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

  if (isDevPage && !isMaintainer(session.user?.id)) return new NextResponse(null, { status: 404 });

  if (isProtectedApiPath(pathname) && !session.user) {
    return NextResponse.json(
      { message: "Authentication required." },
      { status: 401 },
    );
  }

  if (isProtectedPagePath(pathname) && !session.user) {
    if (isBackgroundFetch(request)) return dropSignedOutPrefetch();
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("returnTo", sanitizeReturnTo(`${pathname}${search}`));
    return handleAuthkitProxy(request, headers, { redirect: loginUrl.toString() });
  }

  if (session.user && shouldRedirectSignedInFromLogin(request) && !isBackgroundFetch(request)) {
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
    "/notebook/:path*",
    "/progress/:path*",
    "/value/:path*",
    "/history/:path*",
    "/dev/:path*",
  ],
};
