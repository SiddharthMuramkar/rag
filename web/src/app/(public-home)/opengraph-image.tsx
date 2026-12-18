import { ImageResponse } from "next/og";
import { BRAND } from "@/copy/strings";
import { COURSE_STATS } from "@/lib/curriculum/courseCatalog";

const OG_HEADLINE = "Understand money, business, and value.";
const OG_STATS = `${COURSE_STATS.courses} courses · ${COURSE_STATS.lessons} lessons · ${COURSE_STATS.tests} short tests`;

export const alt = `${BRAND.name} — ${OG_HEADLINE}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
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
          fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
          position: "relative",
        }}
      >
        {/* Top bar: Diversified mark + wordmark */}
        <div
          style={{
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
              padding: "10px 20px",
              borderRadius: "999px",
              background: "rgba(255, 255, 255, 0.06)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              fontSize: "20px",
              fontWeight: 500,
              color: "#c6cac3",
            }}
          >
            {OG_STATS}
          </div>
        </div>

        {/* Center editorial statement */}
        <div style={{ display: "flex", flexDirection: "column", gap: "22px", maxWidth: "960px" }}>
          <div
            style={{
              fontSize: "72px",
              fontWeight: 600,
              lineHeight: 1.06,
              letterSpacing: "-0.035em",
              color: "#f2f2f0",
            }}
          >
            {OG_HEADLINE}
          </div>
          <div
            style={{
              fontSize: "27px",
              lineHeight: 1.45,
              color: "#c6cac3",
              maxWidth: "880px",
            }}
          >
            Plain-English lessons, interactive numbers you can move, a tutor you can ask, and short
            tests that confirm you&apos;ve got it.
          </div>
        </div>

        {/* Bottom hairline bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            width: "100%",
            paddingTop: "24px",
            borderTop: "1px solid rgba(255, 255, 255, 0.12)",
            fontSize: "20px",
            color: "#99a095",
          }}
        >
          <span>From reading financial statements to valuing a business</span>
          <span style={{ color: "#f2f2f0", fontWeight: 500 }}>shipped-it.dev</span>
        </div>
      </div>
    ),
    { ...size },
  );
}
