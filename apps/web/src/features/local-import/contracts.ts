export type CourseImportSource = "COMPLETED" | "CURRENT_SELECTION";
export type ImportConfidence = "HIGH" | "MEDIUM" | "LOW";

export interface LocalSourceReference {
  fileIndex: number;
  rowIndex?: number;
  imageIndex?: number;
}

export interface ImportedCourseCandidate {
  source: CourseImportSource;
  courseName: string;
  courseCode?: string;
  credits?: number;
  academicTerm?: string;
  courseAttribute?: string;
  courseSystem?: string;
  confidence: ImportConfidence;
  needsConfirmation: boolean;
  sourceReferences: readonly LocalSourceReference[];
}

export interface LocalImportWarning {
  code: string;
  message: string;
  sourceReference?: LocalSourceReference;
}

export interface LocalImportResult {
  candidates: readonly ImportedCourseCandidate[];
  warnings: readonly LocalImportWarning[];
  sourceCount: number;
}
