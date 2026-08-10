import type { AdminCurriculumDraft, AdminRequirement } from "./contracts";


function nextRequirementId(draft: AdminCurriculumDraft): string {
  const prefix = `${draft.metadata.program_version_id}.custom-`;
  const usedIds = new Set(
    draft.requirements.map((requirement) => requirement.requirement_id),
  );
  let index = 1;
  while (usedIds.has(`${prefix}${index}`)) index += 1;
  return `${prefix}${index}`;
}

export function addRequirement(
  draft: AdminCurriculumDraft,
): AdminCurriculumDraft {
  const requirement: AdminRequirement = {
    requirement_id: nextRequirementId(draft),
    name: "新课程模块",
    minimum_credits: 0,
    minimum_courses: 0,
    recommendation_priority: 50,
    kind: "ORDINARY",
    counting_mode: "PRIMARY",
    included_in_scope: true,
    active_goals: [],
  };
  return {
    ...draft,
    requirements: [...draft.requirements, requirement],
  };
}

export function isRequirementReferenced(
  draft: AdminCurriculumDraft,
  requirementId: string,
): boolean {
  return draft.courses.some(
    (course) =>
      course.primary_requirement_id === requirementId
      || course.tag_requirement_ids.includes(requirementId),
  );
}

export function removeRequirement(
  draft: AdminCurriculumDraft,
  requirementId: string,
): AdminCurriculumDraft {
  if (isRequirementReferenced(draft, requirementId)) return draft;
  return {
    ...draft,
    requirements: draft.requirements.filter(
      (requirement) => requirement.requirement_id !== requirementId,
    ),
  };
}
