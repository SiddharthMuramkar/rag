"use client";

// Read-only static visual blocks for assessment model_task surfaces.
// #96 INTEGRATION HOOK: Swap these primitive blocks with web/src/components/visuals/
// renderers once #96 lands, keeping assessment mode strictly local-state.

import type {
  Callout,
  ChartSeries,
  ComparisonTable,
  DataModelValue,
  EquationBar,
  FlowDiagram,
  MetricStrip,
  VisualComponent,
} from "@/generated/visuals";

export function formatDatum(value: DataModelValue | undefined, unit?: string | null): string {
  if (value === undefined || value === null) return "—";
  if (Array.isArray(value)) return value.filter((v) => v !== null).join(", ");
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") {
    const formatted = Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "");
    if (!unit) return formatted;
    return unit === "%" ? `${formatted}%` : unit.startsWith("$") ? `${unit}${formatted}` : `${formatted} ${unit}`;
  }
  return String(value);
}

export function StaticReadOnlyBlock({
  comp,
  data,
}: {
  comp: VisualComponent;
  data: Map<string, DataModelValue>;
}) {
  if (comp.component === "MetricStrip") {
    const strip: MetricStrip = comp;
    return (
      <div className="grid gap-2.5 sm:grid-cols-2">
        {strip.items.map((item) => (
          <div
            key={item.label}
            className="rounded-[10px] border border-[var(--glass-border)] bg-[var(--paper-soft)] px-3 py-2.5"
          >
            <p data-course-content="" className="text-[12px] text-[var(--muted)]">
              {item.label}
            </p>
            <p
              data-course-content=""
              className="font-mono text-[16px] font-semibold tabular-nums text-[var(--ink)]"
            >
              {formatDatum(data.get(item.value["@path"]), item.unit)}
            </p>
          </div>
        ))}
      </div>
    );
  }
  if (comp.component === "EquationBar") {
    const eq: EquationBar = comp;
    return (
      <div
        data-course-content=""
        className="flex flex-wrap items-center gap-2 rounded-[10px] border border-[var(--glass-border)] px-3 py-2.5 text-[13.5px]"
      >
        <span className="font-medium">
          {eq.left_label}: {formatDatum(data.get(eq.left_value["@path"]))}
        </span>
        <span>{eq.operator}</span>
        {eq.right_terms.map((term, i) => (
          <span key={term.label}>
            {i > 0 ? `${term.sign} ` : ""}
            {term.label} ({formatDatum(data.get(term.value["@path"]))})
          </span>
        ))}
      </div>
    );
  }
  if (comp.component === "ComparisonTable") {
    const table: ComparisonTable = comp;
    return (
      <div data-course-content="" className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-[var(--line)]">
              {table.columns.map((col) => (
                <th key={col} className="px-2 py-1.5 font-semibold">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.row_id} className="border-b border-[var(--line)]/60">
                <td className="px-2 py-1.5 font-medium">{row.label}</td>
                {row.cells.map((cell, idx) => (
                  <td key={idx} className="px-2 py-1.5 font-mono tabular-nums">
                    {formatDatum(data.get(cell["@path"]))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (comp.component === "ChartSeries") {
    const chart: ChartSeries = comp;
    return (
      <ul data-course-content="" className="space-y-1.5 text-[13px]">
        {chart.points.map((pt) => (
          <li key={`${pt.series ?? ""}-${pt.label}`} className="flex justify-between gap-2">
            <span>{pt.label}</span>
            <span className="font-mono tabular-nums">{formatDatum(data.get(pt.value["@path"]))}</span>
          </li>
        ))}
      </ul>
    );
  }
  if (comp.component === "Callout") {
    const note: Callout = comp;
    const text = typeof note.body === "string" ? note.body : formatDatum(data.get(note.body["@path"]));
    return (
      <div
        data-course-content=""
        className="rounded-[10px] border border-[var(--glass-border)] bg-[var(--paper-soft)] px-3 py-2 text-[13.5px] text-[var(--ink-2)]"
      >
        {note.title ? <p className="font-semibold text-[var(--ink)]">{note.title}</p> : null}
        <p>{text}</p>
      </div>
    );
  }
  if (comp.component === "FlowDiagram") {
    const flow: FlowDiagram = comp;
    return (
      <div data-course-content="" className="flex flex-wrap items-center gap-2 text-[13px]">
        {flow.nodes.map((node, idx) => (
          <span key={node.node_id} className="rounded-[8px] border border-[var(--glass-border)] px-2.5 py-1">
            {idx > 0 ? "→ " : ""}
            {node.label}
            {node.value ? ` (${formatDatum(data.get(node.value["@path"]))})` : ""}
          </span>
        ))}
      </div>
    );
  }
  return null;
}
