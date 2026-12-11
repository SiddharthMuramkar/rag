/** Deterministic loading shell mirroring the calm 2-row Liquid Glass lesson workspace. */
export function StudioLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading lesson"
      className="flex h-dvh flex-col bg-[var(--paper)]"
    >
      <span className="sr-only">Loading lesson</span>

      {/* Row 1: 52px Liquid Glass top bar skeleton */}
      <div
        aria-hidden="true"
        className="lg-glass flex h-[52px] shrink-0 items-center justify-between gap-3 px-3 lg:px-4"
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="h-7 w-20 shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
          <div className="h-8 w-48 shrink animate-pulse rounded-full bg-[var(--rule)]/80 motion-reduce:animate-none sm:w-72" />
        </div>
        <div className="h-[30px] w-[30px] shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
      </div>

      {/* Row 2: 36px step pill rail skeleton */}
      <div
        aria-hidden="true"
        className="flex min-h-[36px] shrink-0 items-center justify-between gap-3 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 lg:px-4"
      >
        <div className="flex min-w-0 items-center gap-2 overflow-hidden">
          <div className="h-7 w-28 shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
          <div className="h-7 w-28 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
          <div className="hidden h-7 w-28 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none sm:block" />
          <div className="hidden h-7 w-24 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none md:block" />
        </div>
        <div className="h-7 w-28 shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
      </div>

      {/* Two headerless solid canvas panes */}
      <div
        aria-hidden="true"
        className="flex min-h-0 flex-1 gap-2.5 bg-[var(--paper)] px-2 pb-2 pt-1.5"
      >
        {/* Left pane: calm tutor conversation + floating glass composer capsule */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--pane)]">
          <div className="flex flex-1 flex-col gap-6 overflow-hidden px-5 py-6">
            <div className="flex flex-col gap-2.5">
              <div className="h-4 w-3/4 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
              <div className="h-3.5 w-full animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
              <div className="h-3.5 w-11/12 animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
              <div className="h-3.5 w-4/5 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
            </div>

            <div className="ml-auto h-9 w-2/3 max-w-[260px] animate-pulse rounded-2xl bg-[var(--rule)]/75 motion-reduce:animate-none" />

            <div className="hidden flex-col gap-2.5 pt-2 sm:flex">
              <div className="h-3.5 w-5/6 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
              <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-[var(--rule)]/45 motion-reduce:animate-none" />
            </div>
          </div>

          <div className="shrink-0 px-3 pb-3">
            <div className="lg-glass flex items-center justify-between rounded-[20px] px-4 py-3">
              <div className="h-4 w-44 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none" />
              <div className="h-8 w-8 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
            </div>
          </div>
        </div>

        {/* Right pane: headerless visual stage skeleton */}
        <div className="hidden min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] lg:flex">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-5">
            <div className="flex min-h-0 flex-1 flex-col gap-4 rounded-[14px] border border-[var(--rule)] bg-[var(--paper)] p-5">
              <div className="flex flex-col gap-2">
                <div className="h-5 w-56 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
                <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-2 rounded-[10px] bg-[var(--pane)] p-3"
                  >
                    <div className="h-2.5 w-14 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
                    <div className="h-5 w-20 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
                  </div>
                ))}
              </div>

              <div className="flex flex-1 flex-col justify-end gap-2.5 rounded-[10px] bg-[var(--pane)] p-4">
                <div className="h-3 w-2/5 animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
                <div className="h-3 w-3/4 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
                <div className="h-3 w-3/5 animate-pulse rounded-full bg-[var(--rule)]/50 motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
