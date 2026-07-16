"use client";

import { useReducer } from "react";

import type { CourseImportSource, LocalImportResult } from "./contracts";
import {
  confirmationReducer,
  createConfirmationState,
  type EditableCourseField,
} from "./confirmation-state";


export function useLocalImportConfirmation(initialResult?: LocalImportResult) {
  const [state, dispatch] = useReducer(
    confirmationReducer,
    initialResult,
    createConfirmationState,
  );

  return {
    state,
    load: (result: LocalImportResult) => dispatch({ type: "LOAD", result }),
    updateField: (id: string, field: EditableCourseField, value: string) =>
      dispatch({ type: "UPDATE_FIELD", id, field, value }),
    updateSource: (id: string, source: CourseImportSource) =>
      dispatch({ type: "UPDATE_SOURCE", id, source }),
    removeDraft: (id: string) => dispatch({ type: "REMOVE_DRAFT", id }),
    resolveWarning: (id: string) => dispatch({ type: "RESOLVE_WARNING", id }),
    resolveAllWarnings: () => dispatch({ type: "RESOLVE_ALL_WARNINGS" }),
    confirm: () => dispatch({ type: "CONFIRM" }),
    reset: () => dispatch({ type: "RESET" }),
  };
}
