/** Deterministic loading shell mirroring the single-row 52px Liquid Glass Lesson Studio. */
export function StudioLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading lesson"
      className="flex h-dvh flex-col bg-[var(--paper)]"
    >
      <span className="sr-only">Loading lesson</span>

      {/* Single 52px Liquid Glass top bar skeleton (with compact step-progress pill placeholder) */}
      <div
        aria-hidden="true"
        className="lg-glass-bar flex h-[52px] shrink-0 items-center justify-between gap-3 px-3 lg:px-4"
      >
        <div className="flex min-w-0 items-center gap-2">
          <div className="h-7 w-20 shrink-0 animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
          <div className="h-8 w-44 shrink animate-pulse rounded-full bg-[var(--rule)]/80 dark:bg-[var(--track)] motion-reduce:animate-none sm:w-64" />
          <div className="h-8 w-16 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/70 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
        </div>
        <div className="h-[30px] w-[30px] shrink-0 animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
      </div>

      {/* Two headerless solid canvas panes starting immediately below the 52px header */}
      <div
        aria-hidden="true"
        className="flex min-h-0 flex-1 gap-2.5 bg-[var(--paper)] px-2 pb-2 pt-1.5"
      >
        {/* Left pane: calm tutor conversation + overlaid floating glass composer capsule */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--pane)]">
          <div className="flex flex-1 flex-col gap-6 overflow-hidden px-5 pb-24 pt-6">
            <div className="flex flex-col gap-2.5">
              <div className="h-3 w-24 animate-pulse rounded-full bg-[var(--rule)]/65 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
              <div className="h-5 w-3/4 animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
              <div className="mt-1 h-3.5 w-full animate-pulse rounded-full bg-[var(--rule)]/65 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
              <div className="h-3.5 w-11/12 animate-pulse rounded-full bg-[var(--rule)]/65 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
              <div className="h-3.5 w-4/5 animate-pulse rounded-full bg-[var(--rule)]/60 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
            </div>

            <div className="ml-auto h-9 w-2/3 max-w-[260px] animate-pulse rounded-2xl bg-[var(--rule)]/75 dark:bg-[var(--track)] motion-reduce:animate-none" />

            <div className="hidden flex-col gap-2.5 pt-2 sm:flex">
              <div className="h-3.5 w-5/6 animate-pulse rounded-full bg-[var(--rule)]/55 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
              <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-[var(--rule)]/45 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
            </div>
          </div>

          <div className="absolute inset-x-3 bottom-3">
            <div className="lg-glass flex items-center justify-between rounded-[24px] py-2 pl-4 pr-2">
              <div className="h-4 w-44 animate-pulse rounded-full bg-[var(--rule)]/70 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
              <div className="h-[34px] w-[34px] animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
            </div>
          </div>
        </div>

        {/* Right pane: headerless visual stage skeleton with elevated inner card */}
        <div className="hidden min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] lg:flex">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-5">
            <div className="flex min-h-0 flex-1 flex-col gap-4 rounded-[16px] border border-[var(--rule)] bg-[var(--raised)] p-5">
              <div className="flex flex-col gap-2">
                <div className="h-5 w-56 animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
                <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-[var(--rule)]/60 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-2 rounded-[12px] bg-[var(--pane)] p-3"
                  >
                    <div className="h-2.5 w-14 animate-pulse rounded-full bg-[var(--rule)]/60 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
                    <div className="h-5 w-20 animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
                  </div>
                ))}
              </div>

              <div className="flex flex-1 flex-col justify-end gap-2.5 rounded-[12px] bg-[var(--pane)] p-4">
                <div className="h-3 w-2/5 animate-pulse rounded-full bg-[var(--rule)]/65 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
                <div className="h-3 w-3/4 animate-pulse rounded-full bg-[var(--rule)]/55 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
                <div className="h-3 w-3/5 animate-pulse rounded-full bg-[var(--rule)]/50 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
