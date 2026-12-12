import { z } from "zod";
import { triggerHaptic, type HapticOptions, type HapticPattern } from "./haptics";

export const BRIDGE_PROTOCOL_VERSION = 1 as const;
export const BRIDGE_HANDLER_NAME = "diversifiedBridge" as const;
export const LIVE_ACTIVITY_HARD_BYTE_LIMIT = 4096;

export const BRIDGE_ERROR_CODES = [
  "unsupported_version",
  "unknown_method",
  "invalid_payload",
  "unauthorized_origin",
  "capability_unavailable",
  "permission_denied",
  "user_cancelled",
  "auth_failed",
  "io_failed",
  "internal_error",
] as const;

export type BridgeErrorCode = (typeof BRIDGE_ERROR_CODES)[number];

const BridgeErrorCodeSchema = z.enum(BRIDGE_ERROR_CODES);

export const NativeSafeAreaInsetsSchema = z.object({
  top: z.number().finite(),
  bottom: z.number().finite(),
  left: z.number().finite(),
  right: z.number().finite(),
});

export type NativeSafeAreaInsets = z.infer<typeof NativeSafeAreaInsetsSchema>;

export const NativeCapabilitiesFeaturesSchema = z.object({
  liveActivities: z.boolean(),
  dynamicIsland: z.boolean(),
  widgets: z.boolean(),
  haptics: z.boolean(),
  coreHaptics: z.boolean(),
  appleSignIn: z.boolean(),
  webAuthSession: z.boolean(),
  nativeShare: z.boolean(),
  nativeFileImport: z.boolean(),
  pushNotifications: z.boolean(),
  spotlight: z.boolean(),
  appIntents: z.boolean(),
  liquidGlass: z.boolean(),
});

export type NativeCapabilitiesFeatures = z.infer<typeof NativeCapabilitiesFeaturesSchema>;

export const NotificationAuthorizationStateSchema = z.enum([
  "not_determined",
  "denied",
  "authorized",
  "provisional",
]);

export type NotificationAuthorizationState = z.infer<
  typeof NotificationAuthorizationStateSchema
>;

export const NativeEnvSnapshotSchema = z.object({
  protocolVersion: z.number().int().positive(),
  platform: z.literal("ios"),
  iosVersion: z.string(),
  appVersion: z.string(),
  buildNumber: z.string(),
  safeArea: NativeSafeAreaInsetsSchema.optional(),
  notificationStatus: NotificationAuthorizationStateSchema.optional(),
  features: NativeCapabilitiesFeaturesSchema,
});

export type NativeEnvSnapshot = z.infer<typeof NativeEnvSnapshotSchema>;

export type BridgeResult<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: { code: BridgeErrorCode; message: string } };

export interface NativeAuthUser {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
}

export type NativeEventMap = {
  "native:navigate": { path: string; source?: string };
  "native:lifecycleChanged": {
    state: "active" | "inactive" | "background";
    isOnline?: boolean;
  };
  "native:authChanged": {
    authenticated: boolean;
    userId?: string | null;
    user?: NativeAuthUser | null;
    reason?: string | null;
  };
  "native:safeAreaChanged": NativeSafeAreaInsets & {
    orientation?: "portrait" | "landscape_left" | "landscape_right" | null;
  };
  "native:appearanceChanged": {
    theme: "light" | "dark";
    systemTheme?: "light" | "dark";
    reducedMotion?: boolean;
    reducedTransparency?: boolean;
    highContrast?: boolean;
  };
  "native:viewportChanged": {
    width: number;
    height: number;
    safeArea?: NativeSafeAreaInsets;
    keyboard?: { visible: boolean; height: number; animationDurationMs: number };
    orientation?: "portrait" | "landscape_left" | "landscape_right";
  };
  "push:tokenUpdated": {
    kind: string;
    token: string;
    activityId?: string | null;
    bundleId?: string;
    environment?: "sandbox" | "production";
  };
  "liveActivity:stateChanged": {
    activityId: string;
    lessonId?: string;
    state: string;
  };
};

export type NativeEventName = keyof NativeEventMap;

const BridgeReplySchema = z.union([
  z.object({
    ok: z.literal(true),
    data: z.unknown(),
  }),
  z.object({
    ok: z.literal(false),
    error: z.object({
      code: z.string(),
      message: z.string(),
    }),
  }),
]);

const HapticImpactStyleSchema = z.enum(["light", "medium", "heavy", "soft", "rigid"]);
const HapticNotificationTypeSchema = z.enum(["success", "warning", "error"]);
const HapticPatternPresetSchema = z.enum([
  "baseline_snap",
  "credit_cliff",
  "optimal_star",
  "doubling_milestone",
  "mastery_celebration",
  "quiz_correct",
  "quiz_wrong",
]);

const ShareJsonExportSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  content: z.string(),
  title: z.string().max(120).optional(),
});

const ShareTextSchema = z.object({
  title: z.string().trim().min(1).max(200),
  text: z.string().min(1),
  url: z.string().url().optional(),
});

const ShareImportJsonSchema = z.object({
  maxBytes: z.number().int().positive().max(10_485_760).optional(),
});

const AuthSignInSchema = z.object({
  provider: z.enum(["apple", "google", "authkit"]),
  returnTo: z.string().optional(),
});

const AuthDeleteAccountSchema = z.object({
  confirm: z.string().optional(),
  appleAuthorizationCode: z.string().optional(),
});

const AuthUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
});

const AuthSyncSessionSchema = z.object({
  authenticated: z.boolean(),
  user: AuthUserSchema.nullable().optional(),
});

const NavigationOpenExternalSchema = z.object({
  url: z
    .string()
    .trim()
    .refine((value) => {
      try {
        const parsed = new URL(value);
        return parsed.protocol === "https:" || parsed.protocol === "http:";
      } catch {
        return false;
      }
    }, "URL must use http or https."),
  mode: z.enum(["safari_vc", "system_browser"]).optional(),
});

const NavigationSetRouteStateSchema = z.object({
  path: z.string().min(1),
  title: z.string(),
  courseSlug: z.string().optional(),
  lessonId: z.string().optional(),
  canGoBack: z.boolean().optional(),
});

const ThemeSyncSchema = z.object({
  theme: z.enum(["light", "dark"]),
  preference: z.enum(["system", "light", "dark"]).optional(),
  backgroundHex: z.string().optional(),
  statusBarStyle: z.enum(["lightContent", "darkContent"]).optional(),
});

const ViewportSetTurnActiveSchema = z.object({
  active: z.boolean(),
  turnId: z.string().optional(),
});

const PushRequestPermissionSchema = z.object({
  provisional: z.boolean().optional(),
});

const LiveActivityLessonStepSchema = z.enum(["welcome", "concept", "visual", "quiz", "mastery"]);
const LiveActivityTutorPhaseSchema = z.enum([
  "idle",
  "retrieving",
  "synthesizing",
  "streaming",
  "waiting_answer",
  "mastered",
]);

const LiveActivityStateSchema = z.object({
  courseTitle: z.string(),
  lessonTitle: z.string(),
  lessonStep: LiveActivityLessonStepSchema,
  tutorPhase: LiveActivityTutorPhaseSchema,
  progressPct: z.number().int().min(0).max(100),
  activeWidgetName: z.string().nullable().optional(),
  isConfusionMode: z.boolean(),
  stepIndex: z.number().int().min(1),
  activeStepId: z.string().nullable().optional(),
  quizAnswered: z.number().int().min(0).nullable().optional(),
  quizTotal: z.number().int().min(0).nullable().optional(),
  examScorePct: z.number().int().min(0).max(100).nullable().optional(),
  examUnlocked: z.boolean(),
  streakCount: z.number().int().min(0),
  sessionStartedAtEpoch: z.number().finite(),
});

const LiveActivityStartSchema = z.object({
  courseSlug: z.string().min(1),
  courseCode: z.string().min(1),
  lessonId: z.string().min(1),
  lessonTitle: z.string().min(1),
  totalSteps: z.number().int().min(1),
  relevanceScore: z.number().finite().optional(),
  state: LiveActivityStateSchema,
});

const LiveActivityUpdateSchema = z.object({
  lessonId: z.string().min(1),
  relevanceScore: z.number().finite().optional(),
  alertTitle: z.string().optional(),
  alertBody: z.string().optional(),
  state: LiveActivityStateSchema,
});

const LiveActivityEndSchema = z.object({
  lessonId: z.string().nullable().optional(),
  dismissalPolicy: z.enum(["immediate", "default", "after_seconds", "after_30m"]).optional(),
  afterSeconds: z.number().int().positive().optional(),
  finalState: LiveActivityStateSchema.nullable().optional(),
});

const WidgetSyncProgressSchema = z.object({
  masteredLessons: z.number().int().min(0),
  totalLessons: z.number().int().min(0),
  completedCourses: z.number().int().min(0),
  totalCourses: z.number().int().min(0),
  currentCourseSlug: z.string().nullable().optional(),
  currentCourseTitle: z.string().nullable().optional(),
  currentLessonId: z.string().nullable().optional(),
  currentLessonTitle: z.string().nullable().optional(),
  currentLessonPercent: z.number().int().min(0).max(100).nullable().optional(),
  streakCount: z.number().int().min(0).nullable().optional(),
  updatedAtEpochMs: z.number().finite(),
});

type WebKitBridgeHandler = {
  postMessage: (message: unknown) => Promise<unknown> | unknown;
};

type DiversifiedBridgeWindow = Window & {
  webkit?: {
    messageHandlers?: {
      diversifiedBridge?: WebKitBridgeHandler;
    };
  };
  __DIVERSIFIED_NATIVE_ENV__?: unknown;
  __diversifiedNativeEmit?: (envelope: unknown) => void;
};

type EventListenerSet = Set<(detail: unknown) => void>;

const eventListeners = new Map<NativeEventName, EventListenerSet>();
let requestSequence = 0;

function normalizeErrorCode(code: string): BridgeErrorCode {
  const parsed = BridgeErrorCodeSchema.safeParse(code);
  return parsed.success ? parsed.data : "internal_error";
}

function invalidPayloadResult<T>(message: string): BridgeResult<T> {
  return {
    ok: false,
    error: { code: "invalid_payload", message },
  };
}

function unavailableResult<T>(message = "Not running inside the native iOS host."): BridgeResult<T> {
  return {
    ok: false,
    error: { code: "capability_unavailable", message },
  };
}

function utf8ByteLength(value: unknown): number {
  const text = JSON.stringify(value);
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

/** Returns true when hosted inside Diversified's native iOS WKWebView bridge. */
export function isNativeBridgeHost(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as DiversifiedBridgeWindow;
  return typeof w.webkit?.messageHandlers?.diversifiedBridge?.postMessage === "function";
}

/** Reads and validates the `.atDocumentStart` frozen native environment snapshot. */
export function getNativeEnv(): NativeEnvSnapshot | null {
  if (typeof window === "undefined") return null;
  const raw = (window as DiversifiedBridgeWindow).__DIVERSIFIED_NATIVE_ENV__;
  if (!raw || typeof raw !== "object") return null;
  const parsed = NativeEnvSnapshotSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** Sends a versioned v1 RPC envelope over `window.webkit.messageHandlers.diversifiedBridge`. */
export async function callNativeBridge<T = unknown>(
  method: string,
  payload: Record<string, unknown> = {},
): Promise<BridgeResult<T>> {
  if (!isNativeBridgeHost()) {
    return unavailableResult<T>();
  }

  const handler = (window as DiversifiedBridgeWindow).webkit!.messageHandlers!.diversifiedBridge!;
  requestSequence += 1;
  const envelope = {
    v: BRIDGE_PROTOCOL_VERSION,
    id: `bridge-${requestSequence}`,
    method,
    payload,
  };

  try {
    const rawReply = await handler.postMessage(envelope);
    const parsed = BridgeReplySchema.safeParse(rawReply);
    if (!parsed.success) {
      return {
        ok: false,
        error: {
          code: "internal_error",
          message: `Malformed reply from native bridge for '${method}'.`,
        },
      };
    }
    if (!parsed.data.ok) {
      return {
        ok: false,
        error: {
          code: normalizeErrorCode(parsed.data.error.code),
          message: parsed.data.error.message,
        },
      };
    }
    return { ok: true, data: parsed.data.data as T };
  } catch (err) {
    return {
      ok: false,
      error: {
        code: "internal_error",
        message: err instanceof Error ? err.message : String(err),
      },
    };
  }
}

function normalizeNativeEventDetail(
  event: NativeEventName,
  rawDetail: unknown,
): NativeEventMap[NativeEventName] | null {
  if (!rawDetail || typeof rawDetail !== "object") return null;
  const detail = rawDetail as Record<string, unknown>;

  switch (event) {
    case "native:navigate": {
      if (typeof detail.path !== "string" || detail.path.length === 0) return null;
      return {
        path: detail.path,
        ...(typeof detail.source === "string" ? { source: detail.source } : {}),
      };
    }
    case "native:lifecycleChanged": {
      if (
        detail.state !== "active" &&
        detail.state !== "inactive" &&
        detail.state !== "background"
      ) {
        return null;
      }
      return {
        state: detail.state,
        ...(typeof detail.isOnline === "boolean" ? { isOnline: detail.isOnline } : {}),
      };
    }
    case "native:authChanged": {
      if (typeof detail.authenticated !== "boolean") return null;
      const userObj =
        detail.user && typeof detail.user === "object"
          ? AuthUserSchema.safeParse(detail.user)
          : null;
      const userId =
        typeof detail.userId === "string"
          ? detail.userId
          : userObj?.success
            ? userObj.data.id
            : null;
      return {
        authenticated: detail.authenticated,
        userId,
        user: userObj?.success ? userObj.data : null,
        reason: typeof detail.reason === "string" ? detail.reason : null,
      };
    }
    case "native:safeAreaChanged": {
      const candidate =
        detail.safeArea && typeof detail.safeArea === "object" ? detail.safeArea : detail;
      const parsed = NativeSafeAreaInsetsSchema.safeParse(candidate);
      if (!parsed.success) return null;
      const orientation =
        detail.orientation === "portrait" ||
        detail.orientation === "landscape_left" ||
        detail.orientation === "landscape_right"
          ? detail.orientation
          : null;
      return { ...parsed.data, ...(orientation ? { orientation } : {}) };
    }
    case "native:appearanceChanged": {
      const resolved =
        detail.theme === "light" || detail.theme === "dark"
          ? detail.theme
          : detail.systemTheme === "light" || detail.systemTheme === "dark"
            ? detail.systemTheme
            : null;
      if (!resolved) return null;
      return {
        theme: resolved,
        systemTheme: resolved,
        ...(typeof detail.reducedMotion === "boolean"
          ? { reducedMotion: detail.reducedMotion }
          : {}),
        ...(typeof detail.reducedTransparency === "boolean"
          ? { reducedTransparency: detail.reducedTransparency }
          : {}),
        ...(typeof detail.highContrast === "boolean"
          ? { highContrast: detail.highContrast }
          : {}),
      };
    }
    case "native:viewportChanged": {
      const windowSize =
        detail.windowSize && typeof detail.windowSize === "object"
          ? (detail.windowSize as Record<string, unknown>)
          : detail;
      const width = windowSize.width;
      const height = windowSize.height;
      if (typeof width !== "number" || typeof height !== "number") return null;
      const safeAreaParsed = detail.safeArea
        ? NativeSafeAreaInsetsSchema.safeParse(detail.safeArea)
        : null;
      const keyboard =
        detail.keyboard &&
        typeof detail.keyboard === "object" &&
        typeof (detail.keyboard as Record<string, unknown>).visible === "boolean" &&
        typeof (detail.keyboard as Record<string, unknown>).height === "number"
          ? {
              visible: (detail.keyboard as Record<string, unknown>).visible as boolean,
              height: (detail.keyboard as Record<string, unknown>).height as number,
              animationDurationMs:
                typeof (detail.keyboard as Record<string, unknown>).animationDurationMs === "number"
                  ? ((detail.keyboard as Record<string, unknown>).animationDurationMs as number)
                  : 0,
            }
          : undefined;
      const orientation =
        detail.orientation === "portrait" ||
        detail.orientation === "landscape_left" ||
        detail.orientation === "landscape_right"
          ? detail.orientation
          : undefined;
      return {
        width,
        height,
        ...(safeAreaParsed?.success ? { safeArea: safeAreaParsed.data } : {}),
        ...(keyboard ? { keyboard } : {}),
        ...(orientation ? { orientation } : {}),
      };
    }
    case "push:tokenUpdated": {
      if (typeof detail.kind !== "string" || typeof detail.token !== "string" || !detail.token) {
        return null;
      }
      return {
        kind: detail.kind,
        token: detail.token,
        activityId: typeof detail.activityId === "string" ? detail.activityId : null,
        ...(typeof detail.bundleId === "string" ? { bundleId: detail.bundleId } : {}),
        ...(detail.environment === "sandbox" || detail.environment === "production"
          ? { environment: detail.environment }
          : {}),
      };
    }
    case "liveActivity:stateChanged": {
      if (typeof detail.state !== "string") return null;
      const activityId =
        typeof detail.activityId === "string"
          ? detail.activityId
          : typeof detail.lessonId === "string"
            ? detail.lessonId
            : "";
      if (!activityId) return null;
      return {
        activityId,
        ...(typeof detail.lessonId === "string" ? { lessonId: detail.lessonId } : {}),
        state: detail.state,
      };
    }
  }
}

const KNOWN_EVENTS = new Set<NativeEventName>([
  "native:navigate",
  "native:lifecycleChanged",
  "native:authChanged",
  "native:safeAreaChanged",
  "native:appearanceChanged",
  "native:viewportChanged",
  "push:tokenUpdated",
  "liveActivity:stateChanged",
]);

function dispatchNativeEmit(rawEnvelope: unknown): void {
  let envelope: unknown = rawEnvelope;
  if (typeof rawEnvelope === "string") {
    try {
      envelope = JSON.parse(rawEnvelope);
    } catch {
      return;
    }
  }
  if (!envelope || typeof envelope !== "object") return;
  const candidate = envelope as { event?: unknown; detail?: unknown };
  if (typeof candidate.event !== "string" || !KNOWN_EVENTS.has(candidate.event as NativeEventName)) {
    return;
  }

  const eventName = candidate.event as NativeEventName;
  const normalized = normalizeNativeEventDetail(eventName, candidate.detail);
  if (!normalized) return;

  const listeners = eventListeners.get(eventName);
  if (!listeners || listeners.size === 0) return;

  for (const listener of Array.from(listeners)) {
    try {
      listener(normalized);
    } catch {
      // Isolate failing listener so sibling subscribers still receive native events.
    }
  }
}

function ensureNativeEmitterInstalled(): void {
  if (typeof window === "undefined") return;
  const w = window as DiversifiedBridgeWindow;
  if (w.__diversifiedNativeEmit !== dispatchNativeEmit) {
    w.__diversifiedNativeEmit = dispatchNativeEmit;
  }
}

/** Subscribes to Swift -> JS push events dispatched through `window.__diversifiedNativeEmit`. */
export function onNativeEvent<K extends NativeEventName>(
  event: K,
  handler: (detail: NativeEventMap[K]) => void,
): () => void {
  ensureNativeEmitterInstalled();

  let set = eventListeners.get(event);
  if (!set) {
    set = new Set();
    eventListeners.set(event, set);
  }
  const wrapped = handler as (detail: unknown) => void;
  set.add(wrapped);

  return () => {
    const current = eventListeners.get(event);
    if (!current) return;
    current.delete(wrapped);
    if (current.size === 0) {
      eventListeners.delete(event);
    }
  };
}

/** Resets internal bridge sequence & listeners between unit tests. */
export function _resetIosBridgeForTests(): void {
  requestSequence = 0;
  eventListeners.clear();
  if (typeof window !== "undefined") {
    Reflect.deleteProperty(window as unknown as Record<string, unknown>, "__diversifiedNativeEmit");
  }
}

export const iosBridge = {
  capabilities: {
    get: async (): Promise<BridgeResult<NativeEnvSnapshot>> => {
      const res = await callNativeBridge<unknown>("capabilities.get");
      if (!res.ok) return res;
      const parsed = NativeEnvSnapshotSchema.safeParse(res.data);
      if (!parsed.success) {
        return {
          ok: false,
          error: { code: "internal_error", message: "Invalid capabilities snapshot from native host." },
        };
      }
      return { ok: true, data: parsed.data };
    },
  },

  liveActivity: {
    start: async (payload: Record<string, unknown>): Promise<BridgeResult<Record<string, unknown>>> => {
      const parsed = LiveActivityStartSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid liveActivity.start payload.");
      }
      if (utf8ByteLength(parsed.data) >= LIVE_ACTIVITY_HARD_BYTE_LIMIT) {
        return invalidPayloadResult("liveActivity.start payload exceeds ActivityKit 4 KB limit.");
      }
      return callNativeBridge<Record<string, unknown>>("liveActivity.start", parsed.data);
    },
    update: async (payload: Record<string, unknown>): Promise<BridgeResult<Record<string, unknown>>> => {
      const parsed = LiveActivityUpdateSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid liveActivity.update payload.");
      }
      if (utf8ByteLength(parsed.data) >= LIVE_ACTIVITY_HARD_BYTE_LIMIT) {
        return invalidPayloadResult("liveActivity.update payload exceeds ActivityKit 4 KB limit.");
      }
      return callNativeBridge<Record<string, unknown>>("liveActivity.update", parsed.data);
    },
    end: async (payload: Record<string, unknown> = {}): Promise<BridgeResult<Record<string, unknown>>> => {
      const parsed = LiveActivityEndSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid liveActivity.end payload.");
      }
      return callNativeBridge<Record<string, unknown>>("liveActivity.end", {
        dismissalPolicy: parsed.data.dismissalPolicy ?? "default",
        ...parsed.data,
      });
    },
  },

  widget: {
    syncProgress: async (payload: Record<string, unknown>): Promise<BridgeResult<Record<string, unknown>>> => {
      const parsed = WidgetSyncProgressSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid widget.syncProgress payload.");
      }
      return callNativeBridge<Record<string, unknown>>("widget.syncProgress", parsed.data);
    },
  },

  haptics: {
    trigger: (pattern: HapticPattern, options?: HapticOptions): Promise<boolean> =>
      Promise.resolve(triggerHaptic(pattern, options)),
    impact: (payload: {
      style: z.infer<typeof HapticImpactStyleSchema>;
      intensity?: number;
    }): Promise<BridgeResult<{ ok: boolean }>> => {
      const parsed = z
        .object({
          style: HapticImpactStyleSchema,
          intensity: z.number().min(0).max(1).optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return Promise.resolve(invalidPayloadResult("Invalid haptics.impact payload."));
      return callNativeBridge<{ ok: boolean }>("haptics.impact", parsed.data);
    },
    selection: (): Promise<BridgeResult<{ ok: boolean }>> =>
      callNativeBridge<{ ok: boolean }>("haptics.selection", {}),
    notification: (payload: {
      type: z.infer<typeof HapticNotificationTypeSchema>;
    }): Promise<BridgeResult<{ ok: boolean }>> => {
      const parsed = z.object({ type: HapticNotificationTypeSchema }).safeParse(payload);
      if (!parsed.success) {
        return Promise.resolve(invalidPayloadResult("Invalid haptics.notification payload."));
      }
      return callNativeBridge<{ ok: boolean }>("haptics.notification", parsed.data);
    },
    pattern: (payload: {
      preset: z.infer<typeof HapticPatternPresetSchema>;
    }): Promise<BridgeResult<{ ok: boolean }>> => {
      const parsed = z.object({ preset: HapticPatternPresetSchema }).safeParse(payload);
      if (!parsed.success) return Promise.resolve(invalidPayloadResult("Invalid haptics.pattern payload."));
      return callNativeBridge<{ ok: boolean }>("haptics.pattern", parsed.data);
    },
  },

  share: {
    jsonExport: async (payload: {
      filename: string;
      content: string;
      title?: string;
    }): Promise<BridgeResult<{ shared: boolean }>> => {
      const parsed = ShareJsonExportSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid share.jsonExport payload.");
      }

      if (isNativeBridgeHost()) {
        const res = await callNativeBridge<{ shared?: boolean; completed?: boolean }>(
          "share.jsonExport",
          {
            filename: parsed.data.filename,
            json: parsed.data.content,
            content: parsed.data.content,
            ...(parsed.data.title ? { title: parsed.data.title } : {}),
          },
        );
        if (!res.ok) return res;
        return {
          ok: true,
          data: { shared: Boolean(res.data.shared ?? res.data.completed) },
        };
      }

      // Graceful non-native Web Share API fallback when supported (e.g. iOS Safari).
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        typeof File !== "undefined"
      ) {
        const file = new File([parsed.data.content], parsed.data.filename, {
          type: "application/json",
        });
        if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
          try {
            await navigator.share({
              files: [file],
              title: parsed.data.title ?? parsed.data.filename,
            });
            return { ok: true, data: { shared: true } };
          } catch (err) {
            if (err instanceof Error && err.name === "AbortError") {
              return {
                ok: false,
                error: { code: "user_cancelled", message: "Share cancelled." },
              };
            }
          }
        }
      }

      return unavailableResult("Native share is unavailable in this browser.");
    },
    text: async (payload: {
      title: string;
      text: string;
      url?: string;
    }): Promise<BridgeResult<{ shared: boolean }>> => {
      const parsed = ShareTextSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid share.text payload.");
      }
      if (isNativeBridgeHost()) {
        const res = await callNativeBridge<{ shared?: boolean; completed?: boolean }>(
          "share.text",
          parsed.data,
        );
        if (!res.ok) return res;
        return { ok: true, data: { shared: Boolean(res.data.shared ?? res.data.completed) } };
      }
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        try {
          await navigator.share(parsed.data);
          return { ok: true, data: { shared: true } };
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") {
            return { ok: false, error: { code: "user_cancelled", message: "Share cancelled." } };
          }
        }
      }
      return unavailableResult("Native share is unavailable in this browser.");
    },
    importJson: async (options?: {
      maxBytes?: number;
    }): Promise<BridgeResult<{ content: string | null; filename?: string | null }>> => {
      const parsed = ShareImportJsonSchema.safeParse(options ?? {});
      if (!parsed.success) {
        return invalidPayloadResult("Invalid share.importJson payload.");
      }
      const res = await callNativeBridge<{
        cancelled?: boolean;
        filename?: string | null;
        json?: string | null;
        content?: string | null;
      }>("share.importJson", parsed.data);
      if (!res.ok) return res;
      const content = res.data.cancelled ? null : (res.data.json ?? res.data.content ?? null);
      return {
        ok: true,
        data: { content, filename: res.data.filename ?? null },
      };
    },
  },

  auth: {
    signIn: async (payload: {
      provider: "apple" | "google" | "authkit";
      returnTo?: string;
    }): Promise<
      BridgeResult<{ authenticated: boolean; user?: NativeAuthUser | null; redirectTo?: string | null }>
    > => {
      const parsed = AuthSignInSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid auth.signIn payload.");
      }
      return callNativeBridge("auth.signIn", parsed.data);
    },
    signOut: (): Promise<BridgeResult<{ signedOut: boolean }>> =>
      callNativeBridge<{ signedOut: boolean }>("auth.signOut", {}),
    getSession: (): Promise<
      BridgeResult<{ authenticated: boolean; user?: NativeAuthUser | null; expiresAtEpochMs?: number | null }>
    > => callNativeBridge("auth.getSession", {}),
    deleteAccount: async (payload: {
      confirm?: string;
      appleAuthorizationCode?: string;
    } = {}): Promise<BridgeResult<{ deleted: boolean; requiresAppleReauth?: boolean }>> => {
      const parsed = AuthDeleteAccountSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid auth.deleteAccount payload.");
      }
      return callNativeBridge("auth.deleteAccount", parsed.data);
    },
    syncSession: async (payload: {
      authenticated: boolean;
      user?: NativeAuthUser | null;
    }): Promise<BridgeResult<{ ok: boolean }>> => {
      const parsed = AuthSyncSessionSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid auth.syncSession payload.");
      }
      return callNativeBridge("auth.syncSession", parsed.data);
    },
    refreshSession: (): Promise<
      BridgeResult<{ authenticated: boolean; user?: NativeAuthUser | null; expiresAtEpochMs?: number | null }>
    > => callNativeBridge("auth.refreshSession", {}),
    requestAppleReauth: (): Promise<BridgeResult<{ authorizationCode?: string }>> =>
      callNativeBridge<{ authorizationCode?: string }>("auth.deleteAccount", {
        confirm: "APPLE_REAUTH",
      }),
  },

  push: {
    requestPermission: async (payload: {
      provisional?: boolean;
    } = {}): Promise<BridgeResult<Record<string, unknown>>> => {
      const parsed = PushRequestPermissionSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid push.requestPermission payload.");
      }
      return callNativeBridge<Record<string, unknown>>("push.requestPermission", parsed.data);
    },
    getTokens: (): Promise<BridgeResult<Record<string, unknown>>> =>
      callNativeBridge<Record<string, unknown>>("push.getTokens", {}),
    registerToken: async (
      payload: Record<string, unknown>,
    ): Promise<BridgeResult<Record<string, unknown>>> => {
      if (typeof payload.token === "string" && typeof payload.kind === "string") {
        try {
          const response = await fetch("/api/rag/api/mobile/push/register", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              token: payload.token,
              kind: payload.kind,
              activity_id: payload.activityId ?? payload.activity_id ?? null,
              bundle_id: payload.bundleId ?? payload.bundle_id ?? "com.diversified.app",
              environment: payload.environment ?? "production",
            }),
          });
          if (!response.ok) {
            return {
              ok: false,
              error: { code: "io_failed", message: `Push registration failed (${response.status}).` },
            };
          }
          const data = (await response.json()) as Record<string, unknown>;
          return { ok: true, data };
        } catch (err) {
          return {
            ok: false,
            error: {
              code: "io_failed",
              message: err instanceof Error ? err.message : "Push registration failed.",
            },
          };
        }
      }
      return callNativeBridge<Record<string, unknown>>("push.requestPermission", payload);
    },
  },

  navigation: {
    openExternal: async (payload: {
      url: string;
      mode?: "safari_vc" | "system_browser";
    }): Promise<BridgeResult<{ opened?: boolean; ok?: boolean }>> => {
      const parsed = NavigationOpenExternalSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid navigation.openExternal URL.");
      }
      if (isNativeBridgeHost()) {
        return callNativeBridge("navigation.openExternal", {
          url: parsed.data.url,
          mode: parsed.data.mode ?? "safari_vc",
        });
      }
      if (typeof window !== "undefined" && typeof window.open === "function") {
        window.open(parsed.data.url, "_blank", "noopener,noreferrer");
        return { ok: true, data: { opened: true } };
      }
      return unavailableResult("Unable to open external URL outside a browser.");
    },
    setRouteState: async (payload: {
      path: string;
      title: string;
      courseSlug?: string;
      lessonId?: string;
      canGoBack?: boolean;
    }): Promise<BridgeResult<{ ok: boolean }>> => {
      const parsed = NavigationSetRouteStateSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid navigation.setRouteState payload.");
      }
      return callNativeBridge("navigation.setRouteState", {
        ...parsed.data,
        canGoBack: parsed.data.canGoBack ?? false,
      });
    },
  },

  theme: {
    sync: async (payload: {
      theme: "light" | "dark";
      preference?: "system" | "light" | "dark";
      backgroundHex?: string;
      statusBarStyle?: "lightContent" | "darkContent";
    }): Promise<BridgeResult<{ ok: boolean }>> => {
      const parsed = ThemeSyncSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid theme.sync payload.");
      }
      const { theme, preference, backgroundHex, statusBarStyle } = parsed.data;
      return callNativeBridge("theme.sync", {
        theme,
        resolved: theme,
        preference: preference ?? theme,
        backgroundHex: backgroundHex ?? (theme === "dark" ? "#0d0f12" : "#ffffff"),
        statusBarStyle: statusBarStyle ?? (theme === "dark" ? "lightContent" : "darkContent"),
      });
    },
  },

  viewport: {
    getMetrics: (): Promise<BridgeResult<Record<string, unknown>>> =>
      callNativeBridge<Record<string, unknown>>("viewport.getMetrics", {}),
    setTurnActive: async (payload: {
      active: boolean;
      turnId?: string;
    }): Promise<BridgeResult<{ ok: boolean }>> => {
      const parsed = ViewportSetTurnActiveSchema.safeParse(payload);
      if (!parsed.success) {
        return invalidPayloadResult("Invalid viewport.setTurnActive payload.");
      }
      return callNativeBridge("viewport.setTurnActive", parsed.data);
    },
  },
};
