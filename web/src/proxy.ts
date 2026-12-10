import { NextResponse, type NextRequest } from "next/server";
import { authkit, handleAuthkitProxy } from "@workos-inc/authkit-nextjs";
import {
  isOfflineAuthBypassEnabled,
  isWorkosAuthConfigured,
  resolvePreviewRedirectUri,
  sanitizeReturnTo,
} from "@/lib/auth/config";

function isProtectedApiPath(pathname: string): boolean {
  return pathname === "/api/rag" || pathname.startsWith("/api/rag/");
}

function isProtectedPagePath(pathname: string): boolean {
  return pathname === "/learn" || pathname.startsWith("/learn/");
}

export async function proxy(request: NextRequest) {
  if (isOfflineAuthBypassEnabled()) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;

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
    return NextResponse.next();
  }

  const previewRedirectUri = resolvePreviewRedirectUri(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? request.nextUrl.host,
  );
  const { session, headers } = await authkit(
    request,
    previewRedirectUri ? { redirectUri: previewRedirectUri } : undefined,
  );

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

  return handleAuthkitProxy(request, headers);
}

export const config = {
  matcher: [
    // Always protect every BFF route, including proxied slide PNG assets under /api/rag/api/assets/*.png.
    "/api/rag/:path*",
    // Run on all app routes while excluding Next.js static assets and public image/font files.
    "/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg|apple-icon\\.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|map|woff2?)$).*)",
  ],
};
