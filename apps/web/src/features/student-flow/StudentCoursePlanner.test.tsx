import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { AnalysisResponse, OfferingCatalogResponse, OfferingQuery, ProgramSummary } from "@/lib/api/client";
import type { ImportedCourseCandidate } from "@/features/local-import/contracts";
import type { ReviewedCourse } from "./contracts";

import {
  StudentCoursePlanner,
  type StudentCoursePlannerImportProps,
  type StudentCoursePlannerReviewProps,
} from "./StudentCoursePlanner";

type PlannerPropsWithReviewComponent = React.ComponentProps<typeof StudentCoursePlanner> & {
  ReviewComponent?: React.ComponentType<StudentCoursePlannerReviewProps>;
};


const programs: readonly ProgramSummary[] = [
  {
    id: "ecology-2024",
    college: "生命科学学院",
    major: "生态学",
    entry_year: 2024,
    revision: "2024版",
  },
];

const completedCourse: Readonly<ImportedCourseCandidate> = {
  source: "COMPLETED",
  courseName: "植物学",
  courseCode: "BOT1001",
  credits: 3,
  academicTerm: "2025-2026-2",
  confidence: "HIGH",
  needsConfirmation: false,
  sourceReferences: [{ fileIndex: 0, rowIndex: 2 }],
};

const lotteryCourse: Readonly<ImportedCourseCandidate> = {
  source: "CURRENT_SELECTION",
  courseName: "艺术鉴赏",
  credits: 2,
  academicTerm: "2026-2027-1",
  courseAttribute: "通识教育核心课",
  courseSystem: "文学艺术",
  confidence: "MEDIUM",
  needsConfirmation: false,
  sourceReferences: [{ fileIndex: 0, rowIndex: 3 }],
};

const result: AnalysisResponse = {
  program_version_id: "ecology-2024",
  rule_version: "2024.1",
  progress: [],
  recommendations: [],
  unresolved_courses: [],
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
    requirement_id: "ecology.cultural-quality",
    kind: "ORDINARY",
    name: "文化素质选修",
    required_credits: "2",
    required_courses: 0,
    completed_credits: "0",
    completed_courses: 0,
    stable_projected_credits: "0",
    stable_projected_courses: 0,
    lottery_projected_credits: "0",
    lottery_projected_courses: 0,
    missing_credits: "2",
    missing_courses: 0,
    remaining_after_stable_credits: "2",
    remaining_after_stable_courses: 0,
    remaining_if_lottery_wins_credits: "2",
    remaining_if_lottery_wins_courses: 0,
    confidence: "HIGH",
    evidence: [],
  }],
};

function offeringResponse(courseName: string): OfferingCatalogResponse {
  return {
    ...availableOfferings,
    offerings: [{
      academic_year: "2026-2027",
      term: 1,
      profile: "CULTURAL_QUALITY_ELECTIVE",
      course_code: courseName.toUpperCase(),
      course_name: courseName,
      section_number: "1",
      credits: "2",
      teacher: "测试教师",
      campus: "WEIGANG",
      category: null,
      source_document: "offerings.xlsx",
      source_version: "2026-2027-1",
    }],
  };
}

function FakeImport({ initialResult, onBack, onConfirm }: StudentCoursePlannerImportProps) {
  return (
    <section aria-label="测试导入">
      <h1 id="fake-import-title">导入课程</h1>
      <p>已恢复 {initialResult?.candidates.length ?? 0} 门确认课程</p>
      <p data-testid="source-count">{initialResult?.sourceCount ?? 0}</p>
      <button type="button" onClick={onBack}>返回设置</button>
      <button type="button" onClick={() => onConfirm([completedCourse, lotteryCourse])}>
        确认测试课程
      </button>
    </section>
  );
}

function createDeferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason?: unknown) => void = () => undefined;
  const promise = new Promise<T>((nextResolve, nextReject) => {
    resolve = nextResolve;
    reject = nextReject;
  });
  return { promise, reject, resolve };
}

function renderPlanner(
  options: Partial<PlannerPropsWithReviewComponent> = {},
) {
  const loadPrograms = options.loadPrograms ?? vi.fn().mockResolvedValue(programs);
  const analyze = options.analyze ?? vi.fn().mockResolvedValue(result);
  const loadOfferings = options.loadOfferings ?? vi.fn().mockResolvedValue(availableOfferings);
  return {
    analyze,
    loadOfferings,
    loadPrograms,
    ...render(
      <StudentCoursePlanner
        ImportComponent={FakeImport}
        analyze={analyze}
        loadOfferings={loadOfferings}
        loadPrograms={loadPrograms}
        {...(options as React.ComponentProps<typeof StudentCoursePlanner>)}
      />,
    ),
  };
}

async function startPlanner(user: ReturnType<typeof userEvent.setup>) {
  const startButton = screen.queryByRole("button", { name: "开始规划" });
  if (startButton) {
    await user.click(startButton);
  }
}

async function continueSetup(user: ReturnType<typeof userEvent.setup>) {
  await startPlanner(user);
  await screen.findByRole("option", { name: "生态学 · 2024级 · 2024版" });
  await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
  await user.click(screen.getByLabelText("未发生转专业"));
  await user.click(screen.getByRole("button", { name: "下一步" }));
  await screen.findByRole("button", { name: "确认测试课程" });
}

async function reachReview(user: ReturnType<typeof userEvent.setup>) {
  await continueSetup(user);
  await user.click(screen.getByRole("button", { name: "确认测试课程" }));
  await screen.findByRole("heading", { name: "确认课程状态" });
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});


describe("student course planner", () => {
  test("loads programs behind the introduction and enters the existing setup flow", async () => {
    const user = userEvent.setup();
    const { loadPrograms } = renderPlanner();

    expect(
      screen.getByRole("heading", { name: "南农选课辅助指南" }),
    ).toBeVisible();
    await waitFor(() => expect(loadPrograms).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("navigation", { name: "课程规划步骤" })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("main")).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "开始规划" }));
    await screen.findByRole("option", { name: "生态学 · 2024级 · 2024版" });

    expect(screen.getByRole("navigation", { name: "课程规划步骤" })).toBeInTheDocument();
    expect(screen.getByText("设置")).toHaveAttribute("aria-current", "step");
    expect(
      screen.queryByRole("heading", { name: "南农选课辅助指南" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("main")).toHaveLength(1);
  });

  test("advances valid setup into the import step", async () => {
    const user = userEvent.setup();
    renderPlanner();

    await continueSetup(user);

    expect(screen.getByText("导入")).toHaveAttribute("aria-current", "step");
    expect(document.activeElement).toHaveAttribute("id", "fake-import-title");
  });

  test("returns from setup to the introduction without submitting", async () => {
    const user = userEvent.setup();
    renderPlanner();

    await startPlanner(user);
    await user.click(screen.getByRole("button", { name: "上一步" }));

    expect(
      screen.getByRole("heading", { name: "南农选课辅助指南" }),
    ).toBeVisible();
    expect(screen.queryByRole("navigation", { name: "课程规划步骤" })).not.toBeInTheDocument();
  });

  test("uses confirmed candidates only and presents them as editable completed courses", async () => {
    const user = userEvent.setup();
    renderPlanner();

    await reachReview(user);

    expect(screen.getAllByLabelText("课程名称")[0]).toHaveValue("艺术鉴赏");
    expect(screen.getAllByLabelText("课程名称")[1]).toHaveValue("植物学");
    expect(document.activeElement).toHaveAttribute("id", "course-status-review-title");
  });

  test("builds the strict analysis request once and renders the result", async () => {
    const user = userEvent.setup();
    const analyze = vi.fn().mockResolvedValue(result);
    renderPlanner({ analyze });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));

    await screen.findByRole("heading", { name: "课程修读进度" });
    expect(document.activeElement).toHaveAttribute("id", "analysis-dashboard-title");
    expect(analyze).toHaveBeenCalledTimes(1);
    expect(analyze).toHaveBeenCalledWith({
      program_version_id: "ecology-2024",
      goal: "NORMAL",
      current_academic_year: "2026-2027",
      current_term: 1,
      limits: null,
      courses: [
        {
          record_id: "local-course-1",
          course_name: "植物学",
          credits: 3,
          academic_year: "2025-2026",
          term: 2,
          status: "COMPLETED",
          selection_mode: "UNKNOWN",
        },
        {
          record_id: "local-course-2",
          course_name: "艺术鉴赏",
          credits: 2,
          academic_year: "2026-2027",
          term: 1,
          status: "COMPLETED",
          selection_mode: "UNKNOWN",
          source_attribute: "通识教育核心课",
          source_system: "文学艺术",
        },
      ],
    });
  });

  test("loads offerings after successful analysis using the submitted term and campus only", async () => {
    const user = userEvent.setup();
    const loadOfferings = vi.fn().mockResolvedValue(availableOfferings);
    renderPlanner({ analyze: vi.fn().mockResolvedValue(activeOfferingResult), loadOfferings });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));

    await screen.findByRole("heading", { name: "课程修读进度" });
    await waitFor(() => expect(loadOfferings).toHaveBeenCalledTimes(1));
    expect(loadOfferings).toHaveBeenCalledWith({
      academicYear: "2026-2027",
      term: 1,
      campus: "WEIGANG",
    } satisfies OfferingQuery);
  });

  test("does not load offerings when analysis fails", async () => {
    const user = userEvent.setup();
    const loadOfferings = vi.fn().mockResolvedValue(availableOfferings);
    renderPlanner({ analyze: vi.fn().mockRejectedValue(new Error("analysis failed")), loadOfferings });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));

    await screen.findByRole("alert");
    expect(loadOfferings).not.toHaveBeenCalled();
  });

  test("preserves analysis results when offerings fail and retries only offerings", async () => {
    const user = userEvent.setup();
    const loadOfferings = vi.fn()
      .mockRejectedValueOnce(new Error("catalog failed"))
      .mockResolvedValueOnce(availableOfferings);
    const analyze = vi.fn().mockResolvedValue(result);
    renderPlanner({ analyze, loadOfferings });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));

    await screen.findByRole("heading", { name: "课程修读进度" });
    expect(await screen.findByTestId("offering-error")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "课程修读进度" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "重试开课目录" }));

    await waitFor(() => expect(loadOfferings).toHaveBeenCalledTimes(2));
    expect(analyze).toHaveBeenCalledTimes(1);
  });

  test("ignores a stale offering fulfillment after restart", async () => {
    const user = userEvent.setup();
    const firstOfferings = createDeferred<OfferingCatalogResponse>();
    const secondOfferings = createDeferred<OfferingCatalogResponse>();
    const loadOfferings = vi.fn()
      .mockImplementationOnce(() => firstOfferings.promise)
      .mockImplementationOnce(() => secondOfferings.promise);
    renderPlanner({ analyze: vi.fn().mockResolvedValue(activeOfferingResult), loadOfferings });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    await screen.findByTestId("offering-loading");
    await user.click(screen.getByRole("button", { name: "重新开始" }));

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    await screen.findByTestId("offering-loading");
    firstOfferings.resolve(offeringResponse("Stale offering"));
    await Promise.resolve();
    expect(screen.getByTestId("offering-loading")).toBeInTheDocument();
    expect(screen.queryByText("Stale offering")).not.toBeInTheDocument();

    secondOfferings.resolve(offeringResponse("Current offering"));
    await waitFor(() => expect(screen.queryByTestId("offering-loading")).not.toBeInTheDocument());
    expect(screen.queryByTestId("offering-error")).not.toBeInTheDocument();
    expect(screen.getByText("Current offering")).toBeInTheDocument();
    expect(screen.queryByText("Stale offering")).not.toBeInTheDocument();
  });

  test("ignores a stale offering fulfillment after unmount", async () => {
    const user = userEvent.setup();
    const offerings = createDeferred<OfferingCatalogResponse>();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const view = renderPlanner({ loadOfferings: vi.fn(() => offerings.promise) });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    await screen.findByTestId("offering-loading");
    view.unmount();
    offerings.resolve(availableOfferings);
    await Promise.resolve();

    expect(consoleError).not.toHaveBeenCalled();
  });

  test("ignores an older retry fulfillment after a newer retry completes", async () => {
    const user = userEvent.setup();
    const firstRetry = createDeferred<OfferingCatalogResponse>();
    const secondRetry = createDeferred<OfferingCatalogResponse>();
    const loadOfferings = vi.fn()
      .mockRejectedValueOnce(new Error("initial failure"))
      .mockImplementationOnce(() => firstRetry.promise)
      .mockImplementationOnce(() => secondRetry.promise);
    renderPlanner({ analyze: vi.fn().mockResolvedValue(activeOfferingResult), loadOfferings });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    const retry = await screen.findByRole("button", { name: "重试开课目录" });
    act(() => {
      retry.click();
      retry.click();
    });
    await waitFor(() => expect(loadOfferings).toHaveBeenCalledTimes(3));

    secondRetry.resolve(offeringResponse("Newest retry offering"));
    await screen.findByText("Newest retry offering");
    firstRetry.resolve(offeringResponse("Old retry offering"));
    await Promise.resolve();

    expect(screen.getByText("Newest retry offering")).toBeInTheDocument();
    expect(screen.queryByText("Old retry offering")).not.toBeInTheDocument();
    expect(screen.queryByTestId("offering-error")).not.toBeInTheDocument();
  });

  test("ignores an older retry rejection after a newer retry completes", async () => {
    const user = userEvent.setup();
    const firstRetry = createDeferred<OfferingCatalogResponse>();
    const secondRetry = createDeferred<OfferingCatalogResponse>();
    const loadOfferings = vi.fn()
      .mockRejectedValueOnce(new Error("initial failure"))
      .mockImplementationOnce(() => firstRetry.promise)
      .mockImplementationOnce(() => secondRetry.promise);
    renderPlanner({ analyze: vi.fn().mockResolvedValue(activeOfferingResult), loadOfferings });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    const retry = await screen.findByRole("button", { name: "重试开课目录" });
    act(() => {
      retry.click();
      retry.click();
    });
    await waitFor(() => expect(loadOfferings).toHaveBeenCalledTimes(3));

    secondRetry.resolve(offeringResponse("Newest retry offering"));
    await screen.findByText("Newest retry offering");
    firstRetry.reject(new Error("old retry failure"));
    await Promise.resolve();

    expect(screen.getByText("Newest retry offering")).toBeInTheDocument();
    expect(screen.queryByTestId("offering-error")).not.toBeInTheDocument();
  });

  test("keeps reviewed data and explains how to revise an invalid course mapping", async () => {
    const user = userEvent.setup();
    function InvalidImport(props: StudentCoursePlannerImportProps) {
      return <button type="button" onClick={() => props.onConfirm([{ ...completedCourse, academicTerm: "错误学期" }])}>确认无效课程</button>;
    }
    const analyze = vi.fn();
    renderPlanner({ ImportComponent: InvalidImport, analyze });

    await startPlanner(user);
    await screen.findByRole("option", { name: "生态学 · 2024级 · 2024版" });
    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    await user.click(screen.getByLabelText("未发生转专业"));
    await user.click(screen.getByRole("button", { name: "下一步" }));
    await screen.findByRole("button", { name: "确认无效课程" });
    await user.click(screen.getByRole("button", { name: "确认无效课程" }));
    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("课程“植物学”的学年学期格式有误");
    expect(screen.getByText("可返回导入步骤修改课程信息后再分析。")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "重试分析" })).not.toBeInTheDocument();
    expect(document.activeElement).toHaveAttribute("role", "alert");
    expect(screen.getAllByLabelText("课程名称").map((input) => (input as HTMLInputElement).value)).toContain("植物学");
    expect(analyze).not.toHaveBeenCalled();
  });

  test("keeps the exact missing-credit detail for an invalid course mapping", async () => {
    const user = userEvent.setup();
    function MissingCreditImport(props: StudentCoursePlannerImportProps) {
      return <button type="button" onClick={() => props.onConfirm([{ ...completedCourse, credits: undefined }])}>确认缺学分课程</button>;
    }
    renderPlanner({ ImportComponent: MissingCreditImport });

    await startPlanner(user);
    await screen.findByRole("option", { name: "生态学 · 2024级 · 2024版" });
    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    await user.click(screen.getByLabelText("未发生转专业"));
    await user.click(screen.getByRole("button", { name: "下一步" }));
    await screen.findByRole("button", { name: "确认缺学分课程" });
    await user.click(screen.getByRole("button", { name: "确认缺学分课程" }));
    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("课程“植物学”缺少有效学分");
    expect(screen.queryByRole("button", { name: "重试分析" })).not.toBeInTheDocument();
  });

  test("keeps in-memory data after an API failure and retries successfully", async () => {
    const user = userEvent.setup();
    const analyze = vi.fn().mockRejectedValueOnce(new Error("服务暂不可用")).mockResolvedValueOnce(result);
    renderPlanner({ analyze });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("课程规则分析失败");
    expect(screen.getAllByLabelText("课程名称").map((input) => (input as HTMLInputElement).value)).toContain("艺术鉴赏");
    expect(screen.getByRole("button", { name: "重试分析" })).toBeInTheDocument();
    expect(document.activeElement).toHaveAttribute("role", "alert");

    await user.click(screen.getByRole("button", { name: "重试分析" }));
    await screen.findByRole("heading", { name: "课程修读进度" });
    expect(analyze).toHaveBeenCalledTimes(2);
  });

  test("keeps retry focus when a background program reload fails during review", async () => {
    const user = userEvent.setup();
    const analyze = vi.fn().mockRejectedValue(new Error("服务暂不可用"));
    const firstLoad = vi.fn().mockResolvedValue(programs);
    const backgroundLoad = createDeferred<ProgramSummary[]>();
    const nextLoad = vi.fn(() => backgroundLoad.promise);
    const view = renderPlanner({ analyze, loadPrograms: firstLoad });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    const retryButton = await screen.findByRole("button", { name: "重试分析" });
    retryButton.focus();
    expect(document.activeElement).toBe(retryButton);

    view.rerender(<StudentCoursePlanner ImportComponent={FakeImport} analyze={analyze} loadPrograms={nextLoad} />);
    await waitFor(() => expect(nextLoad).toHaveBeenCalledTimes(1));
    await act(async () => {
      backgroundLoad.reject(new Error("后台加载失败"));
      try {
        await backgroundLoad.promise;
      } catch {
        // The planner owns this rejection and keeps the current review focus unchanged.
      }
    });

    expect(document.activeElement).toBe(retryButton);
  });

  test("returns to import with a reconstructable confirmed result and does not write browser storage", async () => {
    const user = userEvent.setup();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    renderPlanner();

    await reachReview(user);
    await user.click(screen.getAllByRole("button", { name: "返回上一步" })[0]);

    expect(await screen.findByText("已恢复 2 门确认课程")).toBeInTheDocument();
    expect(screen.getByTestId("source-count")).toHaveTextContent("1");
    expect(setItem).not.toHaveBeenCalled();
  });

  test("drops raw import artifacts and course code from the confirmed projection", async () => {
    const user = userEvent.setup();
    const rawCandidate = {
      ...completedCourse,
      file: new File(["课程"], "records.xlsx"),
      imageBitmap: { width: 1, height: 1 },
      workbookRows: [["课程"]],
      ocrWords: ["课程"],
      rejectedFields: { hidden: true },
    } as unknown as ImportedCourseCandidate;
    function RawImport({ initialResult, onConfirm }: StudentCoursePlannerImportProps) {
      const restoredCourse = initialResult?.candidates[0];
      const retainedArtifacts = ["courseCode", "file", "imageBitmap", "workbookRows", "ocrWords", "rejectedFields"]
        .filter((key) => key in (restoredCourse ?? {}))
        .join(",");
      return (
        <>
          <p data-testid="restored-course">{restoredCourse?.courseName ?? "尚未恢复"}</p>
          <p data-testid="retained-artifacts">{retainedArtifacts}</p>
          <button type="button" onClick={() => onConfirm([rawCandidate])}>确认原始课程</button>
        </>
      );
    }
    renderPlanner({ ImportComponent: RawImport });

    await startPlanner(user);
    await screen.findByRole("option", { name: "生态学 · 2024级 · 2024版" });
    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    await user.click(screen.getByLabelText("未发生转专业"));
    await user.click(screen.getByRole("button", { name: "下一步" }));
    await user.click(screen.getByRole("button", { name: "确认原始课程" }));
    await user.click(screen.getAllByRole("button", { name: "返回上一步" })[0]);

    expect(screen.getByTestId("restored-course")).toHaveTextContent("植物学");
    expect(screen.getByTestId("retained-artifacts")).toBeEmptyDOMElement();
  });

  test("restart clears personal in-memory state", async () => {
    const user = userEvent.setup();
    renderPlanner();

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    await screen.findByRole("heading", { name: "课程修读进度" });
    await user.click(screen.getByRole("button", { name: "重新开始" }));

    expect(await screen.findByRole("heading", { name: "设置本次选课分析" })).toBeInTheDocument();
    expect(screen.getByLabelText("培养方案")).toHaveValue("");
    expect(screen.queryByText("植物学")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "南农选课辅助指南" }),
    ).not.toBeInTheDocument();
  });

  test("ignores a stale analysis response after restart", async () => {
    const user = userEvent.setup();
    let resolveAnalysis: ((value: AnalysisResponse) => void) | undefined;
    const analyze = vi.fn().mockImplementation(
      () => new Promise<AnalysisResponse>((resolve) => { resolveAnalysis = resolve; }),
    );
    renderPlanner({ analyze });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    await screen.findByRole("status");
    await user.click(screen.getByRole("button", { name: "重新开始" }));
    resolveAnalysis?.(result);

    await waitFor(() => expect(screen.getByRole("heading", { name: "设置本次选课分析" })).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "课程修读进度" })).not.toBeInTheDocument();
  });

  test("retries a failed program load", async () => {
    const user = userEvent.setup();
    const loadPrograms = vi.fn().mockRejectedValueOnce(new Error("网络错误")).mockResolvedValueOnce(programs);
    renderPlanner({ loadPrograms });

    await startPlanner(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("培养方案加载失败，请重试");
    expect(document.activeElement).toHaveAttribute("role", "alert");
    await user.click(screen.getByRole("button", { name: "重新加载培养方案" }));
    await screen.findByRole("option", { name: "生态学 · 2024级 · 2024版" });
    expect(loadPrograms).toHaveBeenCalledTimes(2);
  });

  test("turns a synchronous analysis throw into the API retry state", async () => {
    const user = userEvent.setup();
    const analyze = vi.fn(() => {
      throw new Error("同步失败");
    });
    renderPlanner({ analyze });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("课程规则分析失败");
    expect(screen.getByRole("button", { name: "重试分析" })).toBeInTheDocument();
    expect(analyze).toHaveBeenCalledTimes(1);
  });

  test("locks synchronous duplicate review submissions to one analysis request", async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<AnalysisResponse>();
    const analyze = vi.fn(() => deferred.promise);
    function DoubleSubmitReview({ courses, onContinue }: StudentCoursePlannerReviewProps) {
      return (
        <section>
          <h1>同步确认课程状态</h1>
          <button type="button" onClick={() => { onContinue(courses); onContinue(courses); }}>
            同步提交两次
          </button>
        </section>
      );
    }
    renderPlanner({ analyze, ReviewComponent: DoubleSubmitReview });

    await continueSetup(user);
    await user.click(screen.getByRole("button", { name: "确认测试课程" }));
    await screen.findByRole("button", { name: "同步提交两次" });
    await user.click(screen.getByRole("button", { name: "同步提交两次" }));
    await waitFor(() => expect(analyze).toHaveBeenCalledTimes(1));

    deferred.resolve(result);
    await screen.findByRole("heading", { name: "课程修读进度" });
  });

  test("does not let an old analysis finally release a newer request lock", async () => {
    const user = userEvent.setup();
    const first = createDeferred<AnalysisResponse>();
    const second = createDeferred<AnalysisResponse>();
    const analyze = vi.fn()
      .mockImplementationOnce(() => first.promise)
      .mockImplementationOnce(() => second.promise);
    let latestSubmission: { courses: readonly ReviewedCourse[]; onContinue: (courses: readonly ReviewedCourse[]) => void } | null = null;
    function requireSubmission() {
      if (latestSubmission === null) throw new Error("受控复核尚未提供分析回调");
      return latestSubmission;
    }
    function CapturingReview({ courses, onContinue }: StudentCoursePlannerReviewProps) {
      useEffect(() => {
        latestSubmission = { courses, onContinue };
      }, [courses, onContinue]);
      return (
        <section>
          <h1>受控确认课程状态</h1>
          <button type="button" onClick={() => onContinue(courses)}>开始受控分析</button>
        </section>
      );
    }
    renderPlanner({ analyze, ReviewComponent: CapturingReview });

    await continueSetup(user);
    await user.click(screen.getByRole("button", { name: "确认测试课程" }));
    await screen.findByRole("button", { name: "开始受控分析" });
    await waitFor(() => expect(latestSubmission).not.toBeNull());
    const firstSubmission = requireSubmission();
    await user.click(screen.getByRole("button", { name: "开始受控分析" }));
    await screen.findByRole("status");
    await user.click(screen.getByRole("button", { name: "重新开始" }));

    await continueSetup(user);
    await user.click(screen.getByRole("button", { name: "确认测试课程" }));
    await screen.findByRole("button", { name: "开始受控分析" });
    await waitFor(() => expect(latestSubmission).not.toBe(firstSubmission));
    const secondSubmission = requireSubmission();
    await user.click(screen.getByRole("button", { name: "开始受控分析" }));
    await screen.findByRole("status");
    expect(analyze).toHaveBeenCalledTimes(2);

    await act(async () => {
      first.resolve(result);
      await first.promise;
    });
    act(() => {
      secondSubmission?.onContinue(secondSubmission.courses);
    });
    expect(analyze).toHaveBeenCalledTimes(2);

    await act(async () => {
      second.resolve(result);
      await second.promise;
    });
    await screen.findByRole("heading", { name: "课程修读进度" });
  });

  test("keeps an in-flight analysis valid when loadPrograms changes identity", async () => {
    const user = userEvent.setup();
    const analysis = createDeferred<AnalysisResponse>();
    const firstLoad = vi.fn().mockResolvedValue(programs);
    const nextLoad = vi.fn().mockResolvedValue(programs);
    const analyze = vi.fn(() => analysis.promise);
    const view = renderPlanner({ analyze, loadPrograms: firstLoad });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));
    await screen.findByRole("status");
    view.rerender(<StudentCoursePlanner ImportComponent={FakeImport} analyze={analyze} loadPrograms={nextLoad} />);
    analysis.resolve(result);

    expect(await screen.findByRole("heading", { name: "课程修读进度" })).toBeInTheDocument();
  });

  test("ignores a superseded program response after loadPrograms changes identity", async () => {
    const user = userEvent.setup();
    const first = createDeferred<ProgramSummary[]>();
    const oldPrograms: ProgramSummary[] = [{ ...programs[0], id: "old-program", major: "旧方案" }];
    const firstLoad = vi.fn(() => first.promise);
    const nextLoad = vi.fn().mockResolvedValue(programs);
    const analyze = vi.fn().mockResolvedValue(result);
    const view = renderPlanner({ analyze, loadPrograms: firstLoad });

    view.rerender(<StudentCoursePlanner ImportComponent={FakeImport} analyze={analyze} loadPrograms={nextLoad} />);
    await startPlanner(user);
    await screen.findByRole("option", { name: "生态学 · 2024级 · 2024版" });
    first.resolve([...oldPrograms]);
    await Promise.resolve();

    expect(screen.queryByRole("option", { name: "旧方案 · 2024级 · 2024版" })).not.toBeInTheDocument();
  });

  test("does not update or warn when a deferred program load resolves after unmount", async () => {
    const deferred = createDeferred<ProgramSummary[]>();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const view = renderPlanner({ loadPrograms: vi.fn(() => deferred.promise) });

    view.unmount();
    deferred.resolve([...programs]);
    await Promise.resolve();

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(consoleError).not.toHaveBeenCalled();
  });

  test("renders a recoverable result invariant fallback for a mismatched response", async () => {
    const user = userEvent.setup();
    const analyze = vi.fn().mockResolvedValue({ ...result, program_version_id: "another-program" });
    renderPlanner({ analyze });

    await reachReview(user);
    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("结果与当前培养方案不一致");
    expect(screen.getByRole("button", { name: "重新开始" })).toBeInTheDocument();
    expect(screen.getAllByRole("main")).toHaveLength(1);
  });
});
