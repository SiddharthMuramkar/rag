import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, expect, it, vi } from "vitest";
import { HURRY_MS, useUnhurried } from "./useUnhurried";

let now = 0;
beforeEach(() => {
  now = 10_000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
});

function Pages({ takes = 0 }: { takes?: number }) {
  const [page, setPage] = useState(1);
  const unhurried = useUnhurried(page);
  return <button onClick={() => unhurried(() => { now += takes; setPage((n) => n + 1); })}>{page}</button>;
}
const press = () => fireEvent.click(screen.getByRole("button"));

it("counts the first press at once, and a double tap as one", () => {
  render(<Pages />);
  press();
  now += 180;
  press();
  expect(screen.getByRole("button")).toHaveTextContent("2");
  now += HURRY_MS;
  press();
  expect(screen.getByRole("button")).toHaveTextContent("3");
});

it("waits for a page that was slow to come, because the second tap was meant for the one before", () => {
  render(<Pages takes={900} />);
  press();
  now += 20;
  press();
  expect(screen.getByRole("button")).toHaveTextContent("2");
});
