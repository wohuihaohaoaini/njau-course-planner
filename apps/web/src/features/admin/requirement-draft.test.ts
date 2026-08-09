import { expect, test } from "vitest";

import type { AdminCurriculumDraft } from "./contracts";
import {
  addRequirement,
  isRequirementReferenced,
  removeRequirement,
} from "./requirement-draft";


function draft(): AdminCurriculumDraft {
  return {
    metadata: {
      program_version_id: "ecology-2024",
      school: "南京农业大学",
      college: "资源与环境科学学院",
      major: "生态学",
      entry_year: 2024,
      revision: "2025.3",
      total_credits: 160,
      source_document_name: "生态学培养方案.docx",
      source_sha256: "a".repeat(64),
    },
    requirements: [
      {
        requirement_id: "ecology-2024.public-required",
        name: "公共必修课",
        minimum_credits: 60,
        minimum_courses: 0,
        recommendation_priority: 20,
        kind: "ORDINARY",
        counting_mode: "PRIMARY",
        included_in_scope: true,
        active_goals: [],
      },
      {
        requirement_id: "ecology-2024.professional-core",
        name: "专业核心课",
        minimum_credits: 17,
        minimum_courses: 0,
        recommendation_priority: 50,
        kind: "ADDITIONAL_TAG",
        counting_mode: "TAG",
        included_in_scope: false,
        active_goals: [],
      },
    ],
    courses: [
      {
        course_id: "course-1",
        course_code: null,
        name: "普通生态学Ⅰ",
        credits: 2,
        aliases: [],
        primary_requirement_id: "ecology-2024.public-required",
        tag_requirement_ids: ["ecology-2024.professional-core"],
        counts_toward_progress: true,
        recommended_term: 3,
        selection_mode: "AUTO_PRELOADED",
        source_section: ["专业核心课17学分"],
        source_row_number: 1,
      },
    ],
    parser_warnings: [],
  };
}

test("adds requirements with a stable unused identifier", () => {
  const first = addRequirement(draft());
  const second = addRequirement(first);

  expect(first.requirements.at(-1)).toMatchObject({
    requirement_id: "ecology-2024.custom-1",
    name: "新课程模块",
    counting_mode: "PRIMARY",
  });
  expect(second.requirements.at(-1)?.requirement_id).toBe(
    "ecology-2024.custom-2",
  );
});

test("removes only requirements that are not referenced by a course", () => {
  const original = draft();
  const withCustom = addRequirement(original);
  const customId = withCustom.requirements.at(-1)?.requirement_id ?? "";

  expect(isRequirementReferenced(withCustom, "ecology-2024.public-required")).toBe(true);
  expect(isRequirementReferenced(withCustom, "ecology-2024.professional-core")).toBe(true);
  expect(isRequirementReferenced(withCustom, customId)).toBe(false);
  expect(removeRequirement(withCustom, customId).requirements).toHaveLength(2);
  expect(
    removeRequirement(original, "ecology-2024.public-required"),
  ).toBe(original);
});
