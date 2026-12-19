import { withAuth } from "@workos-inc/authkit-nextjs";
import { cookies } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import {
  getOfflineMockUser,
  isOfflineAuthBypassEnabled,
  isOfflineMockSignedOutValues,
  isWorkosAuthConfigured,
  OFFLINE_MOCK_COOKIE_NAME,
  type OfflineMockUser,
} from "./config";

export type ServerAuthUser = OfflineMockUser;

export interface ServerAuthSession {
  enabled: boolean;
  user: ServerAuthUser | null;
  isOfflineMock: boolean;
}

/**
 * Resolves the current learner session on the server.
 * - Offline mock hook (strictly requires BOTH RAGBOT_OFFLINE=1 and RAGBOT_OFFLINE_MOCK_USER=1):
 *   returns deterministic fake signed-in learner with enabled=true.
 * - Standard offline bypass (RAGBOT_OFFLINE=1 without mock flag): returns disabled auth.
 * - Production / non-offline without WorkOS config: returns disabled auth.
 * - Live WorkOS AuthKit: calls withAuth() and preserves Next.js control-flow signals via unstable_rethrow.
 */
export async function getServerAuthSession(): Promise<ServerAuthSession> {
  const mockUser = getOfflineMockUser();
  if (mockUser) {
    try {
      const cookieStore = await cookies();
      const rawCookies =
        typeof cookieStore.getAll === "function"
          ? cookieStore.getAll(OFFLINE_MOCK_COOKIE_NAME)
          : (() => {
              const single = cookieStore.get(OFFLINE_MOCK_COOKIE_NAME);
              return single ? [single] : [];
            })();
      const values = rawCookies.map((cookie) => cookie.value);
      if (isOfflineMockSignedOutValues(values)) {
        return {
          enabled: true,
          user: null,
          isOfflineMock: true,
        };
      }
    } catch {
      // Outside a Next.js request scope (e.g., unit tests without cookies()), fall back to the active mock user.
    }
    return {
      enabled: true,
      user: mockUser,
      isOfflineMock: true,
    };
  }

  if (isOfflineAuthBypassEnabled() || !isWorkosAuthConfigured()) {
    return {
      enabled: false,
      user: null,
      isOfflineMock: false,
    };
  }

  try {
    const { user } = await withAuth();
    return {
      enabled: true,
      user: user
        ? {
            id: user.id,
            email: user.email,
            firstName: user.firstName ?? null,
            lastName: user.lastName ?? null,
          }
        : null,
      isOfflineMock: false,
    };
  } catch (error) {
    unstable_rethrow(error);
    return {
      enabled: true,
      user: null,
      isOfflineMock: false,
    };
  }
}
