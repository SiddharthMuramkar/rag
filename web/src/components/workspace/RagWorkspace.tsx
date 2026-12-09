"use client";

import { useEffect, useRef, useState } from "react";
import { useRagChat } from "@/lib/a2ui/useRagChat";
import { cn } from "./cn";
import { Composer } from "./Composer";
import { EvidenceDrawer } from "./EvidenceDrawer";
import { FilterStrip } from "./FilterStrip";
import { ScopeBar } from "./ScopeBar";
import { StarterGallery } from "./StarterGallery";
import { TurnView } from "./TurnView";

// The drawer is open by default when the latest turn has sources. A user toggle is
// remembered for that turn only, so a newer answer with sources opens it again.
type DrawerChoice = { turnId: string | null; open: boolean };

export function RagWorkspace() {
  const chat = useRagChat();
  const { turns, inspect, send, retry, reset, facets, facetsError, filters, setFilters } = chat;

  const sourceTurns = turns.filter((turn) => turn.sources !== null);
  const latestSourceTurnId = sourceTurns.at(-1)?.id ?? null;

  const [drawerChoice, setDrawerChoice] = useState<DrawerChoice | null>(null);
  const [handledInspect, setHandledInspect] = useState<number | null>(null);

  const drawerOpen =
    drawerChoice !== null && drawerChoice.turnId === latestSourceTurnId
      ? drawerChoice.open
      : latestSourceTurnId !== null;

  // An inspect event opens the drawer. Adjusting state during render (keyed by the
  // nonce) avoids a second paint with the drawer still closed.
  const inspectNonce = inspect?.nonce ?? null;
  if (inspectNonce !== null && inspectNonce !== handledInspect) {
    setHandledInspect(inspectNonce);
    setDrawerChoice({ turnId: latestSourceTurnId, open: true });
  }

  const threadEndRef = useRef<HTMLDivElement>(null);
  const turnCount = turns.length;
  useEffect(() => {
    if (turnCount === 0) return;
    threadEndRef.current?.scrollIntoView?.({ block: "end", behavior: "smooth" });
  }, [turnCount]);

  function toggleDrawer() {
    setDrawerChoice({ turnId: latestSourceTurnId, open: !drawerOpen });
  }

  return (
    <div className="flex min-h-dvh min-w-0 flex-col bg-background text-foreground">
      <ScopeBar
        onReset={reset}
        evidenceOpen={drawerOpen}
        evidenceCount={sourceTurns.length}
        onToggleEvidence={toggleDrawer}
      />
      <FilterStrip
        facets={facets}
        facetsError={facetsError}
        filters={filters}
        onChange={setFilters}
      />

      <div
        className={cn(
          "mx-auto w-full max-w-[1400px] min-w-0 flex-1 px-4 lg:px-6",
          drawerOpen && "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(320px,420px)] lg:gap-8",
        )}
      >
        <main aria-label="Conversation" className="flex min-w-0 flex-col py-6 pb-4">
          {turns.length === 0 ? (
            <StarterGallery onPick={send} />
          ) : (
            <div className="flex min-w-0 flex-col gap-10">
              {turns.map((turn) => (
                <TurnView key={turn.id} turn={turn} onRetry={retry} />
              ))}
            </div>
          )}
          <div ref={threadEndRef} />
          <Composer onSend={send} />
        </main>

        <EvidenceDrawer
          open={drawerOpen}
          turns={sourceTurns}
          inspect={inspect}
          onClose={() => setDrawerChoice({ turnId: latestSourceTurnId, open: false })}
        />
      </div>
    </div>
  );
}
