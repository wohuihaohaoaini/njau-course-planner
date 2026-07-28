import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { PlannerLandingPage } from "./PlannerLandingPage";


afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("PlannerLandingPage", () => {
  test("presents the approved introduction without a side image", async () => {
    const user = userEvent.setup();
    const onStart = vi.fn();
    render(<PlannerLandingPage onStart={onStart} />);

    expect(screen.getByText("NJAU 辅助指南")).toBeVisible();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "南农选课辅助指南",
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        "帮你把培养方案、已修课程和当前选课状态放在一起，重点看自己需要选择的课程与学期建议。",
      ),
    ).toBeVisible();
    expect(
      screen.getByText(
        "本工具仅供规划参考，最终以学校培养方案和选课系统为准。",
      ),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "切换浅色或深色模式" }),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "反馈 / 报 Bug" }),
    ).toBeVisible();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "开始规划" }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });
});
