/** Deterministic loading shell for Suspense around search-param studio routes. */
export function StudioLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading lesson studio"
      className="flex h-dvh flex-col bg-[var(--paper)]"
    >
      <span className="sr-only">Loading lesson studio</span>

      {/* Top 54px frosted-style header skeleton bar */}
      <div
        aria-hidden="true"
        className="flex h-[54px] shrink-0 items-center justify-between gap-3 overflow-hidden border-b border-[var(--rule)] bg-[var(--paper)] px-3 backdrop-blur-md lg:px-4"
      >
        <div className="flex min-w-0 items-center gap-2">
          {/* Brand mark pill */}
          <div className="h-7 w-28 shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
          <span className="hidden h-4 w-px bg-[var(--rule)] sm:inline-block" />
          {/* Syllabus pill */}
          <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none sm:w-20" />
          {/* Course select pill */}
          <div className="h-8 w-28 shrink animate-pulse rounded-full bg-[var(--rule)]/80 motion-reduce:animate-none min-[400px]:w-36 sm:w-52" />
        </div>

        <div className="ml-auto flex items-center gap-2">
          {/* Split preset pills */}
          <div className="hidden items-center gap-1 rounded-full bg-[var(--pane,var(--wash))] p-1 lg:flex">
            <div className="h-6 w-11 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
            <div className="h-6 w-11 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
            <div className="h-6 w-11 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
          </div>
          {/* Secondary utility pill */}
          <div className="hidden h-8 w-20 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none sm:block" />
          {/* Theme toggle circle */}
          <div className="h-8 w-8 shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
        </div>
      </div>

      {/* Two-pane Studio 2.0 shell */}
      <div
        aria-hidden="true"
        className="flex min-h-0 flex-1 gap-[6px] bg-[var(--paper)] p-[6px]"
      >
        {/* Left pane: tutor thread lines + bottom prompt dock placeholder */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] bg-[var(--pane,var(--wash))]">
          <div className="flex h-[42px] shrink-0 items-center justify-between border-b border-[var(--rule)] px-4">
            <div className="h-3.5 w-24 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
            <div className="h-6 w-6 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none" />
          </div>

          <div className="flex flex-1 flex-col gap-6 overflow-hidden px-5 py-6">
            {/* User prompt bubble placeholder */}
            <div className="ml-auto h-9 w-2/3 max-w-[260px] animate-pulse rounded-2xl bg-[var(--rule)]/75 motion-reduce:animate-none" />

            {/* Tutor response lines */}
            <div className="flex flex-col gap-2.5">
              <div className="h-3 w-20 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
              <div className="h-4 w-3/4 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
              <div className="h-3.5 w-full animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
              <div className="h-3.5 w-11/12 animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
              <div className="h-3.5 w-4/5 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
              <div className="flex items-center gap-2 pt-1">
                <div className="h-6 w-24 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
                <div className="h-6 w-28 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
              </div>
            </div>

            {/* Secondary thread lines */}
            <div className="hidden flex-col gap-2.5 pt-2 sm:flex">
              <div className="h-3.5 w-5/6 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
              <div className="h-3.5 w-2/3 animate-pulse rounded-full bg-[var(--rule)]/45 motion-reduce:animate-none" />
            </div>
          </div>

          {/* Bottom prompt dock placeholder */}
          <div className="shrink-0 p-3 pt-2">
            <div className="rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-3">
              <div className="h-4 w-48 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none" />
              <div className="mt-3 flex items-center justify-between">
                <div className="h-6 w-28 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
                <div className="h-7 w-7 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        </div>

        {/* Right pane: desktop widget stage card placeholder */}
        <div className="hidden min-h-0 flex-1 flex-col overflow-hidden rounded-[14px] bg-[var(--pane,var(--wash))] lg:flex">
          <div className="flex h-[42px] shrink-0 items-center justify-between border-b border-[var(--rule)] px-4">
            <div className="flex items-center gap-2">
              <div className="h-3.5 w-28 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
              <div className="h-5 w-14 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
            </div>
            <div className="h-6 w-6 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none" />
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-5">
            <div className="flex flex-col gap-2">
              <div className="h-3 w-24 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
              <div className="h-6 w-64 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
              <div className="h-3.5 w-4/5 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-4 rounded-[12px] border border-[var(--rule)] bg-[var(--paper)] p-5">
              <div className="grid grid-cols-3 gap-3">
                <div className="flex flex-col gap-2 rounded-[10px] bg-[var(--pane,var(--wash))] p-3">
                  <div className="h-2.5 w-14 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
                  <div className="h-5 w-20 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
                </div>
                <div className="flex flex-col gap-2 rounded-[10px] bg-[var(--pane,var(--wash))] p-3">
                  <div className="h-2.5 w-16 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
                  <div className="h-5 w-24 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
                </div>
                <div className="flex flex-col gap-2 rounded-[10px] bg-[var(--pane,var(--wash))] p-3">
                  <div className="h-2.5 w-12 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
                  <div className="h-5 w-16 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-end gap-2.5 rounded-[10px] bg-[var(--pane,var(--wash))] p-4">
                <div className="h-3 w-2/5 animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
                <div className="h-3 w-3/4 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
                <div className="h-3 w-3/5 animate-pulse rounded-full bg-[var(--rule)]/50 motion-reduce:animate-none" />
              </div>

              <div className="flex items-center justify-between pt-1">
                <div className="h-3 w-36 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
                <div className="h-6 w-20 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
