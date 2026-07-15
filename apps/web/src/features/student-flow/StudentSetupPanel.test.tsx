import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ProgramSummary } from "@/lib/api/client";

import { StudentSetupPanel } from "./StudentSetupPanel";


const programs: readonly ProgramSummary[] = [
  {
    id: "ecology-2024",
    college: "生命科学学院",
    major: "生态学",
    entry_year: 2024,
    revision: "2024版",
  },
];


afterEach(cleanup);


describe("student setup panel", () => {
  test("states the Phase 3 privacy boundary and formats program choices", () => {
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onContinue={vi.fn()}
        onRetryPrograms={vi.fn()}
      />,
    );

    expect(screen.getByText("无需提供账号或密码")).toBeInTheDocument();
    expect(screen.getByText("不读取或分析成绩")).toBeInTheDocument();
    expect(
      screen.getByText("Phase 3 中的课程记录仅保留在当前浏览器标签页"),
    ).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "生态学 · 2024级 · 2024版" })).toBeInTheDocument();
  });

  test("blocks continuation when transferred-major scope is not confirmed", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onContinue={onContinue}
        onRetryPrograms={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(
      screen.getByRole("alert", { name: "转专业后的培养方案匹配不在 V1 支持范围内" }),
    ).toBeInTheDocument();
    expect(onContinue).not.toHaveBeenCalled();
  });

  test("emits the selected valid profile", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onContinue={onContinue}
        onRetryPrograms={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    await user.click(screen.getByLabelText("未发生转专业"));
    await user.click(screen.getByRole("button", { name: "继续" }));

    expect(onContinue).toHaveBeenCalledWith({
      programVersionId: "ecology-2024",
      entryYear: 2024,
      currentAcademicYear: "2026-2027",
      currentTerm: 1,
      campus: "WEIGANG",
      goal: "NORMAL",
    });
  });

  test("offers retry only when program loading fails", () => {
    const onRetryPrograms = vi.fn();
    const { rerender } = render(
      <StudentSetupPanel
        programs={[]}
        loading={true}
        loadError={null}
        onContinue={vi.fn()}
        onRetryPrograms={onRetryPrograms}
      />,
    );

    expect(screen.queryByRole("button", { name: "重新加载培养方案" })).not.toBeInTheDocument();

    rerender(
      <StudentSetupPanel
        programs={[]}
        loading={false}
        loadError="培养方案列表加载失败"
        onContinue={vi.fn()}
        onRetryPrograms={onRetryPrograms}
      />,
    );

    expect(screen.getByRole("button", { name: "重新加载培养方案" })).toBeInTheDocument();
  });
});
