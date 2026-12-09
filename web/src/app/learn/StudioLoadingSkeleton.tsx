/** Deterministic loading shell for Suspense around search-param studio routes. */
export function StudioLoadingSkeleton() {
  return (
    <div className="flex h-dvh flex-col bg-[var(--paper)]">
      <div className="h-[54px] shrink-0 border-b border-[var(--rule)] bg-[var(--paper)] px-4" />
      <div className="flex flex-1 gap-2.5 bg-[var(--wash)] p-2.5">
        <div className="flex-1 rounded-[10px] border border-[var(--line)] bg-[var(--paper)]" />
        <div className="hidden flex-1 rounded-[10px] border border-[var(--line)] bg-[var(--paper)] lg:block" />
      </div>
    </div>
  );
}
