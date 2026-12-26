"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { SceneView } from "@/components/scene/SceneView";
import type { Scene } from "@/generated/lesson-steps";
import { cn } from "@/lib/cn";
import { ACCOUNTING_OVERVIEW_HREF } from "@/lib/curriculum/courseCatalog";

/**
 * Unlayered scene.css gives `.scene` height: 100% and `.scene-canvas` flex: 1 above 900px.
 * Inside a flowing page pane, pin the drawing canvas to its 244px tall from 640px up
 * while keeping scene.css's per-kind `--phone-h` on narrow phones.
 */
const SCENE_FRAME_CLASS =
  "min-[640px]:[&_.scene]:h-auto! min-[640px]:[&_.scene-canvas]:flex-none! min-[640px]:[&_.scene-canvas]:h-[244px]!";

/** Fallback clinic profit-vs-cash picture matching Course 1's overview lesson when no scene prop is supplied. */
const DEFAULT_CLINIC_SCENE: Scene = {
  title: "Follow the clinic's money for a month",
  controls: [
    {
      type: "switch",
      id: "paid",
      label: "Every patient pays on the day",
      start: false,
    },
  ],
  values: [],
  view: {
    kind: "bridge",
    start: { label: "Start of month", value: "100000", tone: "auto" },
    moves: [
      { label: "Patients paid", value: "10000", tone: "auto" },
      {
        label: '{if(paid,"Bills paid today","Waiting for $20,000")|s}',
        value: "if(paid,20000,0)",
        tone: "auto",
      },
      { label: "Running costs", value: "-12000", tone: "auto" },
      { label: "The scanner", value: "-15000", tone: "auto" },
    ],
    end_label: "In the bank",
    fmt: "$",
  },
  say: [
    {
      when: "paid",
      text: "Now everyone has paid. You still made $18,000, but the bank is up only **$3,000**. The other $15,000 became a scanner.",
    },
    {
      when: null,
      text: "You made $18,000, yet your bank balance is down to **$83,000**. $20,000 is still with your patients, and $15,000 became a scanner.",
    },
  ],
  task: {
    text: "Get every patient to pay on the day, then check the bank.",
    done: "paid",
  },
};

const CLINIC_AMOUNTS = {
  openingCash: 100_000,
  cashSales: 10_000,
  billedInvoice: 20_000,
  operatingExpenses: 12_000,
  equipmentPurchase: 15_000,
} as const;

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

export interface ClinicShowcaseItem {
  id: string;
  label: string;
  badge: string;
  description: readonly string[];
  scene: Scene;
  lessonHref?: string;
  lessonLabel?: string;
}

export interface ClinicPaymentDemoProps {
  /** Primary clinic profit-vs-cash picture loaded from Course 1's financial statements overview lesson. */
  scene?: Scene;
  /** Optional companion clinic pictures (such as the three financial pages) to explore in the same showcase. */
  extraScenes?: readonly ClinicShowcaseItem[];
}

export function ClinicPaymentDemo({
  scene,
  extraScenes = [],
}: ClinicPaymentDemoProps = {}) {
  const tabBaseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  const primaryItem: ClinicShowcaseItem = {
    id: "clinic-cash",
    label: "Cash vs. profit",
    badge: "Neighborhood Clinic · Month 1",
    description: [
      `Your clinic opens the month with ${dollars.format(CLINIC_AMOUNTS.openingCash)} in the bank. It collects ${dollars.format(CLINIC_AMOUNTS.cashSales)} from some customers and bills another ${dollars.format(CLINIC_AMOUNTS.billedInvoice)} for work already done.`,
      `It pays ${dollars.format(CLINIC_AMOUNTS.operatingExpenses)} in running costs and spends ${dollars.format(CLINIC_AMOUNTS.equipmentPurchase)} on equipment. Flip the switch in the picture to see which numbers move and which stay put.`,
    ],
    scene: scene ?? DEFAULT_CLINIC_SCENE,
    lessonHref: ACCOUNTING_OVERVIEW_HREF,
    lessonLabel: "Open this full lesson",
  };

  const items: readonly ClinicShowcaseItem[] = [primaryItem, ...extraScenes];
  const safeIndex = activeIndex < items.length ? activeIndex : 0;
  const activeItem = items[safeIndex] ?? primaryItem;
  const hasTabs = items.length > 1;

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let targetIndex: number | null = null;
    if (event.key === "ArrowRight") {
      targetIndex = (index + 1) % items.length;
    } else if (event.key === "ArrowLeft") {
      targetIndex = (index - 1 + items.length) % items.length;
    } else if (event.key === "Home") {
      targetIndex = 0;
    } else if (event.key === "End") {
      targetIndex = items.length - 1;
    }

    if (targetIndex !== null) {
      event.preventDefault();
      setActiveIndex(targetIndex);
      tabRefs.current[targetIndex]?.focus();
    }
  };

  return (
    <div className="space-y-4">
      {hasTabs ? (
        <div
          role="tablist"
          aria-label="Clinic interactive pictures"
          className="lg-glass-segment grid w-full grid-cols-2 items-center gap-0.5 rounded-full p-1 sm:inline-flex sm:w-auto sm:max-w-full"
        >
          {items.map((item, index) => {
            const active = index === safeIndex;
            return (
              <button
                key={item.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                id={`${tabBaseId}-tab-${item.id}`}
                type="button"
                role="tab"
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                aria-controls={`${tabBaseId}-panel-${item.id}`}
                onClick={() => setActiveIndex(index)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={cn(
                  "cursor-pointer rounded-full border px-2 py-1.5 text-center leading-tight max-[899px]:min-h-11 text-[13px] font-medium transition-[background,border-color,box-shadow,color] duration-[180ms] motion-reduce:transition-none min-[375px]:whitespace-nowrap min-[375px]:px-2.5 sm:px-3.5",
                  active
                    ? "lg-glass-segment-active text-[var(--ink)]"
                    : "border-transparent text-[var(--ink-2)] hover:text-[var(--ink)]",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>
      ) : null}

      <div
        id={hasTabs ? `${tabBaseId}-panel-${activeItem.id}` : undefined}
        role={hasTabs ? "tabpanel" : undefined}
        aria-labelledby={hasTabs ? `${tabBaseId}-tab-${activeItem.id}` : undefined}
        className="grid gap-5 lg:grid-cols-12 lg:items-start"
      >
        <div className="space-y-4 lg:col-span-5">
          <span className="inline-flex items-center gap-2 text-[12px] font-medium text-[var(--muted)]">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--fin-cash)]" />
            <span>{activeItem.badge}</span>
          </span>

          <div className="space-y-3.5 text-[16px] leading-[1.6] text-[var(--ink-2)]">
            {activeItem.description.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          {activeItem.lessonHref && activeItem.lessonLabel ? (
            <div className="pt-1">
              <Link
                href={activeItem.lessonHref}
                className="group inline-flex items-center gap-1.5 text-[14px] font-medium text-[var(--ink)] transition-opacity hover:opacity-80"
              >
                <span>{activeItem.lessonLabel}</span>
                <ArrowRight
                  aria-hidden="true"
                  className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
                />
              </Link>
            </div>
          ) : null}
        </div>

        <div
          data-course-content=""
          className={cn("min-w-0 lg:col-span-7", SCENE_FRAME_CLASS)}
        >
          <SceneView key={activeItem.id} scene={activeItem.scene} />
        </div>
      </div>
    </div>
  );
}
