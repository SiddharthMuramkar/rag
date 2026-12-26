"use client";

// Shown when the root layout broke, so globals.css and rex-fusion.css may not have loaded.
// Carries its own minimal Liquid Glass tokens and respects system light/dark, reduced motion,
// and reduced transparency without importing external stylesheets or heavy modules.

import { LOST } from "@/copy/lost";
import { BRAND } from "@/copy/strings";
import { CURRICULUM_HREF } from "@/lib/links";

interface GlobalErrorProps {
  error?: Error & { digest?: string };
  retry?: () => void;
  reset?: () => void;
}

const GLOBAL_ERROR_STYLES = `
:root {
  color-scheme: light dark;
  --ge-paper: #ffffff;
  --ge-pane: #f3f3f1;
  --ge-pane-ring: inset 0 0 0 1px rgba(24, 29, 22, 0.06);
  --ge-ink: #181d16;
  --ge-ink-2: #353b32;
  --ge-muted: #585f55;
  --ge-blue: #2558d8;
  --ge-bar-bg: linear-gradient(180deg, rgba(255, 255, 253, 0.84) 0%, rgba(248, 248, 246, 0.78) 100%);
  --ge-bar-border: rgba(24, 29, 22, 0.10);
  --ge-btn-ink-bg: linear-gradient(180deg, rgba(34, 40, 31, 0.94) 0%, rgba(20, 24, 18, 0.97) 100%);
  --ge-btn-ink-bg-hover: linear-gradient(180deg, rgba(45, 53, 42, 0.96) 0%, rgba(27, 32, 25, 0.98) 100%);
  --ge-btn-ink-color: #ffffff;
  --ge-btn-ink-border: rgba(255, 255, 255, 0.14);
  --ge-btn-ink-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.28), 0 1px 2px rgba(24, 29, 22, 0.22), 0 8px 20px -8px rgba(24, 29, 22, 0.36);
  --ge-btn-glass-bg: linear-gradient(160deg, rgba(255, 255, 253, 0.72) 0%, rgba(245, 246, 243, 0.62) 100%);
  --ge-btn-glass-bg-hover: linear-gradient(158deg, rgba(255, 255, 253, 0.88) 0%, rgba(246, 247, 244, 0.84) 100%);
  --ge-btn-glass-border: rgba(24, 29, 22, 0.10);
  --ge-btn-glass-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.94), 0 1px 2px rgba(24, 29, 22, 0.05), 0 4px 12px -4px rgba(24, 29, 22, 0.10);
}
@media (prefers-color-scheme: dark) {
  :root {
    --ge-paper: #10120f;
    --ge-pane: #191b18;
    --ge-pane-ring: none;
    --ge-ink: #f2f2f0;
    --ge-ink-2: #c6cac3;
    --ge-muted: #99a095;
    --ge-blue: #7aaaff;
    --ge-bar-bg: linear-gradient(180deg, rgba(24, 27, 23, 0.80) 0%, rgba(18, 20, 17, 0.74) 100%);
    --ge-bar-border: rgba(255, 255, 255, 0.10);
    --ge-btn-ink-bg: linear-gradient(180deg, rgba(245, 245, 242, 0.95) 0%, rgba(228, 230, 225, 0.93) 100%);
    --ge-btn-ink-bg-hover: linear-gradient(180deg, rgba(255, 255, 253, 0.98) 0%, rgba(238, 240, 235, 0.96) 100%);
    --ge-btn-ink-color: #10120f;
    --ge-btn-ink-border: rgba(255, 255, 255, 0.65);
    --ge-btn-ink-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.95), 0 1px 3px rgba(0, 0, 0, 0.42), 0 10px 26px -10px rgba(0, 0, 0, 0.68);
    --ge-btn-glass-bg: linear-gradient(160deg, rgba(34, 38, 33, 0.68) 0%, rgba(22, 25, 21, 0.60) 100%);
    --ge-btn-glass-bg-hover: linear-gradient(160deg, rgba(44, 49, 42, 0.82) 0%, rgba(30, 34, 29, 0.72) 100%);
    --ge-btn-glass-border: rgba(255, 255, 255, 0.10);
    --ge-btn-glass-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.20), 0 1px 3px rgba(0, 0, 0, 0.34), 0 6px 16px -6px rgba(0, 0, 0, 0.48);
  }
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  background: var(--ge-paper);
  color: var(--ge-ink);
  font-family: Inter, -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
}
.ge-bar {
  position: sticky;
  top: 0;
  z-index: 40;
  height: 54px;
  background: var(--ge-bar-bg);
  -webkit-backdrop-filter: blur(22px) saturate(1.75);
  backdrop-filter: blur(22px) saturate(1.75);
  border-bottom: 1px solid var(--ge-bar-border);
}
.ge-bar-inner {
  max-width: 1380px;
  height: 100%;
  margin: 0 auto;
  padding: 0 24px;
  display: flex;
  align-items: center;
}
.ge-brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  color: var(--ge-ink);
  text-decoration: none;
  font-size: 18.5px;
  font-weight: 500;
  letter-spacing: -0.035em;
}
.ge-main {
  flex: 1;
  outline: none;
}
.ge-stack {
  padding: 6px;
}
.ge-pane {
  border-radius: 14px;
  background: var(--ge-pane);
  box-shadow: var(--ge-pane-ring);
  padding: 80px 65px;
}
.ge-inner {
  max-width: 640px;
  margin: 0 auto;
}
.ge-eyebrow {
  margin: 0;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 12px;
  font-weight: 500;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--ge-muted);
}
.ge-title {
  margin: 12px 0 0;
  font-size: clamp(28px, 4vw, 42px);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.032em;
  color: var(--ge-ink);
}
.ge-text {
  margin: 14px 0 0;
  font-size: 15px;
  line-height: 1.65;
  color: var(--ge-ink-2);
}
.ge-ref {
  margin: 12px 0 0;
  font-family: ui-monospace, "SF Mono", Menlo, monospace;
  font-size: 12px;
  color: var(--ge-muted);
}
.ge-actions {
  margin-top: 32px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.ge-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 46px;
  padding: 0 24px;
  border-radius: 9999px;
  font-family: inherit;
  font-size: 15px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: -0.014em;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  transition: background 180ms ease, transform 180ms ease, color 180ms ease;
}
.ge-btn:focus-visible, .ge-link:focus-visible, .ge-brand:focus-visible {
  outline: 2px solid var(--ge-blue);
  outline-offset: 3px;
}
.ge-btn-primary {
  background: var(--ge-btn-ink-bg);
  color: var(--ge-btn-ink-color);
  border: 1px solid var(--ge-btn-ink-border);
  box-shadow: var(--ge-btn-ink-shadow);
}
.ge-btn-primary:hover { background: var(--ge-btn-ink-bg-hover); }
.ge-btn-glass {
  background: var(--ge-btn-glass-bg);
  color: var(--ge-ink-2);
  border: 1px solid var(--ge-btn-glass-border);
  box-shadow: var(--ge-btn-glass-shadow);
  -webkit-backdrop-filter: blur(14px) saturate(1.55);
  backdrop-filter: blur(14px) saturate(1.55);
}
.ge-btn-glass:hover {
  background: var(--ge-btn-glass-bg-hover);
  color: var(--ge-ink);
}
.ge-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 12px;
  font-size: 14px;
  font-weight: 500;
  color: var(--ge-muted);
  text-decoration: none;
}
.ge-link:hover { color: var(--ge-ink); }
@media (max-width: 895px) {
  .ge-pane { padding: 56px 24px; }
  .ge-bar-inner { padding: 0 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .ge-btn { transition: none; }
}
@media (prefers-reduced-transparency: reduce) {
  .ge-bar, .ge-btn-glass {
    -webkit-backdrop-filter: none;
    backdrop-filter: none;
    background: var(--ge-paper);
  }
}
`;

export default function GlobalError({ error, retry, reset }: GlobalErrorProps) {
  const recover = () => {
    if (retry) {
      retry();
    } else if (reset) {
      reset();
    } else {
      window.location.reload();
    }
  };

  const digest = typeof error?.digest === "string" && error.digest.length > 0 ? error.digest : null;

  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{`${LOST.brokenTitle} · ${BRAND.name}`}</title>
        <style dangerouslySetInnerHTML={{ __html: GLOBAL_ERROR_STYLES }} />
      </head>
      <body>
        <header className="ge-bar">
          <div className="ge-bar-inner">
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- root layout broke, full page load required */}
            <a href="/" aria-label={BRAND.homeLabel} className="ge-brand">
              <svg width={16} height={16} viewBox="0 0 18 18" fill="none" aria-hidden="true">
                <rect x="1.5" y="4.5" width="4" height="12.5" rx="1.6" fill="#8ab0ff" />
                <rect x="7" y="1" width="4" height="16" rx="1.6" fill="#b080f6" />
                <rect x="12.5" y="2.5" width="4" height="14.5" rx="1.6" fill="#e070b4" />
              </svg>
              <span translate="no">{BRAND.name}</span>
            </a>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="ge-main">
          <div className="ge-stack">
            <section className="ge-pane">
              <div className="ge-inner">
                <p className="ge-eyebrow">Something Went Wrong</p>
                <h1 className="ge-title">{LOST.brokenTitle}</h1>
                <p className="ge-text">{LOST.brokenText}</p>
                {digest ? <p className="ge-ref">Reference: {digest}</p> : null}

                <div className="ge-actions">
                  <button type="button" onClick={recover} className="ge-btn ge-btn-primary">
                    {LOST.again}
                  </button>
                  <a href={CURRICULUM_HREF} className="ge-btn ge-btn-glass">
                    Explore Curriculum
                  </a>
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- root layout broke, full page load required */}
                  <a href="/" className="ge-link">
                    Back to Home
                  </a>
                </div>
              </div>
            </section>
          </div>
        </main>
      </body>
    </html>
  );
}
