/** Deterministic loading shell mirroring the single-row 52px Liquid Glass Lesson Studio + mobile bottom dock. */
export function StudioLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading lesson"
      className="flex h-[var(--vvh,100dvh)] flex-col bg-[var(--paper)]"
    >
      <span className="sr-only">Loading lesson</span>

      {/* Single 52px Liquid Glass top bar skeleton (with safe-area inset + compact step-progress pill placeholder) */}
      <div
        aria-hidden="true"
        className="lg-glass-bar shrink-0 pt-[var(--safe-top)] pl-[max(12px,var(--safe-left))] pr-[max(12px,var(--safe-right))] lg:pl-[max(16px,var(--safe-left))] lg:pr-[max(16px,var(--safe-right))]"
      >
        <div className="flex h-[52px] items-center justify-between gap-3 [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:h-[40px]">
          <div className="flex min-w-0 items-center gap-2">
            <div className="h-7 w-10 shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none sm:w-20" />
            <div className="h-8 w-44 shrink animate-pulse rounded-full bg-[var(--rule)]/80 motion-reduce:animate-none sm:w-64" />
            <div className="h-8 w-16 shrink-0 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none" />
          </div>
          <div className="h-[30px] w-[30px] shrink-0 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
        </div>
      </div>

      {/* Two headerless solid canvas panes starting immediately below the 52px header */}
      <div
        aria-hidden="true"
        className="flex min-h-0 flex-1 gap-2.5 bg-[var(--paper)] px-2 pt-1.5 pb-[calc(66px+var(--safe-bottom))] [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:pb-[max(6px,var(--safe-bottom))] lg:pb-2"
      >
        {/* Left pane: calm tutor conversation + flex-bottom composer capsule */}
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[var(--ios-pane-radius-mobile,20px)] border border-[var(--rule)] bg-[var(--pane)] lg:rounded-[16px]">
          <div className="flex flex-1 flex-col gap-6 overflow-hidden px-5 pb-4 pt-6">
            <div className="flex flex-col gap-2.5">
              <div className="h-3 w-24 animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
              <div className="h-5 w-3/4 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
              <div className="mt-1 h-3.5 w-full animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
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
            <div className="lg-glass flex items-center justify-between rounded-[24px] py-2 pl-4 pr-2">
              <div className="h-4 w-44 animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none" />
              <div className="h-11 w-11 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none md:h-9 md:w-9" />
            </div>
          </div>
        </div>

        {/* Right pane: headerless visual stage skeleton with elevated inner card */}
        <div className="hidden min-h-0 flex-1 flex-col overflow-hidden rounded-[16px] border border-[var(--rule)] bg-[var(--pane)] [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:flex lg:flex">
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden p-5">
            <div className="flex min-h-0 flex-1 flex-col gap-4 rounded-[16px] border border-[var(--rule)] bg-[var(--raised)] p-5">
              <div className="flex flex-col gap-2">
                <div className="h-5 w-56 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
                <div className="h-3.5 w-3/4 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
              </div>

              <div className="grid grid-cols-3 gap-3">
                {[0, 1, 2].map((idx) => (
                  <div
                    key={idx}
                    className="flex flex-col gap-2 rounded-[12px] bg-[var(--pane)] p-3"
                  >
                    <div className="h-2.5 w-14 animate-pulse rounded-full bg-[var(--rule)]/60 motion-reduce:animate-none" />
                    <div className="h-5 w-20 animate-pulse rounded-full bg-[var(--rule)] motion-reduce:animate-none" />
                  </div>
                ))}
              </div>

              <div className="flex flex-1 flex-col justify-end gap-2.5 rounded-[12px] bg-[var(--pane)] p-4">
                <div className="h-3 w-2/5 animate-pulse rounded-full bg-[var(--rule)]/65 motion-reduce:animate-none" />
                <div className="h-3 w-3/4 animate-pulse rounded-full bg-[var(--rule)]/55 motion-reduce:animate-none" />
                <div className="h-3 w-3/5 animate-pulse rounded-full bg-[var(--rule)]/50 motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Portrait mobile (< lg) bottom floating glass dock placeholder (eliminates hydration CLS) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(8px+var(--safe-bottom))] z-30 flex items-center justify-center gap-2.5 px-3 [@media(orientation:landscape)_and_(min-width:812px)_and_(max-height:440px)]:hidden lg:hidden"
      >
        <div className="ios-glass-dock !bottom-0 grid w-full max-w-[268px] grid-cols-2 gap-1">
          <div className="h-[46px] animate-pulse rounded-full bg-[var(--rule)]/70 motion-reduce:animate-none" />
          <div className="h-[46px] animate-pulse rounded-full bg-[var(--rule)]/35 motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}
