import type { components } from "@/lib/api/generated";

import type { ImportedCourseCandidate } from "../local-import/contracts";
import type { ReviewedCourse, StudentProfile } from "./contracts";


const GENERAL_EDUCATION_SYSTEMS = new Set([
  "文学艺术",
  "历史研究",
  "社会分析",
  "哲学方法",
  "科学探索",
  "外国文化",
]);
const TERM_PATTERN = /^(\d{4}-\d{4})-([12])$/;

export class AnalysisInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AnalysisInputError";
  }
}

function isLotteryCandidate(candidate: Readonly<ImportedCourseCandidate>): boolean {
  return (
    candidate.courseAttribute === "通识教育核心课" ||
    GENERAL_EDUCATION_SYSTEMS.has(candidate.courseSystem ?? "") ||
    candidate.courseSystem?.includes("其他专业推荐") === true
  );
}

export function defaultReviewedCourses(
  candidates: readonly Readonly<ImportedCourseCandidate>[],
): readonly ReviewedCourse[] {
  return candidates.map((candidate) => {
    if (candidate.source === "COMPLETED") {
      return { candidate, status: "COMPLETED", selectionMode: "UNKNOWN" };
    }
    if (isLotteryCandidate(candidate)) {
      return { candidate, status: "LOTTERY_PENDING", selectionMode: "LOTTERY" };
    }
    return { candidate, status: "SELECTED_STABLE", selectionMode: "SELF_SELECT" };
  });
}

function mapCourse(
  reviewed: ReviewedCourse,
  index: number,
): components["schemas"]["StudentCourseRecord"] {
  const { candidate } = reviewed;
  if (candidate.credits === undefined || !Number.isFinite(candidate.credits) || candidate.credits <= 0) {
    throw new AnalysisInputError(`课程“${candidate.courseName}”缺少有效学分`);
  }
  const match = candidate.academicTerm?.match(TERM_PATTERN);
  if (!match) {
    throw new AnalysisInputError(`课程“${candidate.courseName}”的学年学期格式有误`);
  }

  const course: components["schemas"]["StudentCourseRecord"] = {
    record_id: `local-course-${index + 1}`,
    course_name: candidate.courseName,
    credits: candidate.credits,
    academic_year: match[1],
    term: Number(match[2]) as 1 | 2,
    status: reviewed.status,
    selection_mode: reviewed.selectionMode,
  };
  if (candidate.courseCode !== undefined) course.course_code = candidate.courseCode;
  if (candidate.courseAttribute !== undefined) course.source_attribute = candidate.courseAttribute;
  if (candidate.courseSystem !== undefined) course.source_system = candidate.courseSystem;
  return course;
}

export function buildAnalysisRequest(
  profile: StudentProfile,
  courses: readonly ReviewedCourse[],
): components["schemas"]["AnalysisRequest"] {
  return {
    program_version_id: profile.programVersionId,
    goal: profile.goal,
    current_academic_year: profile.currentAcademicYear,
    current_term: profile.currentTerm,
    courses: courses.map(mapCourse),
    limits: null,
  };
}
