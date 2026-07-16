import type {
  CourseImportSource,
  ImportedCourseCandidate,
  ImportConfidence,
  LocalImportResult,
  LocalImportWarning,
  LocalSourceReference,
} from "./contracts";
import { projectSafeCandidate, projectSafeResult } from "./privacy";


export type EditableCourseField =
  | "courseName"
  | "courseCode"
  | "credits"
  | "academicTerm"
  | "courseAttribute"
  | "courseSystem";

export interface CourseConfirmationDraft {
  id: string;
  source: CourseImportSource;
  courseName: string;
  courseCode: string;
  credits: string;
  academicTerm: string;
  courseAttribute: string;
  courseSystem: string;
  confidence: ImportConfidence;
  sourceReferences: readonly LocalSourceReference[];
}

export interface ConfirmationWarning {
  id: string;
  warning: Readonly<LocalImportWarning>;
  resolved: boolean;
}

export interface CourseConfirmationState {
  drafts: readonly CourseConfirmationDraft[];
  warnings: readonly ConfirmationWarning[];
  confirmed: readonly Readonly<ImportedCourseCandidate>[] | null;
  validationMessage: string | null;
}

export type CourseConfirmationAction =
  | { type: "LOAD"; result: LocalImportResult }
  | {
      type: "UPDATE_FIELD";
      id: string;
      field: EditableCourseField;
      value: string;
    }
  | {
      type: "UPDATE_SOURCE";
      id: string;
      source: CourseImportSource;
    }
  | { type: "REMOVE_DRAFT"; id: string }
  | { type: "RESOLVE_WARNING"; id: string }
  | { type: "RESOLVE_ALL_WARNINGS" }
  | { type: "CONFIRM" }
  | { type: "RESET" };


function draftFromCandidate(
  candidate: Readonly<ImportedCourseCandidate>,
  index: number,
): CourseConfirmationDraft {
  return {
    id: `course-${index}`,
    source: candidate.source,
    courseName: candidate.courseName,
    courseCode: candidate.courseCode ?? "",
    credits: candidate.credits === undefined ? "" : String(candidate.credits),
    academicTerm: candidate.academicTerm ?? "",
    courseAttribute: candidate.courseAttribute ?? "",
    courseSystem: candidate.courseSystem ?? "",
    confidence: candidate.confidence,
    sourceReferences: candidate.sourceReferences,
  };
}


export function createConfirmationState(
  result?: LocalImportResult,
): CourseConfirmationState {
  const safe = result ? projectSafeResult(result) : undefined;
  return {
    drafts: safe?.candidates.map(draftFromCandidate) ?? [],
    warnings:
      safe?.warnings.map((warning, index) => ({
        id: `warning-${index}`,
        warning,
        resolved: false,
      })) ?? [],
    confirmed: null,
    validationMessage: null,
  };
}


function optionalText(value: string): string | undefined {
  return value.trim() || undefined;
}


function confirmedCandidate(
  draft: CourseConfirmationDraft,
): Readonly<ImportedCourseCandidate> | undefined {
  const courseName = draft.courseName.trim();
  if (!courseName) return undefined;
  const creditText = draft.credits.trim();
  const credits = creditText === "" ? undefined : Number(creditText);
  if (
    credits !== undefined &&
    (!/^\d+(?:\.\d+)?$/.test(creditText) || !Number.isFinite(credits) || credits > 30)
  ) {
    return undefined;
  }
  return projectSafeCandidate({
    source: draft.source,
    courseName,
    courseCode: optionalText(draft.courseCode),
    credits,
    academicTerm: optionalText(draft.academicTerm),
    courseAttribute: optionalText(draft.courseAttribute),
    courseSystem: optionalText(draft.courseSystem),
    confidence: draft.confidence,
    needsConfirmation: false,
    sourceReferences: draft.sourceReferences,
  });
}


function editDrafts(
  state: CourseConfirmationState,
  update: (draft: CourseConfirmationDraft) => CourseConfirmationDraft,
): CourseConfirmationState {
  return {
    ...state,
    drafts: state.drafts.map(update),
    confirmed: null,
    validationMessage: null,
  };
}


export function confirmationReducer(
  state: CourseConfirmationState,
  action: CourseConfirmationAction,
): CourseConfirmationState {
  switch (action.type) {
    case "LOAD":
      return createConfirmationState(action.result);
    case "UPDATE_FIELD":
      return editDrafts(state, (draft) =>
        draft.id === action.id ? { ...draft, [action.field]: action.value } : draft,
      );
    case "UPDATE_SOURCE":
      return editDrafts(state, (draft) =>
        draft.id === action.id ? { ...draft, source: action.source } : draft,
      );
    case "REMOVE_DRAFT":
      return {
        ...state,
        drafts: state.drafts.filter((draft) => draft.id !== action.id),
        confirmed: null,
        validationMessage: null,
      };
    case "RESOLVE_WARNING":
      return {
        ...state,
        warnings: state.warnings.map((warning) =>
          warning.id === action.id ? { ...warning, resolved: true } : warning,
        ),
        validationMessage: null,
      };
    case "RESOLVE_ALL_WARNINGS":
      return {
        ...state,
        warnings: state.warnings.map((warning) => ({ ...warning, resolved: true })),
        validationMessage: null,
      };
    case "CONFIRM": {
      if (state.warnings.some((warning) => !warning.resolved)) {
        return { ...state, validationMessage: "请先处理识别提醒" };
      }
      if (state.drafts.length === 0) {
        return { ...state, validationMessage: "请先导入课程记录" };
      }
      if (state.drafts.some((draft) => !draft.courseName.trim())) {
        return { ...state, validationMessage: "请补全课程名称" };
      }
      const confirmed = state.drafts.map(confirmedCandidate);
      if (confirmed.some((candidate) => candidate === undefined)) {
        return { ...state, validationMessage: "请检查课程学分" };
      }
      return {
        ...state,
        confirmed: Object.freeze(
          confirmed.filter(
            (candidate): candidate is Readonly<ImportedCourseCandidate> =>
              candidate !== undefined,
          ),
        ),
        validationMessage: null,
      };
    }
    case "RESET":
      return createConfirmationState();
  }
}
