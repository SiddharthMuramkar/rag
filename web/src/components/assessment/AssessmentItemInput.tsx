"use client";

// Picks the answer input for one test question. Each input keeps its own
// typing state; the parent re-mounts it per question (key = item id).

import { ChoiceInput } from "./answers/ChoiceInput";
import { ClassificationInput } from "./answers/ClassificationInput";
import { InterpretationInput } from "./answers/InterpretationInput";
import { ModelTaskInput } from "./answers/ModelTaskInput";
import { NumericInput } from "./answers/NumericInput";
import type { AnswerInputProps } from "./answers/shared";

export type AssessmentItemInputProps = AnswerInputProps;

export function AssessmentItemInput(props: AssessmentItemInputProps) {
  switch (props.item.item_type) {
    case "multiple_choice":
      return <ChoiceInput {...props} />;
    case "numeric":
      return <NumericInput {...props} />;
    case "classification":
      return <ClassificationInput {...props} />;
    case "interpretation":
      return <InterpretationInput {...props} />;
    case "model_task":
      return <ModelTaskInput {...props} />;
  }
}
