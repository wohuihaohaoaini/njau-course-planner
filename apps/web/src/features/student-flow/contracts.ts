import type { components } from "@/lib/api/generated";

import type { ImportedCourseCandidate } from "../local-import/contracts";


export type AnalysisGoal = components["schemas"]["AnalysisGoal"];
export type CourseStatus = components["schemas"]["CourseStatus"];
export type SelectionMode = components["schemas"]["SelectionMode"];

export type StudentProfile = {
  programVersionId: string;
  entryYear: number;
  currentAcademicYear: string;
  currentTerm: 1 | 2;
  campus: "WEIGANG" | "PUKOU" | "BINJIANG";
  goal: AnalysisGoal;
};

export type ReviewedCourse = {
  candidate: Readonly<ImportedCourseCandidate>;
  status: CourseStatus;
  selectionMode: SelectionMode;
};
