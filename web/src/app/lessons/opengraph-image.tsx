import { ImageResponse } from "next/og";
import { COURSE_OUTLINE, COURSE_TOTALS } from "@/generated/courseOutline";

export const alt = `Diversified — All ${COURSE_TOTALS.lessons} finance lessons across ${COURSE_TOTALS.tracks} classes`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: "100%",
          height: "100%",
          backgroundColor: "#10120f",
          color: "#f2f2f0",
          padding: "56px 64px",
          fontFamily: "system-ui, -apple-system, sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div style={{ display: "flex", alignItems: "flex-end", gap: "5px", height: "28px" }}>
              <div
                style={{
                  width: "7px",
                  height: "19px",
                  borderRadius: "3px",
                  backgroundColor: "#8ab0ff",
                }}
              />
              <div
                style={{
                  width: "7px",
                  height: "28px",
                  borderRadius: "3px",
                  backgroundColor: "#b080f6",
                }}
              />
              <div
                style={{
                  width: "7px",
                  height: "23px",
                  borderRadius: "3px",
                  background: "linear-gradient(180deg, #ff8b5d 0%, #e070b4 100%)",
                }}
              />
            </div>
            <span style={{ fontSize: "28px", fontWeight: 600, letterSpacing: "-0.03em" }}>
              Diversified
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              padding: "8px 18px",
              borderRadius: "999px",
              border: "1px solid #2a2d28",
              backgroundColor: "#191b18",
              color: "#c6cac3",
              fontSize: "18px",
              fontWeight: 500,
            }}
          >
            {`${COURSE_TOTALS.tracks} classes · ${COURSE_TOTALS.lessons} lessons · ${COURSE_TOTALS.tests} short tests`}
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div
            style={{
              fontSize: "62px",
              fontWeight: 600,
              lineHeight: 1.05,
              letterSpacing: "-0.035em",
              color: "#f2f2f0",
            }}
          >
            {`All ${COURSE_TOTALS.lessons} lessons, in order`}
          </div>
          <div
            style={{
              fontSize: "24px",
              lineHeight: 1.4,
              color: "#c6cac3",
              maxWidth: "880px",
            }}
          >
            From reading financial statements to valuing a real company, one plain-English step at a time.
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
          {COURSE_OUTLINE.map((track, idx) => (
            <div
              key={track.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                padding: "10px 16px",
                borderRadius: "12px",
                border: idx === 0 ? "1px solid #7aaaff" : "1px solid #2a2d28",
                backgroundColor: idx === 0 ? "#141f33" : "#191b18",
                fontSize: "17px",
                fontWeight: 500,
                color: idx === 0 ? "#a4c6ff" : "#f2f2f0",
              }}
            >
              <span style={{ color: "#99a095" }}>{`0${idx + 1}`}</span>
              <span>{track.title}</span>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
