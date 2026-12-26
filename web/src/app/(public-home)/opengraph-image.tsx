import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { HERO } from "@/copy/glass/landing";
import { BRAND } from "@/copy/glass/strings";
import { COURSE_STATS } from "@/lib/curriculum/courseCatalog";

const OG_HEADLINE = HERO.title;
const OG_STAT_ITEMS = [
  `${COURSE_STATS.courses} courses`,
  `${COURSE_STATS.lessons} lessons`,
  `${COURSE_STATS.pictures} pictures`,
] as const;

export const alt = `${BRAND.name} — ${OG_HEADLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

let fontPromise: Promise<Buffer> | undefined;

function loadHeadlineFont(): Promise<Buffer> {
  fontPromise ??= readFile(join(process.cwd(), "src/app/fonts/inter-tight-latin-680.ttf"));
  return fontPromise;
}

export default async function OpenGraphImage() {
  const headlineFont = await loadHeadlineFont();

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(145deg, #0b0c0b 0%, #121512 58%, #181c17 100%)",
          color: "#f2f2f0",
          fontFamily: '"Inter Tight"',
          position: "relative",
          overflow: "hidden",
        }}
      >
        {/* Subtle Liquid Glass ambient corner aura */}
        <div
          style={{
            position: "absolute",
            top: "-180px",
            right: "-120px",
            width: "680px",
            height: "680px",
            borderRadius: "999px",
            background:
              "radial-gradient(circle, rgba(138, 176, 255, 0.16) 0%, rgba(176, 128, 246, 0.09) 38%, rgba(11, 12, 11, 0) 72%)",
          }}
        />

        {/* Top bar: Diversified mark + wordmark + true stats pill */}
        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "18px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                gap: "6px",
                padding: "12px 14px",
                borderRadius: "14px",
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
              }}
            >
              <div
                style={{
                  width: "8px",
                  height: "19px",
                  borderRadius: "3px",
                  background: "#8ab0ff",
                }}
              />
              <div
                style={{
                  width: "8px",
                  height: "28px",
                  borderRadius: "3px",
                  background: "#b080f6",
                }}
              />
              <div
                style={{
                  width: "8px",
                  height: "23px",
                  borderRadius: "3px",
                  background: "linear-gradient(180deg, #ff8b5d 0%, #e070b4 100%)",
                }}
              />
            </div>
            <span
              style={{
                fontSize: "28px",
                fontWeight: 600,
                letterSpacing: "-0.025em",
                color: "#f2f2f0",
              }}
            >
              {BRAND.name}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "12px",
              padding: "10px 22px",
              borderRadius: "999px",
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              fontSize: "20px",
              fontWeight: 600,
              letterSpacing: "-0.015em",
              color: "#c6cac3",
            }}
          >
            {OG_STAT_ITEMS.map((item, idx) => (
              <div key={item} style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                {idx > 0 && (
                  <div
                    style={{
                      width: "4px",
                      height: "4px",
                      borderRadius: "999px",
                      background: "#99a095",
                    }}
                  />
                )}
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Center editorial statement */}
        <div
          style={{
            position: "relative",
            display: "flex",
            flexDirection: "column",
            gap: "22px",
            maxWidth: "960px",
          }}
        >
          <div
            style={{
              fontSize: "76px",
              fontWeight: 600,
              lineHeight: 1.04,
              letterSpacing: "-0.035em",
              color: "#f2f2f0",
              maxWidth: "760px",
            }}
          >
            {OG_HEADLINE}
          </div>
          <div
            style={{
              fontSize: "26px",
              lineHeight: 1.42,
              letterSpacing: "-0.015em",
              color: "#b9beb6",
              maxWidth: "880px",
            }}
          >
            Plain-English lessons, interactive pictures you can move, a tutor you can ask, and short
            tests that confirm you&apos;ve got it.
          </div>
        </div>

        {/* Bottom hairline bar */}
        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            paddingTop: "24px",
            borderTop: "1px solid rgba(255, 255, 255, 0.12)",
            fontSize: "20px",
            letterSpacing: "-0.01em",
            color: "#99a095",
          }}
        >
          <span>From reading financial statements to valuing a business</span>
          <span style={{ color: "#f2f2f0", fontWeight: 600 }}>shipped-it.dev</span>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "Inter Tight", data: headlineFont, style: "normal", weight: 600 }],
    },
  );
}
