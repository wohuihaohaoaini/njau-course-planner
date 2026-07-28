import type {
  ImportedCourseCandidate,
  ImportConfidence,
  LocalImportResult,
  LocalSourceReference,
} from "./contracts";
import { projectSafeResult } from "./privacy";


function normalized(value: string | undefined): string {
  return value?.normalize("NFKC").replace(/\s+/gu, "").toLocaleLowerCase() ?? "";
}


function candidateKey(candidate: Readonly<ImportedCourseCandidate>): string {
  return JSON.stringify([
    candidate.source,
    normalized(candidate.courseName),
    candidate.credits ?? null,
    normalized(candidate.academicTerm),
  ]);
}


function referenceKey(reference: Readonly<LocalSourceReference>): string {
  return JSON.stringify([
    reference.fileIndex,
    reference.rowIndex ?? null,
    reference.imageIndex ?? null,
  ]);
}


function warningKey(warning: LocalImportResult["warnings"][number]): string {
  return JSON.stringify([
    warning.code,
    warning.message,
    warning.sourceReference ? referenceKey(warning.sourceReference) : null,
  ]);
}


function lowerConfidence(
  left: ImportConfidence,
  right: ImportConfidence,
): ImportConfidence {
  const order: Record<ImportConfidence, number> = { HIGH: 2, MEDIUM: 1, LOW: 0 };
  return order[left] <= order[right] ? left : right;
}


function mergedReferences(
  left: readonly LocalSourceReference[],
  right: readonly LocalSourceReference[],
): readonly LocalSourceReference[] {
  const references = new Map<string, LocalSourceReference>();
  for (const reference of [...left, ...right]) {
    references.set(referenceKey(reference), { ...reference });
  }
  return [...references.values()];
}


export function mergeLocalImportResults(
  results: readonly Readonly<LocalImportResult>[],
): Readonly<LocalImportResult> {
  const candidates = new Map<string, ImportedCourseCandidate>();
  const warnings = new Map<string, LocalImportResult["warnings"][number]>();
  let sourceCount = 0;

  for (const input of results) {
    const result = projectSafeResult(input);
    sourceCount += result.sourceCount;
    for (const candidate of result.candidates) {
      const key = candidateKey(candidate);
      const existing = candidates.get(key);
      candidates.set(key, existing ? {
        ...existing,
        courseCode: existing.courseCode ?? candidate.courseCode,
        courseAttribute: existing.courseAttribute ?? candidate.courseAttribute,
        courseSystem: existing.courseSystem ?? candidate.courseSystem,
        confidence: lowerConfidence(existing.confidence, candidate.confidence),
        needsConfirmation: existing.needsConfirmation || candidate.needsConfirmation,
        sourceReferences: mergedReferences(
          existing.sourceReferences,
          candidate.sourceReferences,
        ),
      } : { ...candidate });
    }
    for (const warning of result.warnings) {
      warnings.set(warningKey(warning), warning);
    }
  }

  return projectSafeResult({
    candidates: [...candidates.values()],
    warnings: [...warnings.values()],
    sourceCount,
  });
}
