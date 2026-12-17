// Action helpers shared by the widget bridge (catalog.tsx) and the chat hook.
// The browser reaches the backend only through the BFF, so every call uses RAG_API_BASE.

import {
  ActionResponseSchema,
  PROTOCOL_VERSION,
  type ActionEnvelope,
  type ActionName,
  type ActionResponse,
} from "@/lib/a2ui/schemas";

/** Base path of the backend API as the browser sees it (through the BFF route). */
export const RAG_API_BASE = "/api/rag/api" as const;

export const ACTION_ENDPOINT = `${RAG_API_BASE}/a2ui/action` as const;

export type BuildActionInput = {
  name: ActionName;
  surfaceId: string;
  sourceComponentId: string;
  context: Record<string, unknown>;
};

/** Builds the v1.0 action envelope that the backend's `/api/a2ui/action` accepts. */
export function buildActionEnvelope(input: BuildActionInput): ActionEnvelope {
  return {
    version: PROTOCOL_VERSION,
    action: {
      name: input.name,
      surfaceId: input.surfaceId,
      sourceComponentId: input.sourceComponentId,
      timestamp: new Date().toISOString(),
      context: input.context,
    },
  };
}

/**
 * POSTs an action envelope and parses the ActionResponse.
 * Throws on a non-2xx status, a network failure or a malformed body.
 */
export async function postActionEnvelope(
  envelope: ActionEnvelope,
  signal?: AbortSignal,
): Promise<ActionResponse> {
  const response = await fetch(ACTION_ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(envelope),
    signal,
  });
  if (!response.ok) {
    throw new Error(`Action request failed (${response.status}).`);
  }
  const parsed = ActionResponseSchema.safeParse(await response.json());
  if (!parsed.success) {
    throw new Error("Action response was malformed.");
  }
  return parsed.data;
}
