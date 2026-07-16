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
  courseName: "普通生态学 I",
  credits: 2,
  academicTerm: "2025-2026-2",
  courseAttribute: "必修",
  courseSystem: "专业核心课",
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
      candidate({ source: "CURRENT_SELECTION", courseAttribute: "通识教育核心课" }),
      candidate({ source: "CURRENT_SELECTION", courseSystem: "文学艺术" }),
      candidate({ source: "CURRENT_SELECTION", courseSystem: "专业-其他专业推荐-课程" }),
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
          course_name: "普通生态学 I",
          credits: 2,
          academic_year: "2025-2026",
          term: 2,
          source_attribute: "必修",
          source_system: "专业核心课",
          status: "COMPLETED",
          selection_mode: "UNKNOWN",
        },
      ],
    });
  });

  test("omits transcript course codes from analysis records", () => {
    const request = buildAnalysisRequest(
      profile,
      defaultReviewedCourses([candidate({ courseCode: "ECO2001" })]),
    );

    expect(request.courses[0]).not.toHaveProperty("course_code");
  });

  test("rejects missing or non-positive credits with a Chinese course-specific message", () => {
    for (const invalid of [candidate({ credits: undefined }), candidate({ credits: 0 })]) {
      expect(() => buildAnalysisRequest(profile, defaultReviewedCourses([invalid]))).toThrow(
        AnalysisInputError,
      );
      expect(() => buildAnalysisRequest(profile, defaultReviewedCourses([invalid]))).toThrow(
        "课程“普通生态学 I”缺少有效学分",
      );
    }
  });

  test("rejects invalid academic terms with a Chinese course-specific message", () => {
    const invalid = candidate({ academicTerm: "2025-2026-3" });

    expect(() => buildAnalysisRequest(profile, defaultReviewedCourses([invalid]))).toThrow(
      AnalysisInputError,
    );
    expect(() => buildAnalysisRequest(profile, defaultReviewedCourses([invalid]))).toThrow(
      "课程“普通生态学 I”的学年学期格式有误",
    );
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
        candidate({ courseName: "课程 A" }),
        candidate({ courseName: "课程 B" }),
      ]),
    );

    expect(request.courses.map((course) => course.record_id)).toEqual([
      "local-course-1",
      "local-course-2",
    ]);
  });
});
