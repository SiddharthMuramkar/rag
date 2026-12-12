import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EXPORT_REVOKE_DELAY_MS,
  ProgressExportControls,
  progressFileName,
} from "./ProgressExportControls";

describe("progressFileName", () => {
  it("dates the progress file", () => {
    expect(progressFileName(new Date("2026-12-10T08:00:00Z"))).toBe(
      "diversified-progress-2026-12-10.json",
    );
  });
});

describe("ProgressExportControls", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    delete (window as unknown as { webkit?: unknown }).webkit;
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true, writable: true });
    Object.defineProperty(navigator, "canShare", { value: undefined, configurable: true, writable: true });
  });

  it("exports saved progress with 10s deferred URL.revokeObjectURL (iOS Safari fix) and announces success", async () => {
    vi.useFakeTimers();
    const createUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:progress-backup");
    const revokeUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    const exportProgressJson = vi.fn(() => JSON.stringify({ version: 1, lessons: {} }));
    const importProgressJson = vi.fn();

    render(
      <ProgressExportControls
        exportProgressJson={exportProgressJson}
        importProgressJson={importProgressJson}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Export progress" }));

    expect(exportProgressJson).toHaveBeenCalledTimes(1);
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    // Must NOT revoke synchronously (which aborts blob downloads in iOS WebKit)
    expect(revokeUrl).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(EXPORT_REVOKE_DELAY_MS);
    expect(revokeUrl).toHaveBeenCalledWith("blob:progress-backup");
  });

  it("prefers navigator.share({ files }) when supported on iOS Safari / PWA", async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, "share", { value: shareMock, configurable: true, writable: true });
    Object.defineProperty(navigator, "canShare", { value: canShareMock, configurable: true, writable: true });
    const createUrl = vi.spyOn(URL, "createObjectURL");

    render(
      <ProgressExportControls
        exportProgressJson={() => '{"version":2}'}
        importProgressJson={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Export progress" }));
    await waitFor(() => expect(shareMock).toHaveBeenCalledTimes(1));
    expect(createUrl).not.toHaveBeenCalled();
    expect(screen.getByRole("status")).toHaveTextContent("Progress exported.");
  });

  it("prefers native iosBridge.share.jsonExport and iosBridge.share.importJson in WKWebView", async () => {
    const postMessage = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, data: { shared: true } })
      .mockResolvedValueOnce({ ok: true, data: { content: '{"restored":true}' } });
    (window as unknown as { webkit?: unknown }).webkit = {
      messageHandlers: { diversifiedBridge: { postMessage } },
    };

    const importProgressJson = vi.fn().mockReturnValue({ ok: true, completedCount: 4, lessonCount: 4 });
    render(
      <ProgressExportControls
        exportProgressJson={() => '{"version":2}'}
        importProgressJson={importProgressJson}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Export progress" }));
    await waitFor(() => expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ method: "share.jsonExport" })));

    fireEvent.click(screen.getByRole("button", { name: "Import progress" }));
    await waitFor(() => expect(importProgressJson).toHaveBeenCalledWith('{"restored":true}'));
    expect(screen.getByRole("status")).toHaveTextContent("Progress restored for 4 lessons.");
  });

  it("hoists persistent <input type='file'> outside transient menus so onChange fires even after menu closes", async () => {
    const exportProgressJson = vi.fn(() => "{}");
    const importProgressJson = vi
      .fn()
      .mockReturnValueOnce({ ok: true, completedCount: 2, lessonCount: 3 })
      .mockReturnValueOnce({ ok: false, error: "Not a Diversified progress backup." });

    const { container, unmount } = render(
      <ProgressExportControls
        variant="menu"
        exportProgressJson={exportProgressJson}
        importProgressJson={importProgressJson}
      />,
    );

    expect(screen.getByRole("button", { name: "Export progress" })).toBeInTheDocument();
    const importButton = screen.getByRole("button", { name: "Import progress" });
    expect(importButton).toBeInTheDocument();

    const input = document.querySelector(
      'input[data-hoisted-progress-import="true"]',
    ) as HTMLInputElement;
    expect(input).not.toBeNull();
    // Hoisted directly under document.body, outside the component container
    expect(container.contains(input)).toBe(false);
    expect(document.body.contains(input)).toBe(true);

    const validFile = new File(['{"ok":true}'], "backup.json", { type: "application/json" });
    Object.defineProperty(validFile, "text", { value: () => Promise.resolve('{"ok":true}') });
    fireEvent.change(input, { target: { files: [validFile] } });

    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent("Progress restored for 3 lessons."),
    );

    const invalidFile = new File(["nope"], "bad.json", { type: "application/json" });
    Object.defineProperty(invalidFile, "text", { value: () => Promise.resolve("nope") });
    fireEvent.change(input, { target: { files: [invalidFile] } });

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent("Not a Diversified progress backup."),
    );

    // Clicking Import progress opens picker; even if menu unmounts, hoisted input still receives file!
    const clickInput = vi.spyOn(input, "click").mockImplementation(() => {});
    fireEvent.click(importButton);
    expect(clickInput).toHaveBeenCalledTimes(1);
    unmount();
    expect(document.body.contains(input)).toBe(true);
    const lateFile = new File(['{"late":true}'], "late.json", { type: "application/json" });
    Object.defineProperty(lateFile, "text", { value: () => Promise.resolve('{"late":true}') });
    importProgressJson.mockReturnValueOnce({ ok: true, completedCount: 1, lessonCount: 1 });
    fireEvent.change(input, { target: { files: [lateFile] } });
    await waitFor(() => expect(importProgressJson).toHaveBeenCalledWith('{"late":true}'));
  });
});
