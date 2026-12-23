// The picture people see when someone sends them a link: the page's own headline, big enough to read in a chat.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { BRAND } from "@/copy/strings";

export const SHARE_SIZE = { width: 1200, height: 630 };

// This tool can't read the .woff2 file the browser gets, so this is that file at weight 680 with basic Latin only, made with fontTools.
const headline = await readFile(join(process.cwd(), "src/app/fonts/inter-tight-latin-680.ttf"));

/** Heights and colours of the three bars in the logo (components/brand/BrandMark.tsx), in the logo's own units. */
const BARS = [
  { height: 12.5, background: "#8ab0ff" },
  { height: 16, background: "#b080f6" },
  { height: 14.5, background: "linear-gradient(#ff8b5d, #e070b4)" },
];

function Bars({ unit, standing = false }: { unit: number; standing?: boolean }) {
  const round = unit * 1.6;
  return (
    <div style={{ display: "flex", alignItems: "flex-end", gap: unit * 1.5 }}>
      {BARS.map((bar) => (
        <div key={bar.height} style={{ width: unit * 4, height: unit * bar.height, background: bar.background, borderRadius: standing ? `${round}px ${round}px 0 0` : round }} />
      ))}
    </div>
  );
}

export function sharePicture(title: readonly string[]) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", justifyContent: "space-between", padding: "0 80px", background: "#f5f5f4", color: "#181d16", fontFamily: "Headline" }}>
        <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", padding: "70px 0 74px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 44, letterSpacing: -1 }}><Bars unit={2.4} />{BRAND.name}</div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 104, lineHeight: 1.02, letterSpacing: -3.4 }}>
            {title.map((line) => <div key={line}>{line}</div>)}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "flex-end" }}><Bars unit={19} standing /></div>
      </div>
    ),
    { ...SHARE_SIZE, fonts: [{ name: "Headline", data: headline }] },
  );
}
