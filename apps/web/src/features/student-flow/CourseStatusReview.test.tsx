import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ReviewedCourse } from "./contracts";
import { CourseStatusReview } from "./CourseStatusReview";


const courses: readonly ReviewedCourse[] = [
  {
    candidate: {
      source: "COMPLETED",
      courseName: "高置信度课程",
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
      source: "COMPLETED",
      courseName: "待确认课程",
      credits: 1.5,
      academicTerm: "2026-2027-1",
      courseAttribute: "选修",
      courseSystem: "学术研究类课程组",
      confidence: "MEDIUM",
      needsConfirmation: true,
      sourceReferences: [{ fileIndex: 1, rowIndex: 3 }],
    },
    status: "COMPLETED",
    selectionMode: "UNKNOWN",
  },
  {
    candidate: {
      source: "COMPLETED",
      courseName: "同优先级课程 A",
      credits: 1,
      academicTerm: "2026-2027-1",
      courseAttribute: "限选",
      courseSystem: "专业选修课",
      confidence: "LOW",
      needsConfirmation: false,
      sourceReferences: [{ fileIndex: 1, rowIndex: 4 }],
    },
    status: "COMPLETED",
    selectionMode: "UNKNOWN",
  },
  {
    candidate: {
      source: "COMPLETED",
      courseName: "同优先级课程 B",
      credits: 3,
      academicTerm: "2026-2027-2",
      courseAttribute: "选修",
      courseSystem: "公共选修课",
      confidence: "LOW",
      needsConfirmation: false,
      sourceReferences: [{ fileIndex: 1, rowIndex: 5 }],
    },
    status: "COMPLETED",
    selectionMode: "UNKNOWN",
  },
];


afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});


describe("course status review", () => {
  test("prioritizes attention courses before clean high-confidence courses", () => {
    render(<CourseStatusReview courses={courses} onBack={vi.fn()} onContinue={vi.fn()} />);

    expect(screen.getAllByLabelText("课程名称")[0]).toHaveValue("待确认课程");
  });

  test("provides the completed-course fields without grade or course-code controls", () => {
    render(<CourseStatusReview courses={courses} onBack={vi.fn()} onContinue={vi.fn()} />);

    for (const label of ["课程名称", "学分", "学期", "课程属性", "课程体系"]) {
      expect(screen.getAllByLabelText(label)).toHaveLength(4);
    }
    expect(screen.queryByText(/成绩|课程代码/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/成绩|课程代码/)).not.toBeInTheDocument();
  });

  test("continues with edited completed courses and their original source references", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(<CourseStatusReview courses={courses} onBack={vi.fn()} onContinue={onContinue} />);

    const [courseName, credits, academicTerm, courseAttribute, courseSystem] = [
      screen.getAllByLabelText("课程名称")[0],
      screen.getAllByLabelText("学分")[0],
      screen.getAllByLabelText("学期")[0],
      screen.getAllByLabelText("课程属性")[0],
      screen.getAllByLabelText("课程体系")[0],
    ];
    await user.clear(courseName);
    await user.type(courseName, "已修订课程");
    await user.clear(credits);
    await user.type(credits, "4");
    await user.clear(academicTerm);
    await user.type(academicTerm, "2027-2028-1");
    await user.clear(courseAttribute);
    await user.type(courseAttribute, "通识教育核心课");
    await user.clear(courseSystem);
    await user.type(courseSystem, "文学艺术");
    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(onContinue).toHaveBeenCalledOnce();
    expect(onContinue.mock.calls[0]?.[0]).toEqual(expect.arrayContaining([
      expect.objectContaining({
        candidate: expect.objectContaining({
          source: "COMPLETED",
          courseName: "已修订课程",
          credits: 4,
          academicTerm: "2027-2028-1",
          courseAttribute: "通识教育核心课",
          courseSystem: "文学艺术",
          sourceReferences: [{ fileIndex: 1, rowIndex: 3 }],
        }),
        status: "COMPLETED",
        selectionMode: "UNKNOWN",
      }),
    ]));
  });

  test("preserves the original order among equal-priority courses", () => {
    render(<CourseStatusReview courses={courses} onBack={vi.fn()} onContinue={vi.fn()} />);

    expect(screen.getAllByLabelText("课程名称").map((input) => input.getAttribute("value"))).toEqual([
      "待确认课程",
      "同优先级课程 A",
      "同优先级课程 B",
      "高置信度课程",
    ]);
  });
});
