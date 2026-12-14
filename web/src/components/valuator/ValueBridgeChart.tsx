"use client";

import type { FcffInputs, FcffOutput } from "@/lib/finance/fcffValuator";
import { fmtCompact } from "./formatters";

interface ValueBridgeChartProps {
  inputs: FcffInputs;
  output: FcffOutput;
}

interface BridgeStep {
  readonly key: string;
  readonly label: string;
  readonly delta: number;
  readonly start: number;
  readonly end: number;
  readonly isTotal?: boolean;
  readonly color: string;
}

export function ValueBridgeChart({ inputs, output }: ValueBridgeChartProps) {
  const sym = inputs.currencySymbol;

  const rawSteps: Array<{
    key: string;
    label: string;
    amount: number;
    isTotal?: boolean;
    color: string;
  }> = [
    {
      key: "op",
      label: "Operating",
      amount: output.valueOfOperatingAssets,
      isTotal: true,
      color: "var(--fin-equity)",
    },
    {
      key: "debt",
      label: "Debt",
      amount: -inputs.bookDebt,
      color: "var(--fin-debt)",
    },
    ...(inputs.minorityInterests !== 0
      ? [
          {
            key: "mi",
            label: "Minority",
            amount: -inputs.minorityInterests,
            color: "var(--fin-risk)",
          },
        ]
      : []),
    {
      key: "cash",
      label: "Cash",
      amount: inputs.cash,
      color: "var(--fin-cash)",
    },
    ...(inputs.crossHoldings !== 0
      ? [
          {
            key: "nonop",
            label: "Non-Op",
            amount: inputs.crossHoldings,
            color: "var(--fin-structure)",
          },
        ]
      : []),
    ...(output.options.totalOptionValue > 0.01
      ? [
          {
            key: "opt",
            label: "Options",
            amount: -output.options.totalOptionValue,
            color: "var(--fin-growth)",
          },
        ]
      : []),
    {
      key: "eq",
      label: "Equity",
      amount: output.valueOfCommonEquity,
      isTotal: true,
      color: "var(--fin-cash)",
    },
  ];

  let running = 0;
  const steps: BridgeStep[] = rawSteps.map((item) => {
    if (item.isTotal) {
      running = item.amount;
      return {
        key: item.key,
        label: item.label,
        delta: item.amount,
        start: 0,
        end: item.amount,
        isTotal: true,
        color: item.color,
      };
    }
    const start = running;
    const end = running + item.amount;
    running = end;
    return {
      key: item.key,
      label: item.label,
      delta: item.amount,
      start,
      end,
      color: item.color,
    };
  });

  const allValues = steps.flatMap((s) => [s.start, s.end, 0]);
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const span = Math.max(1, maxVal - minVal);
  const paddedMin = minVal - span * 0.08;
  const paddedMax = maxVal + span * 0.14;
  const paddedSpan = paddedMax - paddedMin;

  const width = 520;
  const height = 220;
  const padX = 24;
  const padTop = 26;
  const padBottom = 34;
  const plotH = height - padTop - padBottom;
  const plotW = width - padX * 2;
  const slotW = plotW / steps.length;
  const barW = Math.min(48, slotW * 0.62);

  const yOf = (val: number) => padTop + ((paddedMax - val) / paddedSpan) * plotH;
  const zeroY = yOf(0);

  return (
    <section aria-label="Enterprise to equity value bridge" className="lg-glass-card p-5">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-sm font-semibold text-[var(--ink)]">
            Enterprise-to-Equity Bridge
          </h3>
          <p className="text-xs text-[var(--ink-3)]">
            How operating value converts into common equity ({inputs.unitScale})
          </p>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Bridge from operating assets ${fmtCompact(output.valueOfOperatingAssets, sym)} to common equity ${fmtCompact(output.valueOfCommonEquity, sym)}`}
        className="h-auto w-full select-none"
      >
        {/* Zero baseline */}
        <line
          x1={padX}
          y1={zeroY}
          x2={width - padX}
          y2={zeroY}
          stroke="var(--line)"
          strokeWidth={1}
          strokeDasharray="3 3"
        />

        {steps.map((step, idx) => {
          const cx = padX + slotW * idx + slotW / 2;
          const x = cx - barW / 2;
          const y1 = yOf(Math.max(step.start, step.end));
          const y2 = yOf(Math.min(step.start, step.end));
          const barH = Math.max(3, y2 - y1);
          const nextStep = steps[idx + 1];
          const connectorY = yOf(step.end);
          const signPrefix = !step.isTotal && step.delta > 0 ? "+" : "";
          const labelY = step.delta >= 0 || step.isTotal ? y1 - 7 : y2 + 13;

          return (
            <g key={step.key}>
              {nextStep && !nextStep.isTotal && (
                <line
                  x1={x + barW}
                  y1={connectorY}
                  x2={padX + slotW * (idx + 1) + slotW / 2 - barW / 2}
                  y2={connectorY}
                  stroke="var(--line)"
                  strokeWidth={1}
                  strokeDasharray="2 2"
                />
              )}
              <rect
                x={x}
                y={y1}
                width={barW}
                height={barH}
                rx={6}
                fill={step.color}
                fillOpacity={step.isTotal ? 0.9 : 0.78}
              />
              <text
                x={cx}
                y={Math.max(13, Math.min(height - padBottom + 10, labelY))}
                textAnchor="middle"
                className="fill-[var(--ink)] text-[10.5px] font-semibold tabular-nums"
              >
                {signPrefix}
                {fmtCompact(step.delta, sym)}
              </text>
              <text
                x={cx}
                y={height - 10}
                textAnchor="middle"
                className="fill-[var(--ink-3)] text-[10.5px] font-medium"
              >
                {step.label}
              </text>
            </g>
          );
        })}
      </svg>
    </section>
  );
}
