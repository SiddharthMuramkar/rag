const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  const backend = (process.env.RAGBOT_API_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
  try {
    const health = await fetch(`${backend}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(20_000),
    });
    if (health.ok && (await health.json()).status === "ok") {
      return Response.json({ status: "ok" }, { headers: NO_STORE });
    }
  } catch {
    // Keep upstream URLs and errors in the service logs.
  }
  return Response.json({ status: "unavailable" }, { status: 503, headers: NO_STORE });
}
