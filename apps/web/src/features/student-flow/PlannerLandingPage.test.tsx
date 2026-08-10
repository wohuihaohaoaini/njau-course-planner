import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import { PlannerLandingPage } from "./PlannerLandingPage";


const feedbackEmail = "duibuqiqinaide@gmail.com";
const successMessage = "邮箱已复制，可用于提交反馈或 Bug。";
const failureMessage = "无法自动复制，请选中邮箱后按 Ctrl+C。";

function installClipboard(writeText: ReturnType<typeof vi.fn>) {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText },
  });
}

function removeClipboard() {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: undefined,
  });
}

afterEach(() => {
  cleanup();
  vi.clearAllTimers();
  vi.useRealTimers();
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

  test("opens a feedback dialog without copying before explicit confirmation", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    installClipboard(writeText);
    render(<PlannerLandingPage onStart={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "反馈 / 报 Bug" }));

    expect(screen.getByRole("dialog", { name: "提交反馈或 Bug" })).toBeVisible();
    expect(screen.getByRole("textbox", { name: "反馈邮箱" })).toHaveValue(feedbackEmail);
    expect(screen.getByRole("link", { name: "打开邮箱应用" })).toHaveAttribute(
      "href",
      `mailto:${feedbackEmail}?subject=${encodeURIComponent("南农选课辅助指南反馈")}`,
    );
    expect(writeText).not.toHaveBeenCalled();
  });

  test("copies the feedback email from the dialog and replaces the toast timer", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    installClipboard(writeText);
    render(<PlannerLandingPage onStart={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "反馈 / 报 Bug" }));
    const copyButton = screen.getByRole("button", { name: "复制邮箱" });
    fireEvent.click(copyButton);

    await act(async () => {
      await Promise.resolve();
    });

    expect(writeText).toHaveBeenCalledWith(feedbackEmail);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent(successMessage);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    fireEvent.click(copyButton);
    await act(async () => {
      await Promise.resolve();
    });

    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(screen.getByRole("status")).toHaveTextContent(successMessage);

    act(() => {
      vi.advanceTimersByTime(1900);
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  test("shows a usable fallback when clipboard access fails", async () => {
    vi.useFakeTimers();
    installClipboard(vi.fn().mockRejectedValue(new Error("denied")));
    render(<PlannerLandingPage onStart={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "反馈 / 报 Bug" }));
    fireEvent.click(screen.getByRole("button", { name: "复制邮箱" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByRole("status")).toHaveTextContent(failureMessage);
    expect(screen.getByRole("textbox", { name: "反馈邮箱" })).toHaveValue(feedbackEmail);
  });

  test("closes the feedback dialog with its close button", async () => {
    const user = userEvent.setup();
    render(<PlannerLandingPage onStart={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: "反馈 / 报 Bug" }));
    await user.click(screen.getByRole("button", { name: "关闭反馈窗口" }));

    expect(screen.queryByRole("dialog", { name: "提交反馈或 Bug" })).not.toBeInTheDocument();
  });

  test("uses a legacy copy fallback when the Clipboard API is unavailable", async () => {
    vi.useFakeTimers();
    removeClipboard();
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: execCommand,
    });
    render(<PlannerLandingPage onStart={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "反馈 / 报 Bug" }));
    fireEvent.click(screen.getByRole("button", { name: "复制邮箱" }));
    await act(async () => {
      await Promise.resolve();
    });

    expect(execCommand).toHaveBeenCalledWith("copy");
    expect(screen.getByRole("status")).toHaveTextContent(successMessage);
    expect(document.querySelector("textarea")).not.toBeInTheDocument();
  });

  test("clears the pending toast timer when unmounted", async () => {
    vi.useFakeTimers();
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");
    installClipboard(vi.fn().mockResolvedValue(undefined));
    const { unmount } = render(<PlannerLandingPage onStart={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: "反馈 / 报 Bug" }));
    fireEvent.click(screen.getByRole("button", { name: "复制邮箱" }));
    await act(async () => {
      await Promise.resolve();
    });
    unmount();

    expect(clearTimeoutSpy).toHaveBeenCalled();
  });
});
