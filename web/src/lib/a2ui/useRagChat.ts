"use client";

// Chat state for the RAG studio: turns, SSE streaming, session filters,
// corpus facets and the widget action bridge. Nothing is persisted in the browser.

import { useCallback, useEffect, useRef, useState } from "react";
import type { ProcessableMessagePayload } from "@a2ui/web_core";
import { createRagProcessor, type RagProcessor } from "@/lib/a2ui/catalog";
import {
  postActionEnvelope,
  RAG_API_BASE,
} from "@/lib/a2ui/actions";
import { parseSse, SseTimeoutError } from "@/lib/a2ui/sse";
import { iosBridge, isNativeBridgeHost, onNativeEvent } from "@/lib/ios/bridge";
import {
  A2uiEventSchema,
  AnswerEventSchema,
  ErrorEventSchema,
  FacetsResponseSchema,
  PhaseEventSchema,
  SourcesEventSchema,
  type ActionEnvelope,
  type ActionResponse,
  type AnswerEvent,
  type ErrorEvent,
  type FacetsResponse,
  type Phase,
  type SourceKind,
  type SourcesEvent,
} from "@/lib/a2ui/schemas";

const HISTORY_LIMIT = 6;

export type Turn = {
  id: string;
  question: string;
  status: "streaming" | "resuming" | "done" | "error";
  phase: Phase | null;
  answer: AnswerEvent | null;
  sources: SourcesEvent | null;
  error: ErrorEvent | null;
  processor: RagProcessor;
  surfaceIds: string[];
};

type Filters = { module: string | null; sourceKind: SourceKind | null };

export type RagChat = {
  turns: Turn[];
  busy: boolean;
  facets: FacetsResponse | null;
  facetsError: string | null;
  filters: Filters;
  setFilters(f: Partial<RagChat["filters"]>): void;
  send(question: string): void;
  retry(turnId: string): void;
  stop?: () => void;
  reset(): void;
  inspect: { chunkId: string; nonce: number } | null;
  actionError?: ErrorEvent | null;
};

type ChatRequestBody = {
  question: string;
  session_filters?: { module?: string; source_kind?: SourceKind };
  history: { question: string; answer: string }[];
};

function newId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `turn-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Unexpected error.";
}

function invalidEvent(eventName: string): ErrorEvent {
  return {
    kind: "internal",
    message: `The server sent an unexpected "${eventName}" event.`,
    retryable: true,
  };
}

function networkError(): ErrorEvent {
  return {
    kind: "provider_unavailable",
    message:
      process.env.NODE_ENV === "development"
        ? "The RAG backend could not be reached. Check that `uv run ragbot serve` is running."
        : "Connection interrupted. Reconnecting…",
    retryable: true,
  };
}

function isDocumentHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState !== "visible";
}

async function httpError(response: Response): Promise<ErrorEvent> {
  let message = `The request failed (${response.status}).`;
  try {
    const body: unknown = await response.json();
    if (
      body !== null &&
      typeof body === "object" &&
      "message" in body &&
      typeof body.message === "string"
    ) {
      message = body.message;
    }
  } catch {
    // Keep the generic message when the body is not JSON.
  }
  if (response.status === 422) {
    return { kind: "ask_error", message, retryable: false };
  }
  if (response.status === 502 || response.status === 503 || response.status === 504) {
    return { kind: "provider_unavailable", message, retryable: true };
  }
  return { kind: "internal", message, retryable: true };
}

/** Session filters for the request body. Keys that are not set are left out. */
function sessionFiltersOf(
  filters: Filters,
): ChatRequestBody["session_filters"] | undefined {
  const out: NonNullable<ChatRequestBody["session_filters"]> = {};
  if (filters.module) out.module = filters.module;
  if (filters.sourceKind) out.source_kind = filters.sourceKind;
  return Object.keys(out).length > 0 ? out : undefined;
}

function completedHistory(turns: Turn[]): ChatRequestBody["history"] {
  return turns.flatMap((turn) =>
    turn.status === "done" && turn.answer
      ? [{ question: turn.question, answer: turn.answer.text }]
      : [],
  ).slice(-HISTORY_LIMIT);
}

/** Filter keys present in an action response, in the hook's camelCase shape. */
function filterPatchOf(
  filter: NonNullable<ActionResponse["filter"]>,
): Partial<Filters> {
  const patch: Partial<Filters> = {};
  if (filter.module !== undefined) patch.module = filter.module;
  if (filter.source_kind !== undefined) patch.sourceKind = filter.source_kind;
  return patch;
}

function surfaceIdsOf(processor: RagProcessor): string[] {
  return Array.from(processor.getSurfaces().keys());
}

export type UseRagChatOptions = {
  initialModule?: string | null;
};

export function useRagChat(options?: UseRagChatOptions): RagChat {
  const initialModule = options?.initialModule ?? null;
  const [turns, setTurns] = useState<Turn[]>([]);
  const turnsRef = useRef<Turn[]>([]);
  const [filters, setFiltersState] = useState<Filters>(() => ({
    module: initialModule,
    sourceKind: null,
  }));
  const filtersRef = useRef<Filters>({
    module: initialModule,
    sourceKind: null,
  });
  const prevInitialModuleRef = useRef<string | null>(initialModule);
  const [facets, setFacets] = useState<FacetsResponse | null>(null);
  const [facetsError, setFacetsError] = useState<string | null>(null);
  const [inspect, setInspect] = useState<RagChat["inspect"]>(null);
  const [actionError, setActionError] = useState<ErrorEvent | null>(null);
  const controllersRef = useRef(new Map<string, AbortController>());
  const sendRef = useRef<(question: string) => void>(() => undefined);
  const retryRef = useRef<(turnId: string) => void>(() => undefined);

  // Sync module filter when navigating between /learn/[moduleA] and /learn/[moduleB].
  useEffect(() => {
    if (prevInitialModuleRef.current !== initialModule) {
      prevInitialModuleRef.current = initialModule;
      const nextFilters: Filters = { ...filtersRef.current, module: initialModule };
      filtersRef.current = nextFilters;
      setFiltersState(nextFilters);
    }
  }, [initialModule]);

  // Writes go through commit so turnsRef is always the latest state. Async
  // stream callbacks read it, so they never see a stale list.
  const commit = useCallback((next: Turn[]) => {
    turnsRef.current = next;
    setTurns(next);
  }, []);

  const patchTurn = useCallback(
    (turnId: string, changes: Partial<Turn>) => {
      const current = turnsRef.current;
      if (!current.some((turn) => turn.id === turnId)) return;
      commit(
        current.map((turn) =>
          turn.id === turnId ? { ...turn, ...changes } : turn,
        ),
      );
    },
    [commit],
  );

  const setFilters = useCallback((next: Partial<RagChat["filters"]>) => {
    const merged: Filters = { ...filtersRef.current };
    if (next.module !== undefined) merged.module = next.module;
    if (next.sourceKind !== undefined) merged.sourceKind = next.sourceKind;
    filtersRef.current = merged;
    setFiltersState(merged);
  }, []);

  /** Applies a2ui messages to the processor of the turn that owns the surface. */
  const applyMessages = useCallback(
    (surfaceId: string, messages: unknown[]) => {
      const owner = turnsRef.current.find((turn) =>
        turn.processor.getSurfaces().has(surfaceId),
      );
      if (!owner) return;
      try {
        owner.processor.processMessages(
          messages as ProcessableMessagePayload,
        );
      } catch {
        patchTurn(owner.id, {
          status: "error",
          error: {
            kind: "internal",
            message: "A widget update could not be applied.",
            retryable: false,
          },
        });
        return;
      }
      patchTurn(owner.id, { surfaceIds: surfaceIdsOf(owner.processor) });
    },
    [patchTurn],
  );

  const handleAction = useCallback(
    (envelope: ActionEnvelope) => {
      const { name, context, surfaceId } = envelope.action;

      if (name === "inspect_chunk") {
        const chunkId = context.chunkId;
        if (typeof chunkId === "string") {
          setInspect((previous) => ({
            chunkId,
            nonce: (previous?.nonce ?? 0) + 1,
          }));
        }
        return;
      }

      const key = newId();
      const controller = new AbortController();
      const controllers = controllersRef.current;
      controllers.set(key, controller);
      postActionEnvelope(envelope, controller.signal)
        .then((response) => {
          if (controller.signal.aborted) return;
          setActionError(null);
          if (response.filter) {
            setFilters(filterPatchOf(response.filter));
          }
          if (response.messages.length > 0) {
            applyMessages(surfaceId, response.messages);
          }
          if (response.follow_up_question) {
            sendRef.current(response.follow_up_question);
          }
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setActionError(
            error instanceof TypeError
              ? networkError()
              : {
                  kind: "internal",
                  message: messageOf(error),
                  retryable: true,
                },
          );
        })
        .finally(() => {
          controllers.delete(key);
        });
    },
    [applyMessages, setFilters],
  );

  const runTurn = useCallback(
    async (
      turnId: string,
      processor: RagProcessor,
      body: ChatRequestBody,
      signal: AbortSignal,
    ) => {
      const patch = (changes: Partial<Turn>) => {
        if (!signal.aborted) patchTurn(turnId, changes);
      };
      const statusOf = () =>
        turnsRef.current.find((turn) => turn.id === turnId)?.status;

      try {
        const response = await fetch(`${RAG_API_BASE}/chat/stream`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "text/event-stream",
          },
          body: JSON.stringify(body),
          signal,
        });
        if (!response.ok || !response.body) {
          patch({ status: "error", error: await httpError(response) });
          return;
        }

        for await (const event of parseSse(response.body)) {
          if (signal.aborted) return;
          switch (event.event) {
            case "phase": {
              const parsed = PhaseEventSchema.safeParse(event.data);
              if (!parsed.success) {
                patch({ status: "error", error: invalidEvent(event.event) });
                break;
              }
              patch({ phase: parsed.data.phase });
              break;
            }
            case "answer": {
              const parsed = AnswerEventSchema.safeParse(event.data);
              if (!parsed.success) {
                patch({ status: "error", error: invalidEvent(event.event) });
                break;
              }
              patch({ answer: parsed.data });
              break;
            }
            case "sources": {
              const parsed = SourcesEventSchema.safeParse(event.data);
              if (!parsed.success) {
                patch({ status: "error", error: invalidEvent(event.event) });
                break;
              }
              patch({ sources: parsed.data });
              break;
            }
            case "a2ui": {
              const parsed = A2uiEventSchema.safeParse(event.data);
              if (!parsed.success) {
                patch({ status: "error", error: invalidEvent(event.event) });
                break;
              }
              try {
                processor.processMessages(
                  parsed.data.messages as ProcessableMessagePayload,
                );
              } catch {
                patch({
                  status: "error",
                  error: {
                    kind: "internal",
                    message: "A widget update could not be applied.",
                    retryable: false,
                  },
                });
                break;
              }
              patch({ surfaceIds: surfaceIdsOf(processor) });
              break;
            }
            case "error": {
              const parsed = ErrorEventSchema.safeParse(event.data);
              if (!parsed.success) {
                patch({ status: "error", error: invalidEvent(event.event) });
                break;
              }
              patch({ status: "error", error: parsed.data });
              break;
            }
            case "done": {
              if (statusOf() !== "error") patch({ status: "done" });
              break;
            }
            case "parse_error": {
              patch({ status: "error", error: invalidEvent(event.event) });
              break;
            }
            default:
              break;
          }
        }

        if (!signal.aborted && statusOf() === "streaming") {
          if (isDocumentHidden()) {
            patch({ status: "resuming", error: null });
          } else {
            patch({
              status: "error",
              error: {
                kind: "internal",
                message: "The answer stream ended before it finished.",
                retryable: true,
              },
            });
          }
        }
      } catch (error) {
        if (signal.aborted) return;
        if (isDocumentHidden()) {
          patch({ status: "resuming", error: null });
          return;
        }
        patch({
          status: "error",
          error:
            error instanceof TypeError || error instanceof SseTimeoutError
              ? networkError()
              : {
                  kind: "internal",
                  message: messageOf(error),
                  retryable: true,
                },
        });
      }
    },
    [patchTurn],
  );

  const startTurn = useCallback(
    (question: string, replaceTurnId?: string) => {
      const text = question.trim();
      if (!text) return;

      const current = turnsRef.current;
      const replaceIndex = replaceTurnId
        ? current.findIndex((candidate) => candidate.id === replaceTurnId)
        : -1;
      if (replaceTurnId && replaceIndex !== -1) {
        const existingController = controllersRef.current.get(replaceTurnId);
        if (existingController) {
          existingController.abort();
          controllersRef.current.delete(replaceTurnId);
        }
      }

      const id = newId();
      const processor = createRagProcessor(handleAction);
      const sessionFilters = sessionFiltersOf(filtersRef.current);
      const historySource = replaceIndex === -1 ? current : current.slice(0, replaceIndex);
      const body: ChatRequestBody = {
        question: text,
        ...(sessionFilters ? { session_filters: sessionFilters } : {}),
        history: completedHistory(historySource),
      };
      const turn: Turn = {
        id,
        question: text,
        status: "streaming",
        phase: null,
        answer: null,
        sources: null,
        error: null,
        processor,
        surfaceIds: [],
      };
      if (replaceIndex === -1) {
        commit([...current, turn]);
      } else {
        const nextTurns = [...current];
        nextTurns[replaceIndex] = turn;
        commit(nextTurns);
      }

      const controller = new AbortController();
      const controllers = controllersRef.current;
      controllers.set(id, controller);
      void runTurn(id, processor, body, controller.signal).finally(() => {
        controllers.delete(id);
      });
    },
    [commit, handleAction, runTurn],
  );

  const send = useCallback(
    (question: string) => {
      startTurn(question);
    },
    [startTurn],
  );

  const retry = useCallback(
    (turnId: string) => {
      const turn = turnsRef.current.find((candidate) => candidate.id === turnId);
      if (turn) startTurn(turn.question, turn.id);
    },
    [startTurn],
  );

  const stop = useCallback(() => {
    const activeIds = new Set(
      turnsRef.current
        .filter((turn) => turn.status === "streaming" || turn.status === "resuming")
        .map((turn) => turn.id),
    );
    if (activeIds.size === 0) return;
    for (const id of activeIds) {
      controllersRef.current.get(id)?.abort();
      controllersRef.current.delete(id);
    }
    commit(
      turnsRef.current.flatMap((turn) => {
        if (!activeIds.has(turn.id)) return [turn];
        return turn.answer ? [{ ...turn, status: "done" as const }] : [];
      }),
    );
  }, [commit]);

  useEffect(() => {
    sendRef.current = send;
    retryRef.current = retry;
  }, [retry, send]);

  const reset = useCallback(() => {
    const controllers = controllersRef.current;
    for (const controller of controllers.values()) controller.abort();
    controllers.clear();
    setActionError(null);
    commit([]);
  }, [commit]);

  // Recover background-interrupted Q&A turns on foreground, online, or native lifecycle active.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const recover = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      const pending = turnsRef.current.find((turn) => turn.status === "resuming");
      if (pending) retryRef.current(pending.id);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") recover();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", recover);
    const offNative = onNativeEvent("native:lifecycleChanged", (detail) => {
      if (detail.state === "active") recover();
    });
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", recover);
      offNative();
    };
  }, []);

  const busy = turns.some((turn) => turn.status === "streaming" || turn.status === "resuming");

  // Inform native WKWebView host when an active stream is running.
  useEffect(() => {
    if (!isNativeBridgeHost()) return;
    const activeTurn = turns.find((turn) => turn.status === "streaming" || turn.status === "resuming");
    void iosBridge.viewport.setTurnActive({
      active: busy,
      ...(activeTurn ? { turnId: activeTurn.id } : {}),
    });
  }, [busy, turns]);

  // Corpus facets, loaded once on mount.
  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const response = await fetch(`${RAG_API_BASE}/corpus/facets`, {
          headers: { accept: "application/json" },
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`Facets request failed (${response.status}).`);
        }
        const parsed = FacetsResponseSchema.safeParse(await response.json());
        if (!parsed.success) {
          throw new Error("Facets response was malformed.");
        }
        setFacets(parsed.data);
        setFacetsError(null);
      } catch (error) {
        if (controller.signal.aborted) return;
        setFacetsError(messageOf(error));
      }
    })();
    return () => controller.abort();
  }, []);

  // Abort every in-flight stream and action when the hook unmounts.
  useEffect(() => {
    const controllers = controllersRef.current;
    return () => {
      for (const controller of controllers.values()) controller.abort();
      controllers.clear();
    };
  }, []);

  return {
    turns,
    busy,
    facets,
    facetsError,
    filters,
    setFilters,
    send,
    retry,
    stop,
    reset,
    inspect,
    actionError,
  };
}
