/** Single-column Liquid Glass loading skeleton matching the `/learn` 7-course journey map. */
export function JourneyLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading your course journey"
      className="flex min-h-dvh flex-col bg-[var(--paper)]"
    >
      <span className="sr-only">Loading your course journey</span>

      {/* Docked 52px Liquid Glass bar skeleton */}
      <div aria-hidden="true" className="lg-glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-[52px] w-full max-w-[960px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="h-6 w-28 animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
          <div className="flex items-center gap-2">
            <div className="hidden h-8 w-24 animate-pulse rounded-full bg-[var(--rule)]/70 dark:bg-[var(--dim)]/55 motion-reduce:animate-none sm:block" />
            <div className="h-8 w-28 animate-pulse rounded-full bg-[var(--rule)]/80 dark:bg-[var(--track)] motion-reduce:animate-none" />
            <div className="h-8 w-8 animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
          </div>
        </div>
      </div>

      {/* Single-column 960px Journey shell */}
      <div
        aria-hidden="true"
        className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-20 pt-7 sm:px-6 sm:pt-9"
      >
        {/* Hero Liquid Glass Card skeleton */}
        <div className="lg-glass-card rounded-[22px] p-6 sm:p-8">
          <div className="h-3.5 w-48 animate-pulse rounded-full bg-[var(--rule)]/80 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
          <div className="mt-3.5 h-10 w-64 max-w-full animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
          <div className="mt-5 flex items-center gap-4">
            <div className="h-12 w-12 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/75 dark:bg-[var(--track)] motion-reduce:animate-none" />
            <div className="flex min-w-0 flex-1 flex-col gap-2.5">
              <div className="h-3.5 w-56 max-w-full animate-pulse rounded-full bg-[var(--rule)]/75 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
              <div className="lg-glass-progress-track h-2.5 w-full">
                <div className="h-full w-1/4 animate-pulse rounded-full bg-[var(--dim)] motion-reduce:animate-none" />
              </div>
            </div>
          </div>
          <div className="mt-6 h-[46px] w-64 max-w-full animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
        </div>

        {/* Segmented filter skeleton */}
        <div className="mt-7">
          <div className="lg-glass-segment inline-flex items-center gap-1 rounded-full p-1">
            <div className="h-7 w-16 animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
            <div className="h-7 w-24 animate-pulse rounded-full bg-[var(--rule)]/55 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
            <div className="h-7 w-24 animate-pulse rounded-full bg-[var(--rule)]/55 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
          </div>
        </div>

        {/* 7 translucent course card skeletons */}
        <div className="mt-5 flex flex-col gap-3.5">
          <div className="flex items-center gap-3 px-1">
            <div className="h-3 w-20 animate-pulse rounded-full bg-[var(--rule)]/75 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
            <div className="lg-glass-divider h-px flex-1 border-t" />
          </div>

          {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="lg-glass-card rounded-[18px] p-4 sm:p-5">
              <div className="flex items-start gap-4">
                <div className="h-11 w-11 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/80 dark:bg-[var(--track)] motion-reduce:animate-none" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <div className="h-5 w-44 max-w-full animate-pulse rounded-full bg-[var(--rule)] dark:bg-[var(--track)] motion-reduce:animate-none" />
                  <div className="h-3.5 w-4/5 animate-pulse rounded-full bg-[var(--rule)]/60 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
                  <div className="mt-1.5 flex items-center gap-3">
                    <div className="lg-glass-progress-track h-1.5 flex-1" />
                    <div className="h-3 w-28 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/65 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
                  </div>
                </div>
              </div>

              {idx === 0 ? (
                <div className="lg-glass-divider mt-4 flex flex-col gap-2 border-t pt-3.5">
                  <div className="h-9 w-full animate-pulse rounded-[12px] bg-[var(--rule)]/55 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
                  <div className="h-9 w-full animate-pulse rounded-[12px] bg-[var(--rule)]/40 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
                  <div className="h-9 w-full animate-pulse rounded-[12px] bg-[var(--rule)]/35 dark:bg-[var(--dim)]/55 motion-reduce:animate-none" />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
