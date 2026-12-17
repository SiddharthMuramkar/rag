"use client";

import { Download, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { cn } from "@/components/workspace/cn";
import type { ImportResult } from "@/lib/curriculum/useCourseProgress";

type Props = {
  exportProgressJson: () => string;
  importProgressJson: (raw: string) => ImportResult;
  className?: string;
  /**
   * "default": button + file label pair for standalone or legacy containers.
   * "menu": keyboard-reachable `role="menuitem"` translucent rows inside a glass dropdown menu.
   */
  variant?: "default" | "menu";
};

type Notice = { tone: "ok" | "error"; text: string } | null;

const NOTICE_AUTO_DISMISS_MS = 4000;

/** The progress file's name, dated so several backups sort in order. */
export function progressFileName(date: Date): string {
  return `diversified-progress-${date.toISOString().slice(0, 10)}.json`;
}

/**
 * Export saved progress as a backup file and restore one back (SPEC 7.2).
 * Imports are validated before anything changes.
 */
export function ProgressExportControls({
  exportProgressJson,
  importProgressJson,
  className,
  variant = "default",
}: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    if (!notice || notice.tone !== "ok") return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  function download() {
    const json = exportProgressJson();
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = progressFileName(new Date());
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice({ tone: "ok", text: "Progress exported." });
  }

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const result = importProgressJson(await file.text());
    if (result.ok) {
      const restoredCount = Math.max(result.completedCount, result.lessonCount);
      setNotice({
        tone: "ok",
        text: `Progress restored for ${restoredCount} ${restoredCount === 1 ? "lesson" : "lessons"}.`,
      });
    } else {
      setNotice({ tone: "error", text: result.error });
    }
  }

  const rowClass =
    "lg-glass-tile flex w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[12.5px] font-medium text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue)]/40";

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {variant === "menu" ? (
        <div role="none" className="flex flex-col gap-1">
          <button
            type="button"
            role="menuitem"
            onClick={download}
            className={rowClass}
          >
            <Download aria-hidden="true" className="size-3.5 shrink-0 text-[var(--muted)]" />
            <span className="truncate">Export progress</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => inputRef.current?.click()}
            className={rowClass}
          >
            <Upload aria-hidden="true" className="size-3.5 shrink-0 text-[var(--muted)]" />
            <span className="truncate">Import progress</span>
          </button>

          <input
            ref={inputRef}
            id={inputId}
            type="file"
            accept="application/json,.json"
            aria-label="Import progress"
            tabIndex={-1}
            onChange={(event) => void upload(event)}
            className="sr-only"
          />
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <button type="button" onClick={download} className={rowClass}>
            <Download aria-hidden="true" className="size-3.5 shrink-0 text-[var(--muted)]" />
            <span className="truncate">Export progress</span>
          </button>

          <label
            htmlFor={inputId}
            className={cn(
              rowClass,
              "focus-within:ring-2 focus-within:ring-[var(--blue)]/40",
            )}
          >
            <Upload aria-hidden="true" className="size-3.5 shrink-0 text-[var(--muted)]" />
            <span className="truncate">Import progress</span>
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept="application/json,.json"
              onChange={(event) => void upload(event)}
              className="sr-only"
            />
          </label>
        </div>
      )}

      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          aria-live={notice.tone === "error" ? "assertive" : "polite"}
          className={cn(
            "px-1 text-[12px] leading-snug",
            notice.tone === "error" ? "text-fin-risk-ink" : "text-fin-cash-ink",
          )}
        >
          {notice.text}
        </p>
      ) : null}
    </div>
  );
}
