export type AdminRequirement = {
  requirement_id: string;
  name: string;
  minimum_credits: number | string;
  minimum_courses: number;
  recommendation_priority: number;
  kind:
    | "ORDINARY"
    | "GENERAL_EDUCATION"
    | "ADDITIONAL_TAG"
    | "MANUAL_CHECKLIST"
    | "PRACTICE_EXCLUDED";
  counting_mode: "PRIMARY" | "TAG";
  included_in_scope: boolean;
  active_goals: ("NORMAL" | "RECOMMENDATION_TRACK" | "UNDECIDED")[];
};

export type AdminCourse = {
  course_id: string;
  course_code: string | null;
  name: string;
  credits: number | string;
  aliases: string[];
  primary_requirement_id: string;
  tag_requirement_ids: string[];
  counts_toward_progress: boolean;
  recommended_term: number | null;
  selection_mode:
    | "AUTO_PRELOADED"
    | "SELF_SELECT"
    | "LOTTERY"
    | "ASSIGNED"
    | "UNKNOWN";
  source_section: string[];
  source_row_number: number | null;
};

export type AdminCurriculumDraft = {
  metadata: {
    program_version_id: string;
    school: string;
    college: string;
    major: string;
    entry_year: number;
    revision: string;
    total_credits: number | string;
    source_document_name: string;
    source_sha256: string;
  };
  requirements: AdminRequirement[];
  courses: AdminCourse[];
  parser_warnings: string[];
};

export type AdminValidationIssue = {
  severity: "BLOCKING" | "WARNING";
  code: string;
  message: string;
  target: string | null;
};

export type AdminValidationReport = {
  publishable: boolean;
  issues: AdminValidationIssue[];
};

export type DraftSummary = {
  id: string;
  status: "DRAFT" | "VALIDATED" | "PUBLISHED";
  program_version_id: string;
  major: string;
  entry_year: number;
  revision: string;
  course_count: number;
  updated_at: string;
};

export type DraftDetail = DraftSummary & {
  draft: AdminCurriculumDraft;
  validation: AdminValidationReport | null;
  published_program_version_id: string | null;
};

export type ImportMetadata = {
  programVersionId: string;
  school: string;
  college: string;
  major: string;
  entryYear: number;
  revision: string;
  totalCredits: number;
  sourceDocumentName: string;
};
