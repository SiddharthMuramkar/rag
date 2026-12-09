"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { RagWorkspace } from "@/components/workspace/RagWorkspace";

export function LearnStudioClient({ fixedModule }: { fixedModule?: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialModule = fixedModule ?? searchParams.get("module");
  const initialPrompt = searchParams.get("prompt");

  return (
    <RagWorkspace
      initialModule={initialModule}
      initialPrompt={initialPrompt}
      onNavigateCourse={(slug) => {
        router.push(slug ? `/learn/${slug}` : "/learn");
      }}
    />
  );
}
