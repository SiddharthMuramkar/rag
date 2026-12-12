// @vitest-environment node
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { GET } from "./route";

describe("GET /auth/ios-callback", () => {
  it("renders a safe no-store HTML fallback linking back into diversified://auth/callback", async () => {
    const res = await GET(
      new NextRequest("https://diversified.app/auth/ios-callback?code=abc123&state=st_1"),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");

    const html = await res.text();
    expect(html).toContain("Returning to Diversified");
    expect(html).toContain('href="diversified://auth/callback?code=abc123&amp;state=st_1"');
    expect(html).toContain('href="/login"');
  });

  it("handles error callbacks and escapes unsafe query characters", async () => {
    const res = await GET(
      new NextRequest(
        'https://diversified.app/auth/ios-callback?error=access_denied&state=%22%3Cscript%3E',
      ),
    );
    const html = await res.text();
    expect(html).toContain("Sign-in was canceled");
    expect(html).not.toContain("<script>");
  });

  it("works with zero query params", async () => {
    const res = await GET(new NextRequest("https://diversified.app/auth/ios-callback"));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain('href="diversified://auth/callback"');
  });
});
