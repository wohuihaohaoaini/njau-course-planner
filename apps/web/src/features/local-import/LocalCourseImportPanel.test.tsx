import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { LocalImportResult } from "./contracts";
import { LocalCourseImportPanel } from "./LocalCourseImportPanel";


const importedSelection: LocalImportResult = {
  candidates: [
    {
      source: "CURRENT_SELECTION",
      courseName: "植物生态学",
      credits: 2,
      academicTerm: "2026-2027-1",
      courseAttribute: "选修",
      courseSystem: "学术研究类课程组",
      confidence: "MEDIUM",
      needsConfirmation: true,
      sourceReferences: [{ fileIndex: 0, imageIndex: 0, rowIndex: 2 }],
    },
  ],
  warnings: [
    {
      code: "OCR_CONFIRMATION_REQUIRED",
      message: "截图识别内容需要逐项确认",
      sourceReference: { fileIndex: 0, imageIndex: 0, rowIndex: 2 },
    },
  ],
  sourceCount: 1,
};


afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});


describe("local course confirmation workspace", () => {
  test("renders embedded import without a nested main, retains privacy, and supports going back", async () => {
    const user = userEvent.setup();
    const onBack = vi.fn();
    const { container } = render(
      <LocalCourseImportPanel
        initialResult={importedSelection}
        variant="embedded"
        onBack={onBack}
      />,
    );

    expect(container.querySelector("main")).not.toBeInTheDocument();
    expect(container.firstElementChild).not.toHaveClass("min-h-screen");
    expect(
      screen.getByText("仅在当前浏览器标签页处理，不保存个人文件，不读取或分析成绩"),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("课程代码 1")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "返回上一步" }));

    expect(onBack).toHaveBeenCalledOnce();
  });

  test("uploads, edits and confirms entirely in memory", async () => {
    const user = userEvent.setup();
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const importFiles = vi.fn().mockResolvedValue(importedSelection);
    const onConfirm = vi.fn();

    const { container } = render(
      <LocalCourseImportPanel importFiles={importFiles} onConfirm={onConfirm} />,
    );

    expect(container.querySelector("main")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "本学期已选" }));
    await user.upload(
      screen.getByLabelText("选择课程文件"),
      [
        new File(["first"], "selection-1.png", { type: "image/png" }),
        new File(["second"], "selection-2.png", { type: "image/png" }),
      ],
    );

    const name = await screen.findByLabelText("课程名称 1");
    expect(importFiles).toHaveBeenCalledWith(
      [expect.any(File), expect.any(File)],
      expect.objectContaining({ source: "CURRENT_SELECTION" }),
    );
    await user.clear(name);
    await user.type(name, "植物生态学（已核对）");
    await user.selectOptions(screen.getByLabelText("记录类型 1"), "COMPLETED");
    await user.click(screen.getByRole("button", { name: "处理提醒 1" }));
    await user.click(screen.getByRole("button", { name: "确认课程记录" }));

    expect(onConfirm).toHaveBeenCalledWith([
      expect.objectContaining({
        source: "COMPLETED",
        courseName: "植物生态学（已核对）",
        needsConfirmation: false,
      }),
    ]);
    expect(await screen.findByText("已确认 1 门课程")).toBeInTheDocument();
    expect(request).not.toHaveBeenCalled();
    expect(storageWrite).not.toHaveBeenCalled();
  });

  test("clears imported records from the current page memory", async () => {
    const user = userEvent.setup();
    render(<LocalCourseImportPanel initialResult={importedSelection} />);

    expect(screen.getByDisplayValue("植物生态学")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "清空" }));

    expect(screen.queryByDisplayValue("植物生态学")).not.toBeInTheDocument();
    expect(screen.getByText("尚未导入课程记录")).toBeInTheDocument();
  });

  test("cancels an active local import when the workspace unmounts", async () => {
    const user = userEvent.setup();
    let activeSignal: AbortSignal | undefined;
    const importFiles = vi.fn((_: readonly File[], options: { signal?: AbortSignal }) => {
      activeSignal = options.signal;
      return new Promise<Readonly<LocalImportResult>>(() => undefined);
    });
    const view = render(<LocalCourseImportPanel importFiles={importFiles} />);

    await user.upload(
      screen.getByLabelText("选择课程文件"),
      new File(["content"], "selection.png", { type: "image/png" }),
    );
    await waitFor(() => expect(importFiles).toHaveBeenCalledOnce());
    view.unmount();

    expect(activeSignal?.aborted).toBe(true);
  });
});
