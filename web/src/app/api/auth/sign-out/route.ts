import { getWorkOS, withAuth } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { verifyWorkosBearerToken } from "@/lib/auth/bearer";
import {
  isAuthEnforced,
  isWorkosAuthConfigured,
  OFFLINE_MOCK_COOKIE_NAME,
} from "@/lib/auth/config";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

function isSecureRequest(request: NextRequest): boolean {
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedProto === "https") return true;
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return true;
  }
}

function expireAuthCookies(request: NextRequest, response: NextResponse): void {
  const secure = isSecureRequest(request);
  const sessionCookieName = process.env.WORKOS_COOKIE_NAME?.trim() || "wos-session";
  const namesToExpire = new Set<string>([sessionCookieName, "wos-auth-verifier"]);

  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("wos-auth-verifier")) {
      namesToExpire.add(cookie.name);
    }
  }

  for (const name of namesToExpire) {
    response.cookies.set(name, "", {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure,
      maxAge: 0,
    });
  }

  response.cookies.set(OFFLINE_MOCK_COOKIE_NAME, "", {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 0,
  });
}

async function resolveSessionId(request: NextRequest): Promise<string | null> {
  try {
    const auth = await withAuth();
    if (auth.user && "sessionId" in auth && typeof auth.sessionId === "string" && auth.sessionId) {
      return auth.sessionId;
    }
  } catch {
    // Fall through to Bearer verification.
  }

  const bearer = await verifyWorkosBearerToken(request);
  return bearer?.sessionId ?? null;
}

export async function POST(request: NextRequest) {
  let revoked = false;

  if (isAuthEnforced() && isWorkosAuthConfigured()) {
    const sessionId = await resolveSessionId(request);
    if (sessionId) {
      try {
        await getWorkOS().userManagement.revokeSession({ sessionId });
        revoked = true;
      } catch {
        // Best-effort revocation: expired/already-revoked sessions should still clear cookies cleanly.
      }
    }
  }

  const response = NextResponse.json(
    { ok: true, signedOut: true, revoked },
    { status: 200, headers: NO_STORE_HEADERS },
  );
  expireAuthCookies(request, response);
  return response;
}
