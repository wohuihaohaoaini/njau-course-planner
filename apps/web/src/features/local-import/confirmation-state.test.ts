import { describe, expect, test } from "vitest";

import type { LocalImportResult } from "./contracts";
import {
  confirmationReducer,
  createConfirmationState,
} from "./confirmation-state";


const imported: LocalImportResult = {
  candidates: [
    {
      source: "COMPLETED",
      courseName: "普通生态学 I",
      credits: 2,
      academicTerm: "2025-2026-2",
      courseAttribute: "必修",
      courseSystem: "专业核心课",
      confidence: "MEDIUM",
      needsConfirmation: true,
      sourceReferences: [{ fileIndex: 0, rowIndex: 48 }],
    },
  ],
  warnings: [
    {
      code: "OCR_CONFIRMATION_REQUIRED",
      message: "请确认识别内容",
      sourceReference: { fileIndex: 0, rowIndex: 48 },
    },
  ],
  sourceCount: 1,
};


describe("in-memory course confirmation state", () => {
  test("creates editable drafts using only approved course fields", () => {
    const state = createConfirmationState(imported);

    expect(state.drafts).toEqual([
      expect.objectContaining({
        id: "course-0",
        source: "COMPLETED",
        courseName: "普通生态学 I",
        credits: "2",
        academicTerm: "2025-2026-2",
      }),
    ]);
    expect(state.warnings[0]).toEqual(
      expect.objectContaining({ id: "warning-0", resolved: false }),
    );
    expect(state.confirmed).toBeNull();
  });

  test("requires warning resolution before confirming edited safe fields", () => {
    let state = createConfirmationState(imported);
    state = confirmationReducer(state, { type: "CONFIRM" });
    expect(state.validationMessage).toBe("请先处理识别提醒");

    state = confirmationReducer(state, {
      type: "UPDATE_FIELD",
      id: "course-0",
      field: "courseName",
      value: "普通生态学 I（确认）",
    });
    state = confirmationReducer(state, {
      type: "UPDATE_SOURCE",
      id: "course-0",
      source: "CURRENT_SELECTION",
    });
    state = confirmationReducer(state, { type: "RESOLVE_WARNING", id: "warning-0" });
    state = confirmationReducer(state, { type: "CONFIRM" });

    expect(state.confirmed).toEqual([
      expect.objectContaining({
        source: "CURRENT_SELECTION",
        courseName: "普通生态学 I（确认）",
        credits: 2,
        needsConfirmation: false,
      }),
    ]);
    expect(Object.isFrozen(state.confirmed?.[0])).toBe(true);
  });

  test("keeps invalid drafts in memory but refuses to confirm them", () => {
    let state = createConfirmationState({ ...imported, warnings: [] });
    state = confirmationReducer(state, {
      type: "UPDATE_FIELD",
      id: "course-0",
      field: "credits",
      value: "not-a-number",
    });
    state = confirmationReducer(state, { type: "CONFIRM" });

    expect(state.confirmed).toBeNull();
    expect(state.validationMessage).toBe("请检查课程学分");
  });

  test("removes individual drafts and resets the entire memory state", () => {
    let state = createConfirmationState(imported);
    state = confirmationReducer(state, { type: "REMOVE_DRAFT", id: "course-0" });
    expect(state.drafts).toEqual([]);

    state = confirmationReducer(state, { type: "RESET" });
    expect(state).toEqual(createConfirmationState());
  });
});
