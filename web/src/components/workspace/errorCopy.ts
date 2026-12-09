import type { ErrorEvent } from "@/lib/a2ui/schemas";
import { INGEST_COMMAND } from "./config";

export type ErrorCopy = {
  title: string;
  body: string;
  /** True when the banner offers a Retry button. */
  showRetry: boolean;
};

const KEY_NAMES = ["PINECONE_API_KEY", "LITHOSAI_API_KEY"] as const;

/** Env var names that appear in a missing_key message. Only names are returned, never values. */
export function missingKeyNames(message: string): string[] {
  return KEY_NAMES.filter((name) => message.includes(name));
}

export function errorCopy(error: ErrorEvent): ErrorCopy {
  switch (error.kind) {
    case "index_not_ready":
      return {
        title: "The course index is not built yet",
        body: `Run the ingest step (${INGEST_COMMAND}) to index the course, then ask again.`,
        showRetry: false,
      };
    case "provider_unavailable":
      return {
        title: "A model provider did not respond",
        body: "Retrieval or answer generation is unavailable right now. A retry often works.",
        showRetry: true,
      };
    case "missing_key": {
      const names = missingKeyNames(error.message);
      const which = names.length > 0 ? names.join(" and ") : "the required API key";
      return {
        title: "An API key is missing on the server",
        body: `Set ${which} in the backend environment, then restart the server.`,
        showRetry: false,
      };
    }
    case "rerank_failed":
      return { title: "Reranking failed", body: error.message, showRetry: false };
    case "ask_error":
      return {
        title: "The question could not be answered",
        body: error.message,
        showRetry: false,
      };
    case "internal":
      return { title: "Something went wrong", body: error.message, showRetry: false };
  }
}
