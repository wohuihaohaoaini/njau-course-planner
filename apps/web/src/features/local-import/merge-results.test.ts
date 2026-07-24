import { describe, expect, test } from "vitest";

import type {
  CourseImportSource,
  ImportConfidence,
  LocalImportResult,
} from "./contracts";
import { mergeLocalImportResults } from "./merge-results";


function result(
  source: CourseImportSource,
  courseName: string,
  confidence: ImportConfidence,
  fileIndex: number,
  imageIndex: number,
): LocalImportResult {
  return {
    candidates: [
      {
        source,
        courseName,
        credits: 2,
        academicTerm: "2025-2026-2",
        courseAttribute: "必修",
        courseSystem: "专业核心课",
        confidence,
        needsConfirmation: true,
        sourceReferences: [{ fileIndex, imageIndex, rowIndex: 2 }],
      },
    ],
    warnings: [
      {
        code: "OCR_CONFIRMATION_REQUIRED",
        message: "请确认识别内容",
        sourceReference: { fileIndex: 0, imageIndex: 0, rowIndex: 2 },
      },
    ],
    sourceCount: 1,
  };
}


describe("safe local import result merging", () => {
  test("deduplicates normalized safe fields and combines source references", () => {
    const merged = mergeLocalImportResults([
      result("COMPLETED", "普通生态学 I", "MEDIUM", 0, 0),
      result("COMPLETED", "普通生态学   I", "LOW", 1, 1),
    ]);

    expect(merged.candidates).toHaveLength(1);
    expect(merged.candidates[0]).toEqual(
      expect.objectContaining({
        courseName: "普通生态学 I",
        confidence: "LOW",
        sourceReferences: [
          { fileIndex: 0, imageIndex: 0, rowIndex: 2 },
          { fileIndex: 1, imageIndex: 1, rowIndex: 2 },
        ],
      }),
    );
    expect(merged.warnings).toHaveLength(1);
    expect(merged.sourceCount).toBe(2);
  });

  test("does not merge records from different completion states", () => {
    const merged = mergeLocalImportResults([
      result("COMPLETED", "普通生态学 I", "MEDIUM", 0, 0),
      result("CURRENT_SELECTION", "普通生态学 I", "MEDIUM", 1, 1),
    ]);

    expect(merged.candidates).toHaveLength(2);
  });

  test("deduplicates Unicode, ASCII, and full-width Roman numerals", () => {
    const merged = mergeLocalImportResults([
      result("COMPLETED", "植物学Ⅱ", "MEDIUM", 0, 0),
      result("COMPLETED", "植物学II", "MEDIUM", 1, 1),
      result("COMPLETED", "植物学ＩＩ", "LOW", 2, 2),
    ]);

    expect(merged.candidates).toHaveLength(1);
    expect(merged.candidates[0]?.sourceReferences).toHaveLength(3);
    expect(merged.candidates[0]?.confidence).toBe("LOW");
  });
});
