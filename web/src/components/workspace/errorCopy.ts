import type { ErrorEvent } from "@/lib/a2ui/schemas";

export type ErrorCopy = {
  title: string;
  body: string;
  /** True when the banner offers a Retry button. */
  showRetry: boolean;
};

/**
 * Maps backend/network error events to warm plain-English learner guidance.
 * Never surfaces CLI commands, environment variable names, database paths, or ML internals.
 */
export function errorCopy(error: ErrorEvent): ErrorCopy {
  switch (error.kind) {
    case "index_not_ready":
      return {
        title: "Course notes are temporarily unavailable",
        body: "We're having trouble loading the course material right now. Please try again in a moment.",
        showRetry: true,
      };
    case "provider_unavailable":
      return {
        title: "The tutor didn't respond in time",
        body: "We couldn't reach the tutor right now. Please try again in a moment.",
        showRetry: true,
      };
    case "missing_key":
      return {
        title: "The tutor is temporarily unavailable",
        body: "We're having trouble connecting right now. Please try again in a little while.",
        showRetry: false,
      };
    case "rerank_failed":
      return {
        title: "Couldn't prepare that reply",
        body: "We ran into a brief hiccup looking up the lesson notes. Please try again.",
        showRetry: true,
      };
    case "ask_error":
      return {
        title: "Couldn't answer that question",
        body: "Please try asking again or rephrasing your question.",
        showRetry: true,
      };
    case "internal":
      return {
        title: "Something went wrong",
        body: "We ran into an unexpected hiccup. Please try again in a moment.",
        showRetry: true,
      };
  }
}
