"use client";

import { Download, Upload } from "lucide-react";
import { type ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { cn } from "@/components/workspace/cn";
import type { ImportResult } from "@/lib/curriculum/useCourseProgress";
import { iosBridge, isNativeBridgeHost } from "@/lib/ios/bridge";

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
/** Deferred blob URL revocation so iOS WebKit finishes streaming the download before release. */
export const EXPORT_REVOKE_DELAY_MS = 10_000;

const HOISTED_INPUT_ID = "diversified-progress-import-input";

type ActiveImportSink = {
  importProgressJson: (raw: string) => ImportResult;
  onNotice?: (notice: Notice) => void;
};

let activeImportSink: ActiveImportSink | null = null;
let hoistedInput: HTMLInputElement | null = null;
let mountedControlsCount = 0;
let pendingPickerOpen = false;

async function handleHoistedFileChange(event: Event): Promise<void> {
  pendingPickerOpen = false;
  const input = event.currentTarget as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (input) input.value = "";
  if (!file || !activeImportSink) return;
  const result = activeImportSink.importProgressJson(await file.text());
  if (result.ok) {
    const restoredCount = Math.max(result.completedCount, result.lessonCount);
    activeImportSink.onNotice?.({
      tone: "ok",
      text: `Progress restored for ${restoredCount} ${restoredCount === 1 ? "lesson" : "lessons"}.`,
    });
  } else {
    activeImportSink.onNotice?.({ tone: "error", text: result.error });
  }
}

/**
 * Ensures a persistent `<input type="file">` exists directly under `document.body` outside
 * any transient dropdown menu. On iOS Safari, opening the Files sheet blurs/closes menus;
 * hoisting the input guarantees `onChange` still fires when the learner picks a JSON backup.
 */
function ensureHoistedFileInput(): HTMLInputElement | null {
  if (typeof document === "undefined" || !document.body) return null;
  if (hoistedInput && hoistedInput.isConnected) return hoistedInput;

  const existing = document.getElementById(HOISTED_INPUT_ID);
  if (existing instanceof HTMLInputElement) {
    hoistedInput = existing;
    return hoistedInput;
  }

  const input = document.createElement("input");
  input.id = HOISTED_INPUT_ID;
  input.type = "file";
  input.accept = "application/json,.json";
  input.setAttribute("aria-hidden", "true");
  input.tabIndex = -1;
  input.className = "sr-only";
  input.dataset.hoistedProgressImport = "true";
  input.addEventListener("change", (ev) => {
    void handleHoistedFileChange(ev);
  });
  document.body.appendChild(input);
  hoistedInput = input;
  return input;
}

function cleanupHoistedFileInputIfIdle(): void {
  if (mountedControlsCount > 0 || pendingPickerOpen) return;
  if (hoistedInput?.isConnected) {
    hoistedInput.remove();
  }
  hoistedInput = null;
}

/** The progress file's name, dated so several backups sort in order. */
export function progressFileName(date: Date): string {
  return `diversified-progress-${date.toISOString().slice(0, 10)}.json`;
}

/**
 * Export saved progress as a backup file and restore one back (SPEC 7.2).
 * Imports are validated before anything changes.
 *
 * iOS / Safari hardening:
 * - Export prefers native `iosBridge.share.jsonExport`, then Web Share API (`navigator.share({ files })`),
 *   then blob download with 10s deferred `URL.revokeObjectURL`.
 * - Import prefers native `iosBridge.share.importJson`, else triggers a persistent `<input type="file">`
 *   hoisted onto `document.body` outside transient dropdown menus.
 */
export function ProgressExportControls({
  exportProgressJson,
  importProgressJson,
  className,
  variant = "default",
}: Props) {
  const [notice, setNotice] = useState<Notice>(null);
  const mountedRef = useRef(true);
  const importRef = useRef(importProgressJson);

  useEffect(() => {
    importRef.current = importProgressJson;
  }, [importProgressJson]);

  const setSafeNotice = useCallback((next: Notice) => {
    if (mountedRef.current) setNotice(next);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    mountedControlsCount += 1;
    ensureHoistedFileInput();
    const sink: ActiveImportSink = {
      importProgressJson: (raw) => importRef.current(raw),
      onNotice: setSafeNotice,
    };
    activeImportSink = sink;
    return () => {
      mountedRef.current = false;
      mountedControlsCount = Math.max(0, mountedControlsCount - 1);
      if (activeImportSink === sink && !pendingPickerOpen) {
        activeImportSink = null;
      }
      cleanupHoistedFileInputIfIdle();
    };
  }, [setSafeNotice]);

  useEffect(() => {
    if (!notice || notice.tone !== "ok") return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_AUTO_DISMISS_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function download() {
    const json = exportProgressJson();
    const filename = progressFileName(new Date());

    // 1. Native iOS WKWebView share sheet
    if (isNativeBridgeHost()) {
      const res = await iosBridge.share.jsonExport({ filename, content: json });
      if (res.ok && res.data.shared) {
        setSafeNotice({ tone: "ok", text: "Progress exported." });
        return;
      }
      if (res.ok && !res.data.shared) {
        return;
      }
    }

    // 2. iOS Safari / PWA Web Share API with File support
    if (
      typeof navigator !== "undefined" &&
      typeof File !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function"
    ) {
      const file = new File([json], filename, { type: "application/json" });
      try {
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: "Diversified progress backup",
          });
          setSafeNotice({ tone: "ok", text: "Progress exported." });
          return;
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        // Fall back to blob download if share failed.
      }
    }

    // 3. Desktop & Safari fallback blob download with 10s deferred URL.revokeObjectURL
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, EXPORT_REVOKE_DELAY_MS);
    setSafeNotice({ tone: "ok", text: "Progress exported." });
  }

  async function triggerImport() {
    // 1. Native iOS UIDocumentPickerViewController via bridge
    if (isNativeBridgeHost()) {
      const res = await iosBridge.share.importJson();
      if (res.ok) {
        if (!res.data.content) return;
        const result = importRef.current(res.data.content);
        if (result.ok) {
          const restoredCount = Math.max(result.completedCount, result.lessonCount);
          setSafeNotice({
            tone: "ok",
            text: `Progress restored for ${restoredCount} ${restoredCount === 1 ? "lesson" : "lessons"}.`,
          });
        } else {
          setSafeNotice({ tone: "error", text: result.error });
        }
        return;
      }
    }

    // 2. Web / iOS Safari hoisted persistent <input type="file">
    const input = ensureHoistedFileInput();
    if (!input) return;
    activeImportSink = {
      importProgressJson: (raw) => importRef.current(raw),
      onNotice: setSafeNotice,
    };
    pendingPickerOpen = true;
    input.click();
  }

  async function handleLocalFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const result = importRef.current(await file.text());
    if (result.ok) {
      const restoredCount = Math.max(result.completedCount, result.lessonCount);
      setSafeNotice({
        tone: "ok",
        text: `Progress restored for ${restoredCount} ${restoredCount === 1 ? "lesson" : "lessons"}.`,
      });
    } else {
      setSafeNotice({ tone: "error", text: result.error });
    }
  }

  const rowClass =
    "lg-glass-tile flex min-h-[44px] w-full cursor-pointer items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-left text-[13px] font-medium text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--blue)]/40 md:min-h-0 md:px-2.5 md:py-2 md:text-[12.5px]";

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div role={variant === "menu" ? "none" : undefined} className="flex flex-col gap-1">
        <button type="button" onClick={() => void download()} className={rowClass}>
          <Download aria-hidden="true" className="size-3.5 shrink-0 text-[var(--muted)]" />
          <span className="truncate">Export progress</span>
        </button>

        <button type="button" onClick={() => void triggerImport()} className={rowClass}>
          <Upload aria-hidden="true" className="size-3.5 shrink-0 text-[var(--muted)]" />
          <span className="truncate">Import progress</span>
        </button>

        <input
          type="file"
          accept="application/json,.json"
          aria-label="Import progress"
          tabIndex={-1}
          onChange={(ev) => void handleLocalFileChange(ev)}
          className="sr-only"
        />
      </div>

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
