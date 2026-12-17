import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProgressExportControls, progressFileName } from "./ProgressExportControls";

describe("progressFileName", () => {
  it("dates the progress file", () => {
    expect(progressFileName(new Date("2026-12-10T08:00:00Z"))).toBe(
      "diversified-progress-2026-12-10.json",
    );
  });
});

describe("ProgressExportControls", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("exports saved progress as a dated JSON file and announces success", () => {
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
    expect(revokeUrl).toHaveBeenCalledWith("blob:progress-backup");
    expect(screen.getByRole("status")).toHaveTextContent("Progress exported.");
  });

  it("imports a valid progress file and reports validation errors as alerts", async () => {
    const exportProgressJson = vi.fn(() => "{}");
    const importProgressJson = vi
      .fn()
      .mockReturnValueOnce({ ok: true, completedCount: 2, lessonCount: 3 })
      .mockReturnValueOnce({ ok: false, error: "Not a Diversified progress backup." });

    render(
      <ProgressExportControls
        variant="menu"
        exportProgressJson={exportProgressJson}
        importProgressJson={importProgressJson}
      />,
    );

    expect(screen.getByRole("menuitem", { name: "Export progress" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Import progress" })).toBeInTheDocument();

    const input = screen.getByLabelText("Import progress") as HTMLInputElement;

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
  });
});
