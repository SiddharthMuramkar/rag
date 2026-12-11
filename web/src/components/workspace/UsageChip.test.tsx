import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { UsageDto } from "@/lib/a2ui/schemas";
import { UsageChip } from "./UsageChip";

const SAMPLE_USAGE: UsageDto = {
  input_tokens: 1200,
  cached_input_tokens: 0,
  output_tokens: 180,
  reasoning_tokens: 45,
  cost_usd: 0.0012,
};

afterEach(() => {
  window.history.replaceState({}, "", "/");
});

describe("UsageChip", () => {
  it("remains completely hidden from learners by default when ?debug=1 is absent", () => {
    window.history.replaceState({}, "", "/learn/accounting");
    const { container } = render(<UsageChip usage={SAMPLE_USAGE} />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByLabelText("Token usage")).toBeNull();
    expect(screen.queryByText(/\$0\.0012/)).toBeNull();
  });

  it("renders token and USD telemetry ONLY when ?debug=1 is explicitly set in the URL", () => {
    window.history.replaceState({}, "", "/learn/accounting?debug=1");
    render(<UsageChip usage={SAMPLE_USAGE} />);
    const chip = screen.getByLabelText("Token usage");
    expect(chip).toHaveTextContent("1,200 in");
    expect(chip).toHaveTextContent("180 out");
    expect(chip).toHaveTextContent("45 reasoning");
    expect(chip).toHaveTextContent("$0.0012");
  });

  it("returns null even with ?debug=1 when usage is null or undefined", () => {
    window.history.replaceState({}, "", "/learn/accounting?debug=1");
    const { container } = render(<UsageChip usage={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});
