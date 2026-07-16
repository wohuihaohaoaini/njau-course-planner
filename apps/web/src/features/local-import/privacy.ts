import type {
  CourseImportSource,
  ImportedCourseCandidate,
  ImportConfidence,
  LocalImportResult,
  LocalImportWarning,
  LocalSourceReference,
} from "./contracts";


const candidateKeys = new Set([
  "source",
  "courseName",
  "courseCode",
  "credits",
  "academicTerm",
  "courseAttribute",
  "courseSystem",
  "confidence",
  "needsConfirmation",
  "sourceReferences",
]);
const referenceKeys = new Set(["fileIndex", "rowIndex", "imageIndex"]);
const resultKeys = new Set(["candidates", "warnings", "sourceCount"]);
const warningKeys = new Set(["code", "message", "sourceReference"]);


export class LocalImportPrivacyError extends Error {
  constructor() {
    super("UNSAFE_LOCAL_IMPORT_SHAPE");
    this.name = "LocalImportPrivacyError";
  }
}


function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new LocalImportPrivacyError();
  }
  return value as Record<string, unknown>;
}


function exactKeys(value: Record<string, unknown>, allowed: Set<string>): void {
  if (Object.keys(value).some((key) => !allowed.has(key))) {
    throw new LocalImportPrivacyError();
  }
}


function requiredString(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new LocalImportPrivacyError();
  }
  return value.trim();
}


function optionalString(value: unknown): string | undefined {
  return value === undefined ? undefined : requiredString(value);
}


function integer(value: unknown, minimum: number): number {
  if (!Number.isInteger(value) || (value as number) < minimum) {
    throw new LocalImportPrivacyError();
  }
  return value as number;
}


function projectReference(value: unknown): Readonly<LocalSourceReference> {
  const input = record(value);
  exactKeys(input, referenceKeys);
  const reference: LocalSourceReference = {
    fileIndex: integer(input.fileIndex, 0),
  };
  if (input.rowIndex !== undefined) reference.rowIndex = integer(input.rowIndex, 1);
  if (input.imageIndex !== undefined) reference.imageIndex = integer(input.imageIndex, 0);
  return Object.freeze(reference);
}


function source(value: unknown): CourseImportSource {
  if (value !== "COMPLETED" && value !== "CURRENT_SELECTION") {
    throw new LocalImportPrivacyError();
  }
  return value;
}


function confidence(value: unknown): ImportConfidence {
  if (value !== "HIGH" && value !== "MEDIUM" && value !== "LOW") {
    throw new LocalImportPrivacyError();
  }
  return value;
}


export function projectSafeCandidate(value: unknown): Readonly<ImportedCourseCandidate> {
  const input = record(value);
  exactKeys(input, candidateKeys);
  if (!Array.isArray(input.sourceReferences) || input.sourceReferences.length === 0) {
    throw new LocalImportPrivacyError();
  }
  if (typeof input.needsConfirmation !== "boolean") throw new LocalImportPrivacyError();
  if (
    input.credits !== undefined &&
    (typeof input.credits !== "number" || !Number.isFinite(input.credits) || input.credits < 0)
  ) {
    throw new LocalImportPrivacyError();
  }

  return Object.freeze({
    source: source(input.source),
    courseName: requiredString(input.courseName),
    courseCode: optionalString(input.courseCode),
    credits: input.credits as number | undefined,
    academicTerm: optionalString(input.academicTerm),
    courseAttribute: optionalString(input.courseAttribute),
    courseSystem: optionalString(input.courseSystem),
    confidence: confidence(input.confidence),
    needsConfirmation: input.needsConfirmation,
    sourceReferences: Object.freeze(input.sourceReferences.map(projectReference)),
  });
}


function projectWarning(value: unknown): Readonly<LocalImportWarning> {
  const input = record(value);
  exactKeys(input, warningKeys);
  return Object.freeze({
    code: requiredString(input.code),
    message: requiredString(input.message),
    sourceReference:
      input.sourceReference === undefined
        ? undefined
        : projectReference(input.sourceReference),
  });
}


export function projectSafeResult(value: unknown): Readonly<LocalImportResult> {
  const input = record(value);
  exactKeys(input, resultKeys);
  if (!Array.isArray(input.candidates) || !Array.isArray(input.warnings)) {
    throw new LocalImportPrivacyError();
  }
  return Object.freeze({
    candidates: Object.freeze(input.candidates.map(projectSafeCandidate)),
    warnings: Object.freeze(input.warnings.map(projectWarning)),
    sourceCount: integer(input.sourceCount, 0),
  });
}
