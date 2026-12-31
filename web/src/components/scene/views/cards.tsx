"use client";

// Pictures made of cards and paper: options side by side, and a receipt that adds up.

import type { CardsView, ReceiptView } from "@/generated/lesson-steps";
import { useReach } from "../domain";
import { SceneIcon } from "../icons";
import { clamp, Rich, toneClass, useGlide, type ViewProps } from "../kit";
import { GAP, layReceipt, needOf, PAPER, said, type Said } from "./heights";

interface Layout { columns: number; lying: boolean; size: number; big: number; height: number }
/** The largest type at which every card fits. */
function layCards(n: number, cards: readonly Said[], w: number, h: number, columns: number, lying: boolean): Layout | null {
  const rows = Math.ceil(n / columns);
  const room = (h - GAP * (rows - 1)) / rows;
  for (const size of [20, 19, 18, 17, 16, 15, 14, 13]) {
    const { need, big } = needOf(cards, (w - GAP * (columns - 1)) / columns, lying, size);
    // A card with a little air looks calm; one of twice the height it needs looks empty.
    if (need <= room) return { columns, lying, size, big, height: Math.min(room, need * 1.45) };
  }
  return null;
}

export function CardsPic({ view, r, w, h }: ViewProps<CardsView>) {
  const n = view.cards.length;
  const cards = useReach(r, (s) => said(view, s));
  // Two stand side by side, four stand two by two where there is room, and everything else lies in rows.
  const standing = n === 2 || (n === 4 && w > 440) ? layCards(n, cards, w, h, 2, false) : null;
  const { columns, lying, size, big, height } = (standing && standing.size >= 15 ? standing : (layCards(n, cards, w, h, 1, true) ?? standing)) ?? { columns: 1, lying: true, size: 13, big: 18, height: (h - GAP * (n - 1)) / n };
  return (
    <div className="sc-cards" data-lying={lying} style={{ gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))`, gridAutoRows: height, fontSize: size }}>
      {view.cards.map((c, i) => {
        const wins = c.win != null && r.num(c.win) !== 0;
        const dull = !wins && view.cards.some((o) => o.win != null && r.num(o.win) !== 0);
        return (
          <div key={i} className={`sc-card ${toneClass(c.tone)}`} data-wins={wins} data-dull={dull}>
            {c.icon ? <span className="sc-icon"><SceneIcon name={c.icon} size={size * (lying ? 1.33 : 1.73)} /></span> : null}
            <div>
              <span className="sc-card-title">
                <b>{r.text(c.title)}</b>
                {wins ? (
                  <>
                    <svg className="sc-win-mark" aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
                      <circle cx="7" cy="7" r="6" fill="currentColor" fillOpacity="0.14" stroke="currentColor" strokeWidth="1.4" />
                      <path d="M4.3 7.2 6.2 9.1 9.8 5.2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span className="sr-only">Meets the mark</span>
                  </>
                ) : null}
              </span>
              {!lying && c.big ? <div className="sc-value" style={{ fontSize: big }}>{r.text(c.big)}</div> : null}
              {(c.lines ?? []).map((l, k) => <p key={k}><Rich text={r.text(l)} /></p>)}
            </div>
            {lying && c.big ? <div className="sc-value" style={{ fontSize: big }}>{r.text(c.big)}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

export function ReceiptPic({ view, r, w, h }: ViewProps<ReceiptView>) {
  const v = useGlide(view.lines.map((l) => r.num(l.value)));
  const { size, lines, tall, fmt, width, roomy } = layReceipt(view, r, w, h);
  const spare = clamp((h - PAPER - tall) / lines.length, 0, roomy ? 24 : 16);
  // Green means money in, so a total that only adds up costs or parts stays plain.
  const gain = view.lines.some((l) => l.role === "minus");
  const nothing = r.write(0, fmt);
  return (
    <div className="sc-paper-wrap" style={{ left: (w - width) / 2, top: Math.max(0, (h - PAPER - tall - spare * lines.length) / 2.4), width }}>
    <div className="sc-paper" style={{ maxHeight: h }}>
      <div className="sc-paper-head">{r.text(view.heading)}</div>
      {view.lines.map((l, i) => {
        const sum = l.role === "total";
        const rawAmount = r.write(l.role === "minus" ? Math.abs(v[i]) : v[i], fmt);
        const amount = l.role === "minus" ? rawAmount.replace(/^\+/, "") : rawAmount;
        // Nothing taken off is just nothing: no minus sign, and no red.
        const off = amount !== nothing && (l.role === "minus" || v[i] < 0);
        return (
          <div key={i} className="sc-paper-line" data-role={l.role} style={{ height: lines[i].need + spare, fontSize: sum ? size + 1.5 : size }}>
            <span>
              {r.text(l.label)}
              {l.term ? <small data-below={lines[i].below}>{l.term}</small> : null}
            </span>
            <span data-off={off} data-gain={sum && gain && !off}>{l.role === "minus" && off ? `−${amount}` : amount}</span>
          </div>
        );
      })}
    </div>
    </div>
  );
}
