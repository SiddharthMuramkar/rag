// How long somebody waits for the backend. A phone that changes networks can leave a request hanging for minutes without
// an error, so whoever waits has to decide when it counts as lost.

export interface Patience {
  /** For the request. It ends when the page lets go, or when the wait is over. */
  signal: AbortSignal;
  /** The wait is over, and it wasn't the page that let go. */
  isOver: () => boolean;
  /** Something arrived. Wait this long for what comes next. */
  extend: (ms: number) => void;
  /** Nothing to wait for any more. */
  stop: () => void;
}

export function patience(ms: number, page?: AbortSignal | null): Patience {
  const control = new AbortController();
  let over = false;
  const letGo = () => control.abort();
  const giveUp = () => {
    over = true;
    letGo();
  };
  let timer = setTimeout(giveUp, ms);
  if (page?.aborted) letGo();
  page?.addEventListener("abort", letGo);
  return {
    signal: control.signal,
    isOver: () => over,
    extend: (next) => {
      clearTimeout(timer);
      timer = setTimeout(giveUp, next);
    },
    stop: () => {
      clearTimeout(timer);
      page?.removeEventListener("abort", letGo);
    },
  };
}
