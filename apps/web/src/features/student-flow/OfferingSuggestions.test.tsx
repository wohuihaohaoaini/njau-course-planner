import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test } from "vitest";

import type { AnalysisResponse, OfferingCatalogResponse, OfferingProfile } from "@/lib/api/client";

import { OfferingSuggestions } from "./OfferingSuggestions";

const evidence = {
  source_document: "培养方案.pdf",
  source_version: "2024",
  rule_id: "rule-1",
  explanation: "课程要求",
};

function progress(requirementId: string, remainingCredits = "2") {
  return {
    requirement_id: requirementId,
    name: requirementId,
    kind: "ORDINARY" as const,
    required_credits: "2",
    required_courses: 0,
    completed_credits: "0",
    completed_courses: 0,
    stable_projected_credits: "0",
    stable_projected_courses: 0,
    lottery_projected_credits: "0",
    lottery_projected_courses: 0,
    missing_credits: remainingCredits,
    missing_courses: 0,
    remaining_after_stable_credits: remainingCredits,
    remaining_after_stable_courses: 0,
    remaining_if_lottery_wins_credits: remainingCredits,
    remaining_if_lottery_wins_courses: 0,
    confidence: "HIGH" as const,
    evidence: [evidence],
  };
}

const result: AnalysisResponse = {
  program_version_id: "ecology-2024",
  rule_version: "2024.1",
  progress: [
    progress("ecology.cultural-quality"),
    progress("ecology.professor-open-research"),
    progress("ecology.other-major-recommended"),
  ],
  recommendations: [],
  unresolved_courses: [],
};

function offering(profile: OfferingProfile, index = 1, campus = "BINJIANG") {
  return {
    academic_year: "2025-2026",
    term: 1,
    profile,
    course_code: `CODE-${index}`,
    course_name: `课程 ${index}`,
    section_number: `${index}`,
    credits: "2",
    teacher: `教师 ${index}`,
    campus,
    category: null,
    source_document: "公开课程表.xlsx",
    source_version: "2025-2026-1",
  };
}

const available: OfferingCatalogResponse = {
  academic_year: "2025-2026",
  term: 1,
  campus: "BINJIANG",
  status: "AVAILABLE",
  source_versions: ["2025-2026-1"],
  offerings: [
    offering("CULTURAL_QUALITY_ELECTIVE", 1, "CAMPUS_UNSPECIFIED"),
    offering("PROFESSOR_OPEN_RESEARCH", 2),
    offering("OTHER_MAJOR_RECOMMENDED_ELECTIVE", 3),
  ],
};

afterEach(cleanup);

test("renders only active special-profile groups that remain missing after stable selections", () => {
  render(<OfferingSuggestions response={available} result={result} />);

  expect(screen.getByRole("heading", { name: "文化素质选修" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "教授开放研究" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "跨专业推荐选修" })).toBeVisible();
  expect(screen.getByText("校区未标注，请在选课系统确认")).toBeVisible();
  expect(screen.getAllByText("文化素质与跨专业课程可能需要抽签，请以中签结果为准。")).toHaveLength(2);
  expect(screen.getByText("教授开放研究课程需向开课教师确认，不保证可选。")).toBeVisible();
});

test("does not show a group when its matching requirement is inactive or complete after stable selections", () => {
  render(
    <OfferingSuggestions
      response={available}
      result={{ ...result, progress: [progress("ecology.cultural-quality", "0")] }}
    />,
  );

  expect(screen.queryByRole("heading", { name: "文化素质选修" })).not.toBeInTheDocument();
  expect(screen.queryByRole("heading", { name: "教授开放研究" })).not.toBeInTheDocument();
});

test("shows no reliable-current-term state without stale offerings when unavailable", () => {
  render(
    <OfferingSuggestions
      response={{ ...available, status: "UNAVAILABLE", offerings: [offering("CULTURAL_QUALITY_ELECTIVE")] }}
      result={result}
    />,
  );

  expect(screen.getByText("当前学期暂无已导入课程表")).toBeVisible();
  expect(screen.queryByText("课程 1")).not.toBeInTheDocument();
});

test("renders nothing for unavailable data when no special requirement remains active", () => {
  const { container } = render(
    <OfferingSuggestions
      response={{ ...available, status: "UNAVAILABLE", offerings: [] }}
      result={{ ...result, progress: [] }}
    />,
  );

  expect(container).toBeEmptyDOMElement();
});

test("uses student-facing campus labels and shows public source provenance", () => {
  render(
    <OfferingSuggestions
      response={{
        ...available,
        offerings: [
          offering("CULTURAL_QUALITY_ELECTIVE", 1, "WEIGANG"),
          offering("CULTURAL_QUALITY_ELECTIVE", 2, "CAMPUS_UNSPECIFIED"),
          offering("PROFESSOR_OPEN_RESEARCH", 3, "PUKOU"),
          offering("OTHER_MAJOR_RECOMMENDED_ELECTIVE", 4, "BINJIANG"),
        ],
      }}
      result={result}
    />,
  );

  expect(screen.getByText("校区：卫岗校区")).toBeVisible();
  expect(screen.getByText("校区：浦口校区")).toBeVisible();
  expect(screen.getByText("校区：滨江校区")).toBeVisible();
  expect(screen.getByText("校区未标注，请在选课系统确认")).toBeVisible();
  expect(screen.getAllByText("来源：公开课程表.xlsx")).toHaveLength(4);
});

test("shows a matching-empty state for available data instead of unavailable", () => {
  render(<OfferingSuggestions response={{ ...available, offerings: [] }} result={result} />);

  expect(screen.getAllByText("当前没有符合条件的开课课程")).toHaveLength(3);
  expect(screen.queryByText("当前学期暂无已导入课程表")).not.toBeInTheDocument();
});

test("filters and progressively reveals a deterministic number of offerings", async () => {
  const user = userEvent.setup();
  const manyOfferings: OfferingCatalogResponse = {
    ...available,
    offerings: Array.from({ length: 13 }, (_, index) => offering("CULTURAL_QUALITY_ELECTIVE", index + 1)),
  };
  render(
    <OfferingSuggestions
      response={manyOfferings}
      result={{ ...result, progress: [progress("ecology.cultural-quality")] }}
    />,
  );

  const group = screen.getByRole("region", { name: "文化素质选修课程建议" });
  expect(within(group).getAllByTestId("offering-row")).toHaveLength(12);
  await user.click(within(group).getByRole("button", { name: "显示更多课程" }));
  expect(within(group).getAllByTestId("offering-row")).toHaveLength(13);

  await user.type(screen.getByRole("searchbox", { name: "搜索课程建议" }), "课程 13");
  expect(within(group).getAllByTestId("offering-row")).toHaveLength(1);
  expect(within(group).getByText("课程 13")).toBeVisible();
});
