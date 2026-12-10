import { NextResponse, type NextRequest } from "next/server";
import { handleAuth } from "@workos-inc/authkit-nextjs";
import {
  DEFAULT_POST_LOGIN_PATH,
  isAuthEnforced,
  isWorkosAuthConfigured,
} from "@/lib/auth/config";

const handleWorkosCallback = handleAuth({ returnPathname: DEFAULT_POST_LOGIN_PATH });

export async function GET(request: NextRequest) {
  if (!isAuthEnforced()) {
    return NextResponse.redirect(new URL(DEFAULT_POST_LOGIN_PATH, request.url), {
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

  return handleWorkosCallback(request);
}
