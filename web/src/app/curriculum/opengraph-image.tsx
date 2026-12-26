import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BRAND } from "@/copy/glass/strings";
import { COURSE_CATALOG, COURSE_STATS, type TrackGroupId } from "@/lib/curriculum/courseCatalog";

const OG_STAT_ITEMS = [
  `${COURSE_STATS.courses} Courses`,
  `${COURSE_STATS.lessons} Lessons`,
  `${COURSE_STATS.pictures} Pictures`,
] as const;

export const alt = `${BRAND.name} Curriculum — ${COURSE_STATS.courses} Courses · ${COURSE_STATS.lessons} Lessons · ${COURSE_STATS.pictures} Pictures`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const TRACK_DOT_HEX: Record<TrackGroupId, string> = {
  foundations: "#60a5fa",
  "corporate-finance": "#fbbf24",
  "valuation-investing": "#a78bfa",
};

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
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          padding: "56px 64px",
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
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                gap: "5px",
                padding: "10px 12px",
                borderRadius: "12px",
                background: "rgba(255, 255, 255, 0.06)",
                border: "1px solid rgba(255, 255, 255, 0.14)",
              }}
            >
              <div
                style={{
                  width: "7px",
                  height: "18px",
                  borderRadius: "3px",
                  backgroundColor: "#8ab0ff",
                }}
              />
              <div
                style={{
                  width: "7px",
                  height: "26px",
                  borderRadius: "3px",
                  backgroundColor: "#b080f6",
                }}
              />
              <div
                style={{
                  width: "7px",
                  height: "22px",
                  borderRadius: "3px",
                  background: "linear-gradient(180deg, #ff8b5d 0%, #e070b4 100%)",
                }}
              />
            </div>
            <span
              style={{
                fontSize: "28px",
                fontWeight: 600,
                letterSpacing: "-0.03em",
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
              padding: "9px 20px",
              borderRadius: "999px",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              background: "rgba(255, 255, 255, 0.06)",
              color: "#c6cac3",
              fontSize: "19px",
              fontWeight: 600,
              letterSpacing: "-0.015em",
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
            gap: "16px",
            maxWidth: "940px",
          }}
        >
          <div
            style={{
              fontSize: "66px",
              fontWeight: 600,
              lineHeight: 1.04,
              letterSpacing: "-0.035em",
              color: "#f2f2f0",
            }}
          >
            Seven courses, in order.
          </div>
          <div
            style={{
              fontSize: "25px",
              lineHeight: 1.4,
              letterSpacing: "-0.015em",
              color: "#b9beb6",
              maxWidth: "620px",
            }}
          >
            From reading a balance sheet to valuing a business — one plain-English step at a time.
          </div>
        </div>

        {/* Course rail chips */}
        <div style={{ position: "relative", display: "flex", flexWrap: "wrap", gap: "10px" }}>
          {COURSE_CATALOG.map((course, idx) => (
            <div
              key={course.slug}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "10px 16px",
                borderRadius: "12px",
                border:
                  idx === 0
                    ? "1px solid rgba(138, 176, 255, 0.65)"
                    : "1px solid rgba(255, 255, 255, 0.12)",
                background:
                  idx === 0 ? "rgba(37, 88, 216, 0.24)" : "rgba(255, 255, 255, 0.05)",
                fontSize: "17px",
                fontWeight: 600,
                letterSpacing: "-0.01em",
                color: idx === 0 ? "#c8dcff" : "#f2f2f0",
              }}
            >
              <div
                style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "999px",
                  backgroundColor: TRACK_DOT_HEX[course.trackGroupId],
                }}
              />
              <span style={{ color: "#99a095" }}>{String(course.order).padStart(2, "0")}</span>
              <span>{course.title}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "Inter Tight", data: headlineFont, style: "normal", weight: 600 }],
    },
  );
}
