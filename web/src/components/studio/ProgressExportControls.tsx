"use client";

import { Download, Upload } from "lucide-react";
import { useId, useRef, useState, type ChangeEvent } from "react";
import { cn } from "@/components/workspace/cn";
import type { ImportResult } from "@/lib/curriculum/useCourseProgress";

type Props = {
  exportProgressJson: () => string;
  importProgressJson: (raw: string) => ImportResult;
  className?: string;
};

type Notice = { tone: "ok" | "error"; text: string } | null;

/** The progress file's name, dated so several backups sort in order. */
export function progressFileName(date: Date): string {
  return `diversified-progress-${date.toISOString().slice(0, 10)}.json`;
}

/**
 * Export the saved progress as a JSON file and import one back (SPEC 7.2). An import is validated first: a file
 * that is not Diversified progress changes nothing and says why.
 */
export function ProgressExportControls({ exportProgressJson, importProgressJson, className }: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<Notice>(null);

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
    setNotice(
      result.ok
        ? {
            tone: "ok",
            text: `Imported ${result.completedCount} completed ${result.completedCount === 1 ? "lesson" : "lessons"} and ${result.lessonCount} lesson ${result.lessonCount === 1 ? "state" : "states"}.`,
          }
        : { tone: "error", text: result.error },
    );
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={download}
          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 text-[12px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)]"
        >
          <Download aria-hidden className="size-3.5" />
          Export progress
        </button>
        <label
          htmlFor={inputId}
          className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--paper)] px-2.5 text-[12px] font-medium text-[var(--ink)] transition-colors hover:border-[var(--ink)] focus-within:ring-2 focus-within:ring-[var(--blue)]"
        >
          <Upload aria-hidden className="size-3.5" />
          Import progress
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
      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "text-[12px] leading-snug",
            notice.tone === "error" ? "text-fin-risk-ink" : "text-fin-cash-ink",
          )}
        >
          {notice.text}
        </p>
      ) : null}
    </div>
  );
}
