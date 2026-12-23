"use client";

// Shown when the frame around every page broke, so nothing of ours has loaded, styles included. It brings the few it needs
// and follows the device's own light or dark.

import { LOST } from "@/copy/lost";
import { BRAND } from "@/copy/strings";

export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="en" style={{ colorScheme: "light dark" }}>
      <body style={{ margin: 0, background: "Canvas", color: "CanvasText", font: "17px/1.55 system-ui, sans-serif" }}>
        <title>{`${LOST.brokenTitle} · ${BRAND.name}`}</title>
        <main style={{ maxWidth: 620, margin: "0 auto", padding: "16vh 24px" }}>
          <h1 style={{ margin: 0, fontSize: 31, lineHeight: 1.12, letterSpacing: "-0.028em" }}>{LOST.brokenTitle}</h1>
          <p style={{ margin: "14px 0 26px" }}>{LOST.brokenText}</p>
          <button type="button" onClick={retry} style={{ minHeight: 50, padding: "0 25px", border: 0, borderRadius: 99, font: "inherit", fontWeight: 640, color: "#fff", background: "#2459e6", cursor: "pointer" }}>{LOST.again}</button>
        </main>
      </body>
    </html>
  );
}
