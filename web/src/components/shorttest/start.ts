// Opens a lesson's test. The questions come back with the answer, so they're handed straight to the next page.

import type { AssessmentAttemptView } from "@/generated/api";
import { bffPost } from "@/lib/bff";
import { testHref } from "@/lib/links";

let handedOver: AssessmentAttemptView | null = null;

/** Carry on with this lesson's open test, or start a new one. */
export const startTest = (sessionId: string): Promise<AssessmentAttemptView> => bffPost<AssessmentAttemptView>("/api/assessment/create", { session_id: sessionId, resume_existing: true });

/** Gives the test to the page that shows it, which is where to go next. */
export function handOver(test: AssessmentAttemptView): string {
  handedOver = test;
  return testHref(test.assessment_id);
}

/** The test opened a moment ago, once. After that the server's copy is the one to trust. */
export function takeOver(assessmentId: string): AssessmentAttemptView | null {
  const given = handedOver?.assessment_id === assessmentId ? handedOver : null;
  if (given) handedOver = null;
  return given;
}
