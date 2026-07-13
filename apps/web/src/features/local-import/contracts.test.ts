import { describe, expect, test } from "vitest";

import {
  LocalImportPrivacyError,
  projectSafeCandidate,
  projectSafeResult,
} from "./privacy";


const candidate = {
  source: "COMPLETED",
  courseName: "普通生态学 I",
  courseCode: "ECO101",
  credits: 2,
  academicTerm: "2025-2026-2",
  courseAttribute: "必修",
  courseSystem: "专业核心课",
  confidence: "HIGH",
  needsConfirmation: false,
  sourceReferences: [{ fileIndex: 0, rowIndex: 48 }],
} as const;


describe("browser-local import privacy contracts", () => {
  test("accepts and freezes the approved course fields", () => {
    const result = projectSafeCandidate(candidate);

    expect(result).toEqual(candidate);
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.sourceReferences)).toBe(true);
  });

  test("rejects every unknown top-level field", () => {
    expect(() => projectSafeCandidate({ ...candidate, unexpected: 90 })).toThrow(
      LocalImportPrivacyError,
    );
  });

  test("rejects unknown nested reference fields", () => {
    expect(() =>
      projectSafeCandidate({
        ...candidate,
        sourceReferences: [{ fileIndex: 0, rowIndex: 1, unexpected: "x" }],
      }),
    ).toThrow(LocalImportPrivacyError);
  });

  test("rejects coercion and invalid enum or numeric values", () => {
    expect(() => projectSafeCandidate({ ...candidate, credits: "2" })).toThrow();
    expect(() => projectSafeCandidate({ ...candidate, source: "UNKNOWN" })).toThrow();
    expect(() => projectSafeCandidate({ ...candidate, credits: -1 })).toThrow();
  });

  test("projects only strict candidates and warning contracts", () => {
    const result = projectSafeResult({
      candidates: [candidate],
      warnings: [
        {
          code: "NEEDS_CONFIRMATION",
          message: "请确认识别内容",
          sourceReference: { fileIndex: 0, rowIndex: 48 },
        },
      ],
      sourceCount: 1,
    });

    expect(result.candidates).toHaveLength(1);
    expect(result.warnings[0]?.code).toBe("NEEDS_CONFIRMATION");
    expect(Object.isFrozen(result)).toBe(true);
  });
});
