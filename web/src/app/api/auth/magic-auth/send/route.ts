import { getWorkOS } from "@workos-inc/authkit-nextjs";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  isAuthEnforced,
  isInlineMagicAuthConfigured,
  sanitizeReturnTo,
} from "@/lib/auth/config";
import {
  extractRequestClientContext,
  mapMagicAuthError,
} from "@/lib/auth/magicAuthErrors";
import { FRIENDLY_LOGIN_ERRORS } from "@/lib/auth/googleOAuth";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

const SendMagicAuthSchema = z.object({
  email: z
    .string()
    .trim()
    .email("Enter a valid email address to receive your 6-digit code.")
    .max(254, "Email address is too long.")
    .transform((value) => value.toLowerCase()),
  returnTo: z.string().optional().nullable(),
});

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { code: "invalid_json", message: "Invalid request payload." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = SendMagicAuthSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message;
    return NextResponse.json(
      {
        code: "invalid_email",
        message: firstIssue || "Enter a valid email address to receive your 6-digit code.",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const { email, returnTo } = parsed.data;
  const safeReturnTo = sanitizeReturnTo(returnTo);

  if (!isAuthEnforced()) {
    return NextResponse.json(
      { ok: true, offlineBypass: true, redirectTo: safeReturnTo },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  }

  if (!isInlineMagicAuthConfigured()) {
    return NextResponse.json(
      {
        code: "auth_unconfigured",
        message: FRIENDLY_LOGIN_ERRORS.auth_unconfigured,
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const clientContext = extractRequestClientContext(request);
    // Security: discard the returned `code` and `id` — WorkOS emails the OTP directly
    // when Magic Auth email delivery is enabled, and the code must never reach the client.
    await getWorkOS().userManagement.createMagicAuth({
      email,
      ...clientContext,
    });

    return NextResponse.json({ ok: true }, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    const mapped = mapMagicAuthError(error, "send");
    return NextResponse.json(
      { code: mapped.code, message: mapped.message },
      { status: mapped.status, headers: NO_STORE_HEADERS },
    );
  }
}
