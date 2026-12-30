"use client";

// Tab 2 of the unified Notebook hub (/notebook?tab=formulas).

import { FormulaVaultView } from "@/components/vault/FormulaVaultView";

export interface FormulaVaultTabProps {
  onRecallCompleted: () => void;
}

export function FormulaVaultTab({ onRecallCompleted }: FormulaVaultTabProps) {
  return <FormulaVaultView onRecallCompleted={onRecallCompleted} />;
}
