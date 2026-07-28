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
  test("offers Binjiang campus and emits it in the selected profile", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onBack={vi.fn()}
        onContinue={onContinue}
        onRetryPrograms={vi.fn()}
      />,
    );

    expect(screen.getByRole("option", { name: "滨江校区" })).toHaveValue("BINJIANG");
    await user.selectOptions(screen.getByLabelText("校区"), "BINJIANG");
    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    await user.click(screen.getByLabelText("未发生转专业"));
    await user.click(screen.getByRole("button", { name: "下一步" }));

    expect(onContinue).toHaveBeenCalledWith(expect.objectContaining({ campus: "BINJIANG" }));
  });

  test("states the privacy boundary and formats program choices", () => {
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onBack={vi.fn()}
        onContinue={vi.fn()}
        onRetryPrograms={vi.fn()}
      />,
    );

    expect(screen.getByText("无需提供账号或密码")).toBeInTheDocument();
    expect(screen.getByText("不读取或分析成绩")).toBeInTheDocument();
    expect(
      screen.getByText("本次使用期间，课程记录仅保留在当前浏览器标签页"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Phase 3|V1/)).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "生态学 · 2024级 · 2024版" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "课程关系" })).not.toBeInTheDocument();
    expect(screen.queryByText("读取培养方案中的课程要求")).not.toBeInTheDocument();
  });

  test("marks and focuses the program control when it is missing", async () => {
    const user = userEvent.setup();
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onBack={vi.fn()}
        onContinue={vi.fn()}
        onRetryPrograms={vi.fn()}
      />,
    );

    const program = screen.getByLabelText("培养方案");
    await user.click(screen.getByRole("button", { name: "下一步" }));

    const error = screen.getByRole("alert");
    expect(error).toHaveTextContent("请选择培养方案");
    expect(error).toHaveAttribute("id", "program-error");
    expect(program).toHaveAttribute("aria-invalid", "true");
    expect(program).toHaveAttribute("aria-describedby", expect.stringContaining("program-error"));
    expect(program).toHaveFocus();
  });

  test("marks and focuses the academic year when its format is invalid", async () => {
    const user = userEvent.setup();
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onBack={vi.fn()}
        onContinue={vi.fn()}
        onRetryPrograms={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    const academicYear = screen.getByLabelText("当前学年");
    await user.clear(academicYear);
    await user.type(academicYear, "2026-27");
    await user.click(screen.getByRole("button", { name: "下一步" }));

    expect(screen.getByText("请按 YYYY-YYYY 格式填写当前学年")).toHaveAttribute("id", "academic-year-error");
    expect(academicYear).toHaveAttribute("inputmode", "text");
    expect(academicYear).toHaveAttribute("aria-invalid", "true");
    expect(academicYear).toHaveAttribute("aria-describedby", "academic-year-error");
    expect(academicYear).toHaveFocus();
  });

  test("blocks continuation when transferred-major scope is not confirmed", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onBack={vi.fn()}
        onContinue={onContinue}
        onRetryPrograms={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    await user.click(screen.getByRole("button", { name: "下一步" }));

    expect(screen.getByRole("alert")).toHaveTextContent("当前版本暂不支持转专业后的方案匹配");
    const transferConfirmation = screen.getByLabelText("未发生转专业");
    expect(transferConfirmation).toBeRequired();
    expect(transferConfirmation).toHaveAttribute("aria-invalid", "true");
    expect(transferConfirmation).toHaveAttribute("aria-describedby", "transfer-error");
    expect(transferConfirmation).toHaveFocus();
    expect(onContinue).not.toHaveBeenCalled();
  });

  test("keeps radio choices visibly focusable", () => {
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onBack={vi.fn()}
        onContinue={vi.fn()}
        onRetryPrograms={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("第一学期").closest("label")).toHaveClass("focus-within:ring-2");
  });

  test("emits the selected valid profile", async () => {
    const user = userEvent.setup();
    const onContinue = vi.fn();
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onBack={vi.fn()}
        onContinue={onContinue}
        onRetryPrograms={vi.fn()}
      />,
    );

    await user.selectOptions(screen.getByLabelText("培养方案"), "ecology-2024");
    await user.click(screen.getByLabelText("未发生转专业"));
    await user.click(screen.getByRole("button", { name: "下一步" }));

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
        onBack={vi.fn()}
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
        onBack={vi.fn()}
        onContinue={vi.fn()}
        onRetryPrograms={onRetryPrograms}
      />,
    );

    expect(screen.getByRole("button", { name: "重新加载培养方案" })).toBeInTheDocument();

    rerender(
      <StudentSetupPanel
        programs={[]}
        loading={true}
        loadError="培养方案列表加载失败"
        onBack={vi.fn()}
        onContinue={vi.fn()}
        onRetryPrograms={onRetryPrograms}
      />,
    );

    expect(screen.queryByRole("button", { name: "重新加载培养方案" })).not.toBeInTheDocument();
  });

  test("prefills all profile fields from initialProfile", () => {
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        initialProfile={{
          programVersionId: "ecology-2024",
          entryYear: 2024,
          currentAcademicYear: "2025-2026",
          currentTerm: 2,
          campus: "PUKOU",
          goal: "UNDECIDED",
        }}
        onBack={vi.fn()}
        onContinue={vi.fn()}
        onRetryPrograms={vi.fn()}
      />,
    );

    expect(screen.getByLabelText("培养方案")).toHaveValue("ecology-2024");
    expect(screen.getByLabelText("当前学年")).toHaveValue("2025-2026");
    expect(screen.getByLabelText("第二学期")).toBeChecked();
    expect(screen.getByLabelText("校区")).toHaveValue("PUKOU");
    expect(screen.getByLabelText("尚未确定")).toBeChecked();
  });

  test("uses explicit previous and next navigation", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    render(
      <StudentSetupPanel
        programs={programs}
        loading={false}
        loadError={null}
        onBack={onBack}
        onContinue={vi.fn()}
        onRetryPrograms={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "上一步" }));

    expect(onBack).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "下一步" })).toHaveAttribute("type", "submit");
  });
});
