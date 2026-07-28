import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { AnalysisResponse, OfferingCatalogResponse, ProgramSummary } from "@/lib/api/client";

import type { ReviewedCourse, StudentProfile } from "./contracts";
import { AnalysisDashboard } from "./AnalysisDashboard";


const profile: StudentProfile = {
  programVersionId: "ecology-2024",
  entryYear: 2024,
  currentAcademicYear: "2026-2027",
  currentTerm: 1,
  campus: "BINJIANG",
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
      kind: "ORDINARY",
      name: "专业核心课程",
      required_credits: "20",
      required_courses: 10,
      completed_credits: "4",
      completed_courses: 1,
      stable_projected_credits: "3",
      stable_projected_courses: 2,
      lottery_projected_credits: "2",
      lottery_projected_courses: 3,
      missing_credits: "16",
      missing_courses: 9,
      remaining_after_stable_credits: "13",
      remaining_after_stable_courses: 7,
      remaining_if_lottery_wins_credits: "11",
      remaining_if_lottery_wins_courses: 4,
      confidence: "HIGH",
      evidence: [evidence],
    },
    {
      requirement_id: "general-education",
      kind: "GENERAL_EDUCATION",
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

const availableOfferings: OfferingCatalogResponse = {
  academic_year: "2026-2027",
  term: 1,
  campus: "BINJIANG",
  status: "AVAILABLE",
  source_versions: ["2026-2027-1"],
  offerings: [],
};

const activeOfferingResult: AnalysisResponse = {
  ...result,
  progress: [{
    ...result.progress[0],
    requirement_id: "ecology.cultural-quality",
    name: "文化素质选修",
    remaining_after_stable_credits: "2",
    remaining_after_stable_courses: 0,
  }],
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
        offeringState={{ kind: "IDLE" }}
        onRestart={onRestart}
        onRetryOfferings={vi.fn()}
      />,
    ),
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("analysis dashboard", () => {
  test("renders the Binjiang campus label", () => {
    renderDashboard(undefined, vi.fn());

    expect(screen.getByText("滨江校区")).toBeInTheDocument();
  });

  test("renders course study progress with separate completed, stable, lottery, and remaining values", () => {
    renderDashboard();

    expect(screen.getByRole("heading", { name: "课程修读进度" })).toBeInTheDocument();
    expect(screen.queryByText("毕业完成度")).not.toBeInTheDocument();
    expect(screen.getByText("生态学 · 2024级 · 2024版")).toBeInTheDocument();
    expect(screen.getByText("已核对课程 2 门")).toBeInTheDocument();

    const majorCore = screen.getByTestId("requirement-row-0");
    for (const [label, value] of [
      ["已完成", "4 学分 · 1 门课程"],
      ["稳定已选预计", "3 学分 · 2 门课程"],
      ["待中签预计", "2 学分 · 3 门课程"],
      ["仍需完成", "16 学分 · 9 门课程"],
    ] as const) {
      const state = within(majorCore).getByText(label).parentElement;
      expect(state).not.toBeNull();
      expect(within(state as HTMLElement).getByText(value)).toBeInTheDocument();
    }
    expect(within(majorCore).getByText("稳定已选后仍需 13 学分 · 7 门课程；待中签成功后仍需 11 学分 · 4 门课程。")).toBeInTheDocument();
    expect(within(majorCore).getByRole("progressbar", { name: "专业核心课程已完成进度" })).toHaveAttribute("aria-valuenow", "20");
  });

  test("renders manual checklist requirements as never-automatic checklist rows", () => {
    renderDashboard({
      ...result,
      progress: [{
        ...result.progress[0],
        kind: "MANUAL_CHECKLIST",
        name: "人工材料核对",
        completed_credits: "20",
        required_credits: "20",
      }],
      recommendations: [],
    });

    const row = screen.getByTestId("requirement-row-0");
    expect(within(row).getByText("人工核对")).toBeInTheDocument();
    expect(within(row).getByText("此项需人工核对，系统不会自动完成。")).toBeInTheDocument();
    expect(within(row).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.getByText("当前没有需要新增处理的课程建议。")).toBeInTheDocument();
  });

  test("keeps retry focus through loading and moves it to the visible offering heading", async () => {
    const user = userEvent.setup();
    const onRetryOfferings = vi.fn();
    const view = render(
      <AnalysisDashboard
        courses={courses}
        offeringState={{ kind: "ERROR" }}
        onRestart={vi.fn()}
        onRetryOfferings={onRetryOfferings}
        profile={profile}
        program={program}
        result={activeOfferingResult}
      />,
    );
    const retryButton = screen.getByRole("button", { name: "重试开课目录" });

    retryButton.focus();
    await user.click(retryButton);
    view.rerender(
      <AnalysisDashboard
        courses={courses}
        offeringState={{ kind: "LOADING" }}
        onRestart={vi.fn()}
        onRetryOfferings={onRetryOfferings}
        profile={profile}
        program={program}
        result={activeOfferingResult}
      />,
    );

    expect(document.activeElement).toBe(retryButton);
    expect(retryButton).toBeDisabled();
    expect(retryButton).toHaveAccessibleName("正在加载开课目录");
    view.rerender(
      <AnalysisDashboard
        courses={courses}
        offeringState={{ kind: "READY", response: availableOfferings }}
        onRestart={vi.fn()}
        onRetryOfferings={onRetryOfferings}
        profile={profile}
        program={program}
        result={activeOfferingResult}
      />,
    );

    const offeringTitle = screen.getByRole("heading", { name: "本学期开课建议" });
    expect(document.activeElement).toBe(offeringTitle);
    expect(offeringTitle).toBeVisible();
  });

  test("moves retry focus to the visible dashboard heading when no offering group applies", async () => {
    const user = userEvent.setup();
    const onRetryOfferings = vi.fn();
    const view = render(
      <AnalysisDashboard
        courses={courses}
        offeringState={{ kind: "ERROR" }}
        onRestart={vi.fn()}
        onRetryOfferings={onRetryOfferings}
        profile={profile}
        program={program}
        result={result}
      />,
    );
    const retryButton = screen.getByRole("button", { name: "重试开课目录" });

    await user.click(retryButton);
    view.rerender(
      <AnalysisDashboard
        courses={courses}
        offeringState={{ kind: "LOADING" }}
        onRestart={vi.fn()}
        onRetryOfferings={onRetryOfferings}
        profile={profile}
        program={program}
        result={result}
      />,
    );
    view.rerender(
      <AnalysisDashboard
        courses={courses}
        offeringState={{ kind: "READY", response: availableOfferings }}
        onRestart={vi.fn()}
        onRetryOfferings={onRetryOfferings}
        profile={profile}
        program={program}
        result={result}
      />,
    );

    const dashboardTitle = screen.getByRole("heading", { name: "课程修读进度" });
    expect(document.activeElement).toBe(dashboardTitle);
    expect(dashboardTitle).toBeVisible();
    expect(screen.getByTestId("offering-ready-status")).toHaveAttribute("role", "status");
  });

  test("does not render an outer offering panel when ready data has no applicable groups", () => {
    render(
      <AnalysisDashboard
        courses={courses}
        offeringState={{ kind: "READY", response: availableOfferings }}
        onRestart={vi.fn()}
        onRetryOfferings={vi.fn()}
        profile={profile}
        program={program}
        result={result}
      />,
    );

    expect(screen.queryByRole("heading", { name: "本学期开课建议" })).not.toBeInTheDocument();
    expect(screen.getByTestId("offering-ready-status")).toHaveTextContent("当前没有适用于未完成要求的本学期开课建议。");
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
    expect(within(rows[0]).getByText("对应要求：专业核心课程")).toBeInTheDocument();
    expect(within(rows[2]).getByText("对应要求：通识教育核心课")).toBeInTheDocument();
    expect(within(rows[4]).getByText("对应要求：elective")).toBeInTheDocument();
    expect(within(rows[0]).queryByText("对应要求：major-core")).not.toBeInTheDocument();
  });

  test("uses native details for progress and recommendation evidence", () => {
    renderDashboard();

    const details = screen.getAllByRole("group");
    expect(details).toHaveLength(7);
    expect(details.every((element) => element.tagName === "DETAILS")).toBe(true);
    expect(screen.getAllByText("生态学培养方案.pdf")).toHaveLength(7);
    expect(screen.getAllByText("2024版")).toHaveLength(7);
    expect(screen.getAllByText("培养方案中的课程要求。")).toHaveLength(7);
    expect(screen.getByLabelText("查看第 1 项课程要求“专业核心课程”的依据").tagName).toBe("SUMMARY");
    expect(screen.getByLabelText("查看第 1 条建议“核对学校自动置入课程。”的依据").tagName).toBe("SUMMARY");
  });

  test("does not render empty evidence disclosures", () => {
    const noEvidenceResult: AnalysisResponse = {
      ...result,
      progress: [{ ...result.progress[0], evidence: [] }],
      recommendations: [{ ...result.recommendations[0], evidence: [] }],
    };
    const { container } = renderDashboard(noEvidenceResult);

    expect(container.querySelectorAll("details")).toHaveLength(0);
  });

  test("shows a non-conclusive empty state when no requirements are returned", () => {
    renderDashboard({ ...result, progress: [] });

    expect(screen.getByText("当前没有可显示的课程要求，请稍后重试或核对培养方案")).toBeInTheDocument();
    expect(screen.queryByTestId("requirement-row-0")).not.toBeInTheDocument();
  });

  test("marks unresolved courses as pending confirmation and states the formal-review boundary", () => {
    renderDashboard();

    expect(screen.getByRole("heading", { name: "待确认" })).toBeInTheDocument();
    expect(screen.getByText("跨学科专题")).toBeInTheDocument();
    expect(screen.getByText("课程名称与培养方案条目暂未匹配。")).toBeInTheDocument();
    expect(screen.getByText("仅供课程规划参考，不替代学校正式毕业审核")).toBeInTheDocument();
    expect(screen.queryByText(/成绩|GPA|排名/)).not.toBeInTheDocument();
  });

  test("keeps raw decimal strings visible while clamping every percentage to a finite range", () => {
    const percentageCases = [
      { label: "零要求", required: "0", completed: "5", expected: 0 },
      { label: "负已完成", required: "10", completed: "-2", expected: 0 },
      { label: "非数已完成", required: "10", completed: "NaN", expected: 0 },
      { label: "无限已完成", required: "10", completed: "Infinity", expected: 0 },
      { label: "非数要求", required: "NaN", completed: "5", expected: 0 },
      { label: "无限要求", required: "Infinity", completed: "5", expected: 0 },
      { label: "负要求", required: "-10", completed: "5", expected: 0 },
      { label: "超额完成", required: "2", completed: "5", expected: 100 },
      { label: "科学计数", required: "1e2", completed: "2.5e1", expected: 25 },
    ] as const;
    const unusualResult: AnalysisResponse = {
      ...result,
      progress: percentageCases.map(({ label, required, completed }, index) => ({
        ...result.progress[0],
        requirement_id: `percentage-${index}`,
        name: label,
        required_credits: required,
        completed_credits: completed,
      })),
    };

    renderDashboard(unusualResult);

    percentageCases.forEach(({ label, required, completed, expected }, index) => {
      const row = screen.getByTestId(`requirement-row-${index}`);
      expect(within(row).getByText(`要求 ${required} 学分 · 10 门课程`)).toBeInTheDocument();
      const completedState = within(row).getByText("已完成").parentElement;
      expect(completedState).not.toBeNull();
      expect(within(completedState as HTMLElement).getByText(`${completed} 学分 · 1 门课程`)).toBeInTheDocument();
      const progressbar = within(row).getByRole("progressbar", { name: `${label}已完成进度` });
      expect(progressbar).toHaveAttribute("aria-valuenow", String(expected));
      expect(Number(progressbar.getAttribute("aria-valuenow"))).toBeGreaterThanOrEqual(0);
      expect(Number(progressbar.getAttribute("aria-valuenow"))).toBeLessThanOrEqual(100);
    });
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
      expect.stringContaining("1 学分 · 1 门课程"),
      expect.stringContaining("2 学分 · 1 门课程"),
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
