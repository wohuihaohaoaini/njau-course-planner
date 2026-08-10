import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test } from "vitest";

import { PlannerNavigation } from "./PlannerNavigation";


afterEach(() => {
  cleanup();
});

describe("PlannerNavigation", () => {
  test("labels the navigation and keeps the brand and current step visible", () => {
    render(<PlannerNavigation step="SETUP" />);

    expect(screen.getByRole("navigation")).toHaveAccessibleName();
    expect(screen.getByText("南农课程指南")).toBeVisible();
    expect(screen.getByText("NJAU COURSE PLANNER")).toBeVisible();
    expect(screen.getByText("设置")).toHaveAttribute("aria-current", "step");
  });

  test("opens the training-plan menu by click with stable controls and non-submitting items", async () => {
    const user = userEvent.setup();
    render(
      <form>
        <PlannerNavigation step="IMPORT" />
      </form>,
    );
    const trigger = screen.getByRole("button", { name: "培养方案" });

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveAttribute("aria-controls", "planner-navigation-training-menu");
    await user.click(trigger);

    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const panel = document.getElementById("planner-navigation-training-menu");
    expect(panel).toBeVisible();
    expect(panel).toHaveAttribute("data-align", "end");
    for (const label of ["方案导入", "课程体系", "毕业要求", "通识教育要求", "培养方案建议修读"]) {
      expect(within(panel as HTMLElement).getByText(label)).toBeVisible();
      expect(within(panel as HTMLElement).queryByRole("button", { name: label })).not.toBeInTheDocument();
    }
    for (const button of screen.getAllByRole("button")) {
      expect(button).toHaveAttribute("type", "button");
    }
  });

  test.each([
    ["click", async (user: ReturnType<typeof userEvent.setup>, trigger: HTMLElement) => {
      await user.click(trigger);
    }],
    ["touch", async (user: ReturnType<typeof userEvent.setup>, trigger: HTMLElement) => {
      await user.pointer({ keys: "[TouchA]", target: trigger });
    }],
  ])("toggles an open menu closed with repeated %s activation", async (_method, activate) => {
    const user = userEvent.setup();
    render(<PlannerNavigation step="IMPORT" />);
    const trigger = screen.getByRole("button", { name: "培养方案" });

    await activate(user, trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    await activate(user, trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById("planner-navigation-training-menu")).not.toBeInTheDocument();
  });

  test.each(["{Enter}", " "])("toggles an open focused menu with repeated %s activation", async (key) => {
    const user = userEvent.setup();
    render(<PlannerNavigation step="IMPORT" />);
    const trigger = screen.getByRole("button", { name: "培养方案" });

    act(() => trigger.focus());
    expect(trigger).toHaveAttribute("aria-expanded", "true");

    await user.keyboard(key);
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.keyboard(key);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });

  test("opens on focus and Escape closes the menu and restores trigger focus", async () => {
    const user = userEvent.setup();
    render(<PlannerNavigation step="REVIEW" />);
    const trigger = screen.getByRole("button", { name: "培养方案" });

    await user.tab();
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    trigger.focus();
    await user.keyboard("{Escape}");

    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  test("keeps only one dropdown open", async () => {
    const user = userEvent.setup();
    render(<PlannerNavigation step="ANALYZING" />);
    const trainingTrigger = screen.getByRole("button", { name: "培养方案" });
    const analysisTrigger = screen.getByRole("button", { name: "课程分析" });

    await user.click(trainingTrigger);
    await user.click(analysisTrigger);

    expect(trainingTrigger).toHaveAttribute("aria-expanded", "false");
    expect(analysisTrigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByText("方案导入")).not.toBeInTheDocument();
    for (const label of ["导入成绩截图", "统一检查课程", "生成选课建议", "公共课程目录", "专业选修课", "规则说明"]) {
      expect(screen.getByText(label)).toBeVisible();
    }
  });

  test("restores the focused menu after a different hovered menu is left", async () => {
    const user = userEvent.setup();
    render(<PlannerNavigation step="ANALYZING" />);
    const trainingTrigger = screen.getByRole("button", { name: "培养方案" });
    const analysisTrigger = screen.getByRole("button", { name: "课程分析" });

    act(() => trainingTrigger.focus());
    expect(trainingTrigger).toHaveAttribute("aria-expanded", "true");

    await user.hover(analysisTrigger);
    expect(trainingTrigger).toHaveAttribute("aria-expanded", "false");
    expect(analysisTrigger).toHaveAttribute("aria-expanded", "true");

    await user.unhover(analysisTrigger);
    expect(trainingTrigger).toHaveAttribute("aria-expanded", "true");
    expect(analysisTrigger).toHaveAttribute("aria-expanded", "false");
  });

  test("closes an open menu when focus or a click moves outside", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <PlannerNavigation step="RESULT" />
        <button type="button">导航外操作</button>
      </div>,
    );
    const trigger = screen.getByRole("button", { name: "课程分析" });
    const simpleItem = screen.getByRole("button", { name: "使用说明" });
    const outside = screen.getByRole("button", { name: "导航外操作" });

    await user.click(trigger);
    act(() => simpleItem.focus());
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    act(() => outside.focus());
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await user.click(trigger);
    await user.click(outside);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  test("exposes the browser-local processing affordance", () => {
    render(<PlannerNavigation step="SETUP" />);

    expect(screen.getByLabelText("课程数据仅在当前浏览器中处理")).toBeVisible();
  });

  test("opens and closes a real usage guide", async () => {
    const user = userEvent.setup();
    render(<PlannerNavigation step="SETUP" />);

    await user.click(screen.getByRole("button", { name: "使用说明" }));
    expect(screen.getByRole("dialog", { name: "使用说明" })).toBeVisible();
    expect(screen.getByText("选择培养方案和当前学期")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "关闭使用说明" }));
    expect(screen.queryByRole("dialog", { name: "使用说明" })).not.toBeInTheDocument();
  });
});
