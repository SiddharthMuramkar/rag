// Opens a lesson's test. The questions come back with the answer, so they're handed straight to the next page.

import type { AssessmentAttemptView } from "@/generated/api";
import { bffPost } from "@/lib/bff";
import { testHref } from "@/lib/links";

let handedOver: AssessmentAttemptView | null = null;

/** Carry on with this lesson's open test, or start a new one. Resolves to the address to go to. */
export async function startTest(sessionId: string): Promise<string> {
  handedOver = await bffPost<AssessmentAttemptView>("/api/assessment/create", { session_id: sessionId, resume_existing: true });
  return testHref(handedOver.assessment_id);
}

/** The test opened a moment ago, once. After that the server's copy is the one to trust. */
export function takeOver(assessmentId: string): AssessmentAttemptView | null {
  const given = handedOver?.assessment_id === assessmentId ? handedOver : null;
  if (given) handedOver = null;
  return given;
}
