"use client";

// Data hook for one short test. Same endpoints and payloads as before the
// redesign. Keep draft writes ordered before submitting for grading.
// Errors are always learner-safe copy from bffErrorMessage.

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AssessmentAttemptView,
  AssessmentResultView,
  DraftAnswerView,
} from "@/generated/api";
import { bffErrorMessage, bffGet, bffPost } from "@/lib/bff";

import type { AnswerRecord, AnswerUpdate } from "./answers/shared";

interface PendingSave {
  answer: AnswerRecord;
  done: Promise<boolean>;
}

function createAttemptWrites() {
  return {
    pending: new Map<string, PendingSave>(),
    saved: new Map<string, AnswerRecord>(),
    submitting: false,
  };
}

export interface AssessmentAttemptState {
  attempt: AssessmentAttemptView | null;
  result: AssessmentResultView | null;
  loading: boolean;
  /** Set when the test itself could not be loaded. */
  loadError: string | null;
  /** Set when saving, finishing, discarding or retaking failed. */
  actionError: string | null;
  saving: boolean;
  submitting: boolean;
  retaking: boolean;
  reload: () => void;
  saveDraft: (itemId: string, answer: AnswerUpdate, workShown?: string) => Promise<void>;
  submit: () => Promise<void>;
  discard: () => Promise<boolean>;
  startFresh: (sessionId: string) => Promise<void>;
}

function testPath(assessmentId: string, suffix = ""): string {
  return `/api/assessment/${encodeURIComponent(assessmentId)}${suffix}`;
}

export function useAssessmentAttempt(assessmentId: string): AssessmentAttemptState {
  const router = useRouter();
  const [attempt, setAttempt] = useState<AssessmentAttemptView | null>(null);
  const [result, setResult] = useState<AssessmentResultView | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [retaking, setRetaking] = useState(false);
  const [revision, setRevision] = useState(0);
  const prevAssessmentIdRef = useRef(assessmentId);
  const retakingRef = useRef(false);
  const writesRef = useRef(createAttemptWrites());

  useEffect(() => {
    return () => {
      retakingRef.current = false;
      setRetaking(false);
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    if (prevAssessmentIdRef.current !== assessmentId) {
      prevAssessmentIdRef.current = assessmentId;
      retakingRef.current = false;
      writesRef.current = createAttemptWrites();
      setAttempt(null);
      setResult(null);
      setActionError(null);
      setSaving(false);
      setSubmitting(false);
      setRetaking(false);
    }
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const view = await bffGet<AssessmentAttemptView>(testPath(assessmentId), {
          signal: controller.signal,
        });
        const graded =
          view.status === "submitted"
            ? await bffGet<AssessmentResultView>(testPath(assessmentId, "/result"), {
                signal: controller.signal,
              })
            : null;
        if (controller.signal.aborted) return;
        setAttempt(view);
        setResult(graded);
      } catch (error) {
        if (controller.signal.aborted) return;
        setLoadError(bffErrorMessage(error));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [assessmentId, revision]);

  const reload = useCallback(() => setRevision((value) => value + 1), []);

  const saveDraft = useCallback(
    async (itemId: string, update: AnswerUpdate, workShown?: string) => {
      const writes = writesRef.current;
      if (writes.submitting) return;

      const previous = writes.pending.get(itemId);
      const current = previous?.answer ?? writes.saved.get(itemId) ?? attempt?.draft_answers[itemId]?.answer ?? {};
      const answer = typeof update === "function" ? update(current) : update;
      setSaving(true);
      setActionError(null);

      // Each request replaces the entire answer. Queue edits to the same question
      // so an older write cannot land after a newer one.
      const pending: PendingSave = {
        answer,
        done: (previous?.done ?? Promise.resolve(true)).then(async () => {
          try {
            const draft = await bffPost<DraftAnswerView>(testPath(assessmentId, "/save"), {
              item_id: itemId,
              answer,
              work_shown: workShown ?? null,
            });
            writes.saved.set(itemId, draft.answer);
            if (writesRef.current !== writes) return false;
            setAttempt((prev) =>
              prev ? { ...prev, draft_answers: { ...prev.draft_answers, [itemId]: draft } } : prev,
            );
            return true;
          } catch (error) {
            if (writesRef.current === writes && writes.pending.get(itemId) === pending) {
              setActionError(bffErrorMessage(error));
            }
            return false;
          } finally {
            if (writes.pending.get(itemId) === pending) writes.pending.delete(itemId);
            if (writesRef.current === writes && writes.pending.size === 0) setSaving(false);
          }
        }),
      };
      writes.pending.set(itemId, pending);
      await pending.done;
    },
    [assessmentId, attempt],
  );

  const submit = useCallback(async () => {
    const writes = writesRef.current;
    if (writes.submitting) return;
    writes.submitting = true;
    setSubmitting(true);
    setActionError(null);
    try {
      while (writes.pending.size > 0) {
        const inflight = Array.from(writes.pending.values(), (entry) => entry.done);
        const results = await Promise.all(inflight);
        if (writesRef.current !== writes) return;
        if (results.some((ok) => !ok)) {
          writes.submitting = false;
          return;
        }
      }
      const graded = await bffPost<AssessmentResultView>(testPath(assessmentId, "/submit"));
      if (writesRef.current !== writes) return;
      setResult(graded);
      setAttempt((prev) =>
        prev ? { ...prev, status: "submitted", submitted_at: graded.submitted_at } : prev,
      );
    } catch (error) {
      writes.submitting = false;
      if (writesRef.current === writes) setActionError(bffErrorMessage(error));
    } finally {
      if (writesRef.current === writes) setSubmitting(false);
    }
  }, [assessmentId]);

  const discard = useCallback(async () => {
    setSubmitting(true);
    setActionError(null);
    try {
      await bffPost<unknown>(testPath(assessmentId, "/discard"));
      setAttempt((prev) => (prev ? { ...prev, status: "discarded" } : prev));
      return true;
    } catch (error) {
      setActionError(bffErrorMessage(error));
      return false;
    } finally {
      setSubmitting(false);
    }
  }, [assessmentId]);

  const startFresh = useCallback(
    async (sessionId: string) => {
      if (retakingRef.current) return;
      retakingRef.current = true;
      setRetaking(true);
      setActionError(null);
      try {
        const next = await bffPost<AssessmentAttemptView>("/api/assessment/create", {
          session_id: sessionId,
          resume_existing: false,
        });
        if (next.assessment_id === assessmentId) {
          retakingRef.current = false;
          setRetaking(false);
          reload();
          return;
        }
        router.push(`/test/${encodeURIComponent(next.assessment_id)}`);
      } catch (error) {
        retakingRef.current = false;
        setActionError(bffErrorMessage(error));
        setRetaking(false);
      }
    },
    [assessmentId, reload, router],
  );

  return {
    attempt,
    result,
    loading,
    loadError,
    actionError,
    saving,
    submitting,
    retaking,
    reload,
    saveDraft,
    submit,
    discard,
    startFresh,
  };
}
