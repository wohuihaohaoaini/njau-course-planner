import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ReviewedCourse } from "./contracts";
import { CourseStatusReview } from "./CourseStatusReview";


const courses: readonly ReviewedCourse[] = [
  {
    candidate: {
      source: "COMPLETED",
      courseName: "普通生态学 I",
      credits: 2,
      academicTerm: "2025-2026-2",
      courseAttribute: "必修",
      courseSystem: "专业核心课",
      confidence: "HIGH",
      needsConfirmation: false,
      sourceReferences: [{ fileIndex: 0, rowIndex: 2 }],
    },
    status: "COMPLETED",
    selectionMode: "UNKNOWN",
  },
  {
    candidate: {
      source: "CURRENT_SELECTION",
      courseName: "环境规划",
      credits: 1.5,
      academicTerm: "2026-2027-1",
      courseAttribute: "选修",
      courseSystem: "学术研究类课程组",
      confidence: "MEDIUM",
      needsConfirmation: false,
      sourceReferences: [{ fileIndex: 0, rowIndex: 3 }],
    },
    status: "LOTTERY_PENDING",
    selectionMode: "LOTTERY",
  },
  {
    candidate: {
      source: "CURRENT_SELECTION",
      courseName: "生态实习导论",
      credits: 1,
      academicTerm: "2026-2027-1",
      courseAttribute: "限选",
      courseSystem: "专业选修课",
      confidence: "HIGH",
      needsConfirmation: false,
      sourceReferences: [{ fileIndex: 0, rowIndex: 4 }],
    },
    status: "SELECTED_STABLE",
    selectionMode: "SELF_SELECT",
  },
];


afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});


describe("course status review", () => {
  test("separates completed courses and keeps their confirmed state independent from grades", () => {
    render(<CourseStatusReview courses={courses} onBack={vi.fn()} onContinue={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "已完成课程" })).toBeInTheDocument();
    expect(screen.getByText("已确认完成")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "本学期课程" })).toBeInTheDocument();
    expect(screen.queryByText(/成绩|GPA|排名/)).not.toBeInTheDocument();
  });

  test("maps every current-course choice to its required status and selection mode", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<CourseStatusReview courses={courses} onBack={vi.fn()} onContinue={onContinue} />);

    expect(screen.getAllByText("课程属性")).toHaveLength(3);
    expect(screen.getAllByText("课程体系")).toHaveLength(3);
    expect(screen.getByText("选修")).toBeInTheDocument();
    expect(screen.getByText("学术研究类课程组")).toBeInTheDocument();

    for (const [label, status, selectionMode] of [
      ["本轮稳定选中", "SELECTED_STABLE", "SELF_SELECT"],
      ["待抽签", "LOTTERY_PENDING", "LOTTERY"],
      ["学校自动置入", "AUTO_PRELOADED", "AUTO_PRELOADED"],
      ["正在修读", "IN_PROGRESS", "SELF_SELECT"],
    ] as const) {
      await user.click(screen.getByLabelText(`${label} 环境规划`));
      await user.click(screen.getByRole("button", { name: "继续" }));

      expect(onContinue).toHaveBeenLastCalledWith([
        courses[0],
        expect.objectContaining({ status, selectionMode }),
        courses[2],
      ]);
    }
  });

  test("preserves imported course order when continuing", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<CourseStatusReview courses={courses} onBack={vi.fn()} onContinue={onContinue} />);

    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(onContinue).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ candidate: expect.objectContaining({ courseName: "普通生态学 I" }) }),
        expect.objectContaining({ candidate: expect.objectContaining({ courseName: "环境规划" }) }),
        expect.objectContaining({ candidate: expect.objectContaining({ courseName: "生态实习导论" }) }),
      ]),
    );
    expect(onContinue.mock.calls[0]?.[0].map((course: ReviewedCourse) => course.candidate.courseName)).toEqual([
      "普通生态学 I",
      "环境规划",
      "生态实习导论",
    ]);
  });

  test("renders same-named completed courses without a duplicate-key error and preserves their order", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const sameNamedCompletedCourses: readonly ReviewedCourse[] = [
      courses[0],
      {
        ...courses[0],
        candidate: {
          ...courses[0].candidate,
          academicTerm: "2024-2025-1",
          credits: 3,
          sourceReferences: [{ fileIndex: 0, rowIndex: 1 }],
        },
      },
      courses[1],
    ];

    render(
      <CourseStatusReview
        courses={sameNamedCompletedCourses}
        onBack={vi.fn()}
        onContinue={onContinue}
      />,
    );

    expect(screen.getAllByRole("heading", { level: 3, name: "普通生态学 I" })).toHaveLength(2);
    expect(consoleError.mock.calls.flat().join(" ")).not.toContain("same key");

    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(onContinue.mock.calls[0]?.[0].map((course: ReviewedCourse) => course.candidate.academicTerm)).toEqual([
      "2025-2026-2",
      "2024-2025-1",
      "2026-2027-1",
    ]);
  });
});
