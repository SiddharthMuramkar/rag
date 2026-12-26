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

      {/* Docked 50px Liquid Glass bar skeleton (same 1240px inner width as the real header) */}
      <div aria-hidden="true" className="lg-glass-bar sticky top-0 z-30">
        <div className="mx-auto flex h-[50px] w-full max-w-[1240px] items-center justify-between gap-3 px-4 sm:px-6">
          <div className="h-6 w-28 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
          <div className="flex items-center gap-2">
            <div className="hidden h-8 w-24 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none sm:block" />
            <div className="h-8 w-24 animate-pulse rounded-full bg-[var(--rule)]/80 motion-reduce:animate-none" />
            <div className="h-8 w-8 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
          </div>
        </div>
      </div>

      {/* Single-column 960px Journey shell */}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-[960px] flex-1 px-4 pb-16 pt-5 outline-none sm:px-6 sm:pt-7"
      >
        <div aria-hidden="true">
          {/* Hero Liquid Glass Card skeleton: title, one progress line, one action */}
          <div className="lg-glass-card rounded-[18px] px-5 py-5 sm:px-6">
            <div className="flex items-baseline justify-between gap-4">
              <div className="h-7 w-60 max-w-full animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
              <div className="hidden h-3 w-44 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none sm:block" />
            </div>
            <div className="mt-3.5 h-3 w-60 max-w-full animate-pulse rounded-full bg-[var(--rule)]/75 motion-reduce:animate-none" />
            <div className="lg-glass-progress-track mt-2 h-1.5 w-full">
              <div className="h-full w-1/4 animate-pulse rounded-full bg-[var(--dim)] motion-reduce:animate-none" />
            </div>
            <div className="mt-4 flex items-center justify-between gap-4">
              <div className="h-3 w-64 max-w-[55%] animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
              <div className="h-11 w-36 shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
            </div>
          </div>

          {/* Segmented filter skeleton */}
          <div className="mt-5">
            <div className="lg-glass-segment inline-flex items-center gap-1 rounded-full p-1">
              <div className="h-9 w-16 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
              <div className="h-9 w-24 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
              <div className="h-9 w-24 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
            </div>
          </div>

          {/* 7 translucent course card skeletons */}
          <div className="mt-4 flex flex-col gap-3.5">
            <div className="flex items-center gap-3 px-1">
              <div className="h-3 w-20 animate-pulse rounded-full bg-[var(--rule)]/75 motion-reduce:animate-none" />
              <div className="lg-glass-divider h-px flex-1 border-t" />
            </div>

            {[0, 1, 2, 3, 4, 5, 6].map((idx) => (
              <div key={idx} className="lg-glass-card rounded-[16px] px-4 py-3.5 sm:px-5">
                <div className="flex items-start gap-3">
                  <div className="h-4 w-6 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/80 motion-reduce:animate-none" />
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <div className="h-5 w-44 max-w-full animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
                    <div className="h-3.5 w-4/5 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
                    <div className="mt-1.5 flex items-center gap-3">
                      <div className="lg-glass-progress-track h-1.5 flex-1" />
                      <div className="h-3 w-16 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
                    </div>
                  </div>
                </div>

                {idx === 0 ? (
                  <div className="lg-glass-divider mt-3.5 flex flex-col gap-1 border-t pt-2.5">
                    <div className="h-11 w-full animate-pulse rounded-[10px] bg-[var(--rule)]/55 motion-reduce:animate-none" />
                    <div className="h-11 w-full animate-pulse rounded-[10px] bg-[var(--rule)]/40 motion-reduce:animate-none" />
                    <div className="h-11 w-full animate-pulse rounded-[10px] bg-[var(--rule)]/35 motion-reduce:animate-none" />
                  </div>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
