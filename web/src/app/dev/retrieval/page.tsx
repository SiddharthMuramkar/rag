import type { Metadata } from "next";
import { RetrievalPlayground } from "@/components/dev/RetrievalPlayground";

export const metadata: Metadata = {
  title: "Retrieval Playground — Diversified Dev",
  description:
    "Inspect concept-filtered retrieval, active adapters, relevance floors, and SQL retrieval_calls logs.",
};

export default function DevRetrievalPage() {
  return <RetrievalPlayground />;
}
