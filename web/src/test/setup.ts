import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
});

// Drawings load by kind in the browser. Tests that show one get them all up front, so they can look at it straight away.
vi.mock("@/components/scene/views", async (original) => {
  const views = await original<typeof import("@/components/scene/views")>();
  await Promise.all(views.ALL_KINDS.map(views.loadView));
  return views;
});
