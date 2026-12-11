export type MagicAuthPhase = "send" | "verify";

export interface MappedMagicAuthError {
  status: number;
  code: string;
  message: string;
}

const INVALID_CODE_CODES = new Set([
  "invalid_credentials",
  "invalid_one_time_code",
  "one_time_code_expired",
  "magic_auth_code_expired",
  "invalid_grant",
  "invalid_code",
  "code_expired",
]);

const SIGNUP_RESTRICTED_CODES = new Set([
  "sign_up_disabled",
  "email_domain_blocked",
  "organization_domain_blocked",
  "user_registration_disabled",
]);

const API_KEY_ERROR_NAMES = new Set([
  "ApiKeyRequiredException",
  "NoApiKeyProvidedException",
]);

const INVALID_EMAIL_CODES = new Set([
  "email_not_valid",
  "invalid_email",
  "email_invalid",
]);

function readStringField(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function readWorkosErrorDetails(error: unknown): {
  name?: string;
  status?: number;
  code?: string;
  message?: string;
} {
  if (!error || typeof error !== "object") {
    return {};
  }

  const record = error as Record<string, unknown>;
  const name = readStringField(record, "name");
  const status = typeof record.status === "number" ? record.status : undefined;
  const message = readStringField(record, "message");

  const rawData =
    record.rawData && typeof record.rawData === "object"
      ? (record.rawData as Record<string, unknown>)
      : undefined;

  const firstNestedError =
    Array.isArray(record.errors) &&
    record.errors[0] &&
    typeof record.errors[0] === "object"
      ? (record.errors[0] as Record<string, unknown>)
      : undefined;

  const code = (
    readStringField(record, "code") ??
    readStringField(record, "error") ??
    (rawData ? readStringField(rawData, "code") ?? readStringField(rawData, "error") : undefined) ??
    (firstNestedError ? readStringField(firstNestedError, "code") : undefined)
  )?.toLowerCase();

  return { name, status, code, message };
}

export const AUTH_UNAVAILABLE_MESSAGE =
  "Sign-in is temporarily unavailable. Please try again in a moment.";

/**
 * Maps thrown WorkOS SDK exceptions into safe, consistent user-facing HTTP responses.
 * Never leaks raw stack traces, internal WorkOS fields, env var names, or whether an account already exists.
 */
export function mapMagicAuthError(error: unknown, phase: MagicAuthPhase): MappedMagicAuthError {
  const { name, status, code, message } = readWorkosErrorDetails(error);

  if (
    (name && API_KEY_ERROR_NAMES.has(name)) ||
    (message && /requires a workos api key|no api key provided/i.test(message))
  ) {
    if (process.env.NODE_ENV === "development") {
      console.error("[auth] Magic Auth unavailable: missing WORKOS_API_KEY.");
    }
    return {
      status: 503,
      code: "auth_unconfigured",
      message: AUTH_UNAVAILABLE_MESSAGE,
    };
  }

  if (status === 429 || code === "rate_limit_exceeded" || name === "RateLimitExceededException") {
    return {
      status: 429,
      code: "rate_limited",
      message: "Too many attempts. Wait a moment before trying again.",
    };
  }

  if (code && SIGNUP_RESTRICTED_CODES.has(code)) {
    return {
      status: 403,
      code: "sign_up_disabled",
      message: "Sign-up is currently unavailable for this account.",
    };
  }

  if (phase === "verify") {
    if (
      (code && INVALID_CODE_CODES.has(code)) ||
      status === 400 ||
      status === 401 ||
      status === 422 ||
      name === "OauthException" ||
      name === "AuthenticationException"
    ) {
      return {
        status: 401,
        code: "invalid_code",
        message:
          "That 6-digit code isn’t valid or has expired. Check your latest email or request a new code.",
      };
    }

    return {
      status: 502,
      code: "verify_failed",
      message: "We couldn’t verify your code right now. Please try again in a moment.",
    };
  }

  // phase === "send"
  if (status === 401 || name === "UnauthorizedException") {
    if (process.env.NODE_ENV === "development") {
      console.error("[auth] Magic Auth send unauthorized — check server auth configuration.");
    }
    return {
      status: 503,
      code: "auth_unconfigured",
      message: AUTH_UNAVAILABLE_MESSAGE,
    };
  }

  if ((code && INVALID_EMAIL_CODES.has(code)) || status === 400 || status === 422) {
    return {
      status: 400,
      code: "invalid_email",
      message: "Enter a valid email address to receive your 6-digit code.",
    };
  }

  return {
    status: 502,
    code: "send_failed",
    message: "We couldn’t send your sign-in code right now. Please try again in a moment.",
  };
}

export function extractRequestClientContext(request: Request): {
  ipAddress?: string;
  userAgent?: string;
} {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const rawIp = forwardedFor?.split(",")[0]?.trim() || realIp?.trim() || "";
  const ipAddress = rawIp.length > 0 && rawIp.length <= 128 ? rawIp : undefined;

  const rawUa = request.headers.get("user-agent")?.trim() || "";
  const userAgent = rawUa.length > 0 ? rawUa.slice(0, 512) : undefined;

  return {
    ...(ipAddress ? { ipAddress } : {}),
    ...(userAgent ? { userAgent } : {}),
  };
}
