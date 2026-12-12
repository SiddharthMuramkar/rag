import type { NextRequest } from "next/server";

const ALLOWED_QUERY_KEYS = ["code", "state", "error", "error_description"] as const;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildAppCallbackHref(request: NextRequest): string {
  const params = new URLSearchParams();
  for (const key of ALLOWED_QUERY_KEYS) {
    const value = request.nextUrl.searchParams.get(key);
    if (value && value.length <= 2048) {
      params.set(key, value);
    }
  }
  const qs = params.toString();
  return qs ? `diversified://auth/callback?${qs}` : "diversified://auth/callback";
}

/**
 * HTTPS Universal Link callback target for iOS 17.4+ `ASWebAuthenticationSession(callback: .https(...))`.
 * ASWebAuthenticationSession normally intercepts this URL before rendering; if opened in Safari directly,
 * this static, zero-script page offers a safe return link into the iOS app or web sign-in.
 */
export async function GET(request: NextRequest) {
  const appHref = escapeHtml(buildAppCallbackHref(request));
  const hasError = Boolean(request.nextUrl.searchParams.get("error"));
  const heading = hasError ? "Sign-in was canceled" : "Returning to Diversified";
  const description = hasError
    ? "You can return to the Diversified app to try signing in again."
    : "If the Diversified app did not open automatically, tap below to finish signing in.";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${heading} — Diversified</title>
  <style>
    :root { color-scheme: light dark; }
    body {
      margin: 0;
      min-height: 100dvh;
      display: grid;
      place-items: center;
      padding: max(24px, env(safe-area-inset-top)) 20px max(24px, env(safe-area-inset-bottom));
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif;
      background: #ffffff;
      color: #111315;
    }
    @media (prefers-color-scheme: dark) {
      body { background: #0d0f12; color: #f5f6f7; }
      .card { background: #16191f; border-color: rgba(255,255,255,0.12); }
      .muted { color: #a1a8b3; }
      .secondary { color: #d1d6df; }
    }
    .card {
      width: 100%;
      max-width: 360px;
      border-radius: 24px;
      border: 1px solid rgba(17,19,21,0.1);
      padding: 28px 24px;
      text-align: center;
      box-sizing: border-box;
    }
    h1 { margin: 0 0 10px; font-size: 20px; font-weight: 600; letter-spacing: -0.02em; }
    .muted { margin: 0 0 22px; font-size: 14px; line-height: 1.5; color: #525866; }
    .primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 46px;
      width: 100%;
      border-radius: 9999px;
      background: #2558d8;
      color: #ffffff;
      font-size: 15px;
      font-weight: 600;
      text-decoration: none;
    }
    .secondary {
      display: inline-block;
      margin-top: 14px;
      padding: 10px 12px;
      font-size: 13px;
      color: #4b5563;
      text-decoration: underline;
    }
  </style>
</head>
<body>
  <main class="card">
    <h1>${heading}</h1>
    <p class="muted">${description}</p>
    <a class="primary" href="${appHref}">Open Diversified App</a>
    <a class="secondary" href="/login">Continue on the web instead</a>
  </main>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
    },
  });
}
