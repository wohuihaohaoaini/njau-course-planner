import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { AnalysisResponse, ProgramSummary } from "@/lib/api/client";

import type { ReviewedCourse, StudentProfile } from "./contracts";
import { AnalysisDashboard } from "./AnalysisDashboard";


const profile: StudentProfile = {
  programVersionId: "ecology-2024",
  entryYear: 2024,
  currentAcademicYear: "2026-2027",
  currentTerm: 1,
  campus: "WEIGANG",
  goal: "NORMAL",
};

const program: ProgramSummary = {
  id: "ecology-2024",
  college: "生命科学学院",
  major: "生态学",
  entry_year: 2024,
  revision: "2024版",
};

const courses: readonly ReviewedCourse[] = [
  {
    candidate: {
      source: "COMPLETED",
      courseName: "植物学",
      credits: 3,
      academicTerm: "2025-2026-2",
      confidence: "HIGH",
      needsConfirmation: false,
      sourceReferences: [{ fileIndex: 0, rowIndex: 1 }],
    },
    status: "COMPLETED",
    selectionMode: "UNKNOWN",
  },
  {
    candidate: {
      source: "CURRENT_SELECTION",
      courseName: "环境规划",
      credits: 2,
      academicTerm: "2026-2027-1",
      confidence: "MEDIUM",
      needsConfirmation: false,
      sourceReferences: [{ fileIndex: 0, rowIndex: 2 }],
    },
    status: "LOTTERY_PENDING",
    selectionMode: "LOTTERY",
  },
];

const evidence = {
  source_document: "生态学培养方案.pdf",
  source_version: "2024版",
  rule_id: "rule-ecology-1",
  explanation: "培养方案中的课程要求。",
};

const result: AnalysisResponse = {
  program_version_id: "ecology-2024",
  rule_version: "2024.1",
  progress: [
    {
      requirement_id: "major-core",
      name: "专业核心课程",
      required_credits: "10",
      required_courses: 4,
      completed_credits: "4",
      completed_courses: 2,
      stable_projected_credits: "2",
      stable_projected_courses: 1,
      lottery_projected_credits: "2",
      lottery_projected_courses: 1,
      missing_credits: "6",
      missing_courses: 2,
      remaining_after_stable_credits: "4",
      remaining_after_stable_courses: 1,
      remaining_if_lottery_wins_credits: "2",
      remaining_if_lottery_wins_courses: 0,
      confidence: "HIGH",
      evidence: [evidence],
    },
    {
      requirement_id: "general-education",
      name: "通识教育核心课",
      required_credits: "2",
      required_courses: 1,
      completed_credits: "0",
      completed_courses: 0,
      stable_projected_credits: "0",
      stable_projected_courses: 0,
      lottery_projected_credits: "2",
      lottery_projected_courses: 1,
      missing_credits: "2",
      missing_courses: 1,
      remaining_after_stable_credits: "2",
      remaining_after_stable_courses: 1,
      remaining_if_lottery_wins_credits: "0",
      remaining_if_lottery_wins_courses: 0,
      confidence: "NEEDS_CONFIRMATION",
      evidence: [{ ...evidence, rule_id: "rule-general-education" }],
    },
  ],
  recommendations: [
    {
      priority: 1,
      action: "CHECK_AUTO_PRELOADED",
      target_requirement_id: "major-core",
      target_course_id: "course-1",
      reason: "核对学校自动置入课程。",
      evidence: [{ ...evidence, rule_id: "recommendation-1" }],
    },
    {
      priority: 2,
      action: "SELECT_REQUIRED_COURSE",
      target_requirement_id: "major-core",
      target_course_id: "course-2",
      reason: "选择一门专业核心课程。",
      evidence: [{ ...evidence, rule_id: "recommendation-2" }],
    },
    {
      priority: 3,
      action: "WATCH_REQUIREMENT",
      target_requirement_id: "general-education",
      target_course_id: null,
      reason: "关注通识教育核心课要求。",
      evidence: [{ ...evidence, rule_id: "recommendation-3" }],
    },
    {
      priority: 4,
      action: "PREPARE_LOTTERY_BACKUP",
      target_requirement_id: "general-education",
      target_course_id: "course-3",
      reason: "准备通识教育核心课备选。",
      evidence: [{ ...evidence, rule_id: "recommendation-4" }],
    },
    {
      priority: 5,
      action: "DEFER_TO_LATER_TERM",
      target_requirement_id: "elective",
      target_course_id: null,
      reason: "以后关注专业选修课。",
      evidence: [{ ...evidence, rule_id: "recommendation-5" }],
    },
  ],
  unresolved_courses: [
    {
      record_id: "local-course-3",
      course_name: "跨学科专题",
      reason: "课程名称与培养方案条目暂未匹配。",
    },
  ],
};

function renderDashboard(response: AnalysisResponse = result, onRestart = vi.fn()) {
  return {
    onRestart,
    ...render(
      <AnalysisDashboard
        courses={courses}
        profile={profile}
        program={program}
        result={response}
        onRestart={onRestart}
      />,
    ),
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("analysis dashboard", () => {
  test("renders course study progress with separate completed, stable, lottery, and remaining values", () => {
    renderDashboard();

    expect(screen.getByRole("heading", { name: "课程修读进度" })).toBeInTheDocument();
    expect(screen.queryByText("毕业完成度")).not.toBeInTheDocument();
    expect(screen.getByText("生态学 · 2024级 · 2024版")).toBeInTheDocument();
    expect(screen.getByText("已核对课程 2 门")).toBeInTheDocument();

    const majorCore = screen.getByTestId("requirement-row-0");
    expect(within(majorCore).getByText("已完成")).toBeInTheDocument();
    expect(within(majorCore).getByText("稳定已选预计")).toBeInTheDocument();
    expect(within(majorCore).getByText("待中签预计")).toBeInTheDocument();
    expect(within(majorCore).getByText("仍需完成")).toBeInTheDocument();
    expect(within(majorCore).getByText("4 学分 · 2 门课程")).toBeInTheDocument();
    expect(within(majorCore).getAllByText("2 学分 · 1 门课程")).toHaveLength(2);
    expect(within(majorCore).getByRole("progressbar", { name: "专业核心课程已完成进度" })).toHaveAttribute("aria-valuenow", "40");
  });

  test("keeps the server recommendation order and maps every action family", () => {
    renderDashboard();

    const rows = screen.getAllByTestId("recommendation-row");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("核对学校自动置入课程。"),
      expect.stringContaining("选择一门专业核心课程。"),
      expect.stringContaining("关注通识教育核心课要求。"),
      expect.stringContaining("准备通识教育核心课备选。"),
      expect.stringContaining("以后关注专业选修课。"),
    ]);
    expect(within(rows[0]).getByText("只需核对")).toBeInTheDocument();
    expect(within(rows[1]).getByText("需要操作")).toBeInTheDocument();
    expect(within(rows[2]).getByText("需要操作")).toBeInTheDocument();
    expect(within(rows[3]).getByText("准备备选")).toBeInTheDocument();
    expect(within(rows[4]).getByText("以后关注")).toBeInTheDocument();
  });

  test("uses native details for progress and recommendation evidence", () => {
    renderDashboard();

    const details = screen.getAllByRole("group");
    expect(details).toHaveLength(7);
    expect(details.every((element) => element.tagName === "DETAILS")).toBe(true);
    expect(screen.getAllByText("生态学培养方案.pdf")).toHaveLength(7);
    expect(screen.getAllByText("2024版")).toHaveLength(7);
    expect(screen.getAllByText("培养方案中的课程要求。")).toHaveLength(7);
  });

  test("marks unresolved courses as pending confirmation and states the formal-review boundary", () => {
    renderDashboard();

    expect(screen.getByRole("heading", { name: "待确认" })).toBeInTheDocument();
    expect(screen.getByText("跨学科专题")).toBeInTheDocument();
    expect(screen.getByText("课程名称与培养方案条目暂未匹配。")).toBeInTheDocument();
    expect(screen.getByText("仅供课程规划参考，不替代学校正式毕业审核")).toBeInTheDocument();
    expect(screen.queryByText(/成绩|GPA|排名/)).not.toBeInTheDocument();
  });

  test("keeps zero and invalid decimal values visible while clamping the accessible percentage", () => {
    const unusualResult: AnalysisResponse = {
      ...result,
      progress: [
        {
          ...result.progress[0],
          requirement_id: "unusual-decimal",
          name: "异常学分要求",
          required_credits: "0",
          completed_credits: "Infinity",
          stable_projected_credits: "-1",
          lottery_projected_credits: "NaN",
          missing_credits: "15",
        },
        {
          ...result.progress[1],
          requirement_id: "over-complete",
          name: "超额课程要求",
          required_credits: "2",
          completed_credits: "5",
        },
      ],
    };

    renderDashboard(unusualResult);

    const unusual = screen.getByTestId("requirement-row-0");
    expect(within(unusual).getByText("要求 0 学分 · 4 门课程")).toBeInTheDocument();
    expect(within(unusual).getByText("Infinity 学分 · 2 门课程")).toBeInTheDocument();
    expect(within(unusual).getByRole("progressbar", { name: "异常学分要求已完成进度" })).toHaveAttribute("aria-valuenow", "0");
    expect(screen.getByRole("progressbar", { name: "超额课程要求已完成进度" })).toHaveAttribute("aria-valuenow", "100");
  });

  test("renders duplicate requirements in order without duplicate-key warnings and restarts on command", async () => {
    const user = userEvent.setup();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const duplicateResult: AnalysisResponse = {
      ...result,
      progress: [
        { ...result.progress[0], requirement_id: "same", name: "重复要求", completed_credits: "1" },
        { ...result.progress[0], requirement_id: "same", name: "重复要求", completed_credits: "2" },
      ],
      recommendations: [
        { ...result.recommendations[0], target_requirement_id: "same", reason: "第一条重复建议。" },
        { ...result.recommendations[0], target_requirement_id: "same", reason: "第二条重复建议。" },
      ],
    };
    const { onRestart } = renderDashboard(duplicateResult);

    expect([screen.getByTestId("requirement-row-0"), screen.getByTestId("requirement-row-1")].map((row) => row.textContent)).toEqual([
      expect.stringContaining("1 学分 · 2 门课程"),
      expect.stringContaining("2 学分 · 2 门课程"),
    ]);
    expect(screen.getAllByTestId("recommendation-row").map((row) => row.textContent)).toEqual([
      expect.stringContaining("第一条重复建议。"),
      expect.stringContaining("第二条重复建议。"),
    ]);
    expect(consoleError).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "重新开始" }));
    expect(onRestart).toHaveBeenCalledTimes(1);
  });
});
