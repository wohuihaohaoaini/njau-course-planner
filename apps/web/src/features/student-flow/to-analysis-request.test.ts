import { describe, expect, test } from "vitest";

import type { ImportedCourseCandidate } from "../local-import/contracts";
import type { StudentProfile } from "./contracts";
import {
  AnalysisInputError,
  buildAnalysisRequest,
  defaultReviewedCourses,
} from "./to-analysis-request";


const profile: StudentProfile = {
  programVersionId: "njau-2025",
  entryYear: 2025,
  currentAcademicYear: "2025-2026",
  currentTerm: 2,
  campus: "WEIGANG",
  goal: "NORMAL",
};

const candidate = (
  overrides: Partial<ImportedCourseCandidate> = {},
): Readonly<ImportedCourseCandidate> => ({
  source: "COMPLETED",
  courseName: "鏅€氱敓鎬佸 I",
  credits: 2,
  academicTerm: "2025-2026-2",
  courseAttribute: "蹇呬慨",
  courseSystem: "涓撲笟鏍稿績璇剧▼",
  confidence: "HIGH",
  needsConfirmation: false,
  sourceReferences: [{ fileIndex: 0, rowIndex: 1 }],
  ...overrides,
});


describe("confirmed course analysis mapping", () => {
  test("defaults completed candidates to completed with unknown selection", () => {
    expect(defaultReviewedCourses([candidate()])).toEqual([
      expect.objectContaining({ status: "COMPLETED", selectionMode: "UNKNOWN" }),
    ]);
  });

  test("defaults qualifying current selections to lottery pending", () => {
    const candidates = [
      candidate({ source: "CURRENT_SELECTION", courseAttribute: "閫氳瘑鏁欒偛鏍稿績璇剧▼" }),
      candidate({ source: "CURRENT_SELECTION", courseSystem: "鏂囧鑹烘湳" }),
      candidate({ source: "CURRENT_SELECTION", courseSystem: "涓撲笟-鍏朵粬涓撲笟鎺ㄨ崘-璇剧▼" }),
    ];

    expect(defaultReviewedCourses(candidates)).toEqual(
      candidates.map((course) =>
        expect.objectContaining({ candidate: course, status: "LOTTERY_PENDING", selectionMode: "LOTTERY" }),
      ),
    );
  });

  test("defaults other current selections to stable self-selected courses", () => {
    expect(defaultReviewedCourses([candidate({ source: "CURRENT_SELECTION" })])).toEqual([
      expect.objectContaining({ status: "SELECTED_STABLE", selectionMode: "SELF_SELECT" }),
    ]);
  });

  test("maps academic terms and preserves approved course provenance", () => {
    const request = buildAnalysisRequest(profile, defaultReviewedCourses([candidate()]));

    expect(request).toEqual({
      program_version_id: "njau-2025",
      goal: "NORMAL",
      current_academic_year: "2025-2026",
      current_term: 2,
      limits: null,
      courses: [
        {
          record_id: "local-course-1",
          course_name: "鏅€氱敓鎬佸 I",
          credits: 2,
          academic_year: "2025-2026",
          term: 2,
          source_attribute: "蹇呬慨",
          source_system: "涓撲笟鏍稿績璇剧▼",
          status: "COMPLETED",
          selection_mode: "UNKNOWN",
        },
      ],
    });
  });

  test("rejects missing or non-positive credits and invalid academic terms with the course name", () => {
    for (const invalid of [
      candidate({ credits: undefined }),
      candidate({ credits: 0 }),
      candidate({ academicTerm: "2025-2026-3" }),
    ]) {
      expect(() => buildAnalysisRequest(profile, defaultReviewedCourses([invalid]))).toThrow(
        AnalysisInputError,
      );
      expect(() => buildAnalysisRequest(profile, defaultReviewedCourses([invalid]))).toThrow(
        "鏅€氱敓鎬佸 I",
      );
    }
  });

  test("never includes grade or performance fields", () => {
    const request = buildAnalysisRequest(profile, defaultReviewedCourses([candidate()]));
    const serialized = JSON.stringify(request);

    for (const field of ["grade", "score", "gpa", "rank", "performance", "examNature"]) {
      expect(serialized).not.toContain(field);
    }
  });

  test("assigns deterministic record ids in input order", () => {
    const request = buildAnalysisRequest(
      profile,
      defaultReviewedCourses([
        candidate({ courseName: "璇剧▼ A" }),
        candidate({ courseName: "璇剧▼ B" }),
      ]),
    );

    expect(request.courses.map((course) => course.record_id)).toEqual([
      "local-course-1",
      "local-course-2",
    ]);
  });
});
