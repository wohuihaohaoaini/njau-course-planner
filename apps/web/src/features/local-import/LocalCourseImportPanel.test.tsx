import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, test, vi } from "vitest";

import type { ImportedCourseCandidate, LocalImportResult } from "./contracts";
import {
  LocalFileImportError,
  type LocalCourseImportSession,
} from "./import-local-file";
import { LocalCourseImportPanel } from "./LocalCourseImportPanel";


function candidate(
  courseName: string,
  fileIndex: number,
): ImportedCourseCandidate {
  return {
    source: "COMPLETED",
    courseName,
    credits: 2,
    confidence: "MEDIUM",
    needsConfirmation: true,
    sourceReferences: [{ fileIndex, imageIndex: fileIndex, rowIndex: 2 }],
  };
}


function result(
  courseName: string,
  fileIndex: number,
  warningMessage?: string,
): LocalImportResult {
  return {
    candidates: [candidate(courseName, fileIndex)],
    warnings: warningMessage ? [{ code: "OCR_CONFIRMATION_REQUIRED", message: warningMessage }] : [],
    sourceCount: 1,
  };
}


function session(
  append: LocalCourseImportSession["append"] = vi.fn(),
  hasTrustedHeader: LocalCourseImportSession["hasTrustedHeader"] = vi.fn(() => true),
): LocalCourseImportSession {
  return {
    append: vi.fn(append),
    hasTrustedHeader: vi.fn(hasTrustedHeader),
    terminate: vi.fn().mockResolvedValue(undefined),
  };
}


afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});


describe("local course import panel", () => {
  test("renders the aggregate workspace without source controls or per-course editors", () => {
    const initialResult: LocalImportResult = {
      candidates: [candidate("植物生态学", 0)],
      warnings: [{ code: "OCR_CONFIRMATION_REQUIRED", message: "截图识别内容需要逐项确认" }],
      sourceCount: 1,
    };

    const { container } = render(
      <LocalCourseImportPanel initialResult={initialResult} variant="embedded" />,
    );

    expect(container.querySelector("main")).not.toBeInTheDocument();
    expect(container.firstElementChild).not.toHaveClass("min-h-screen");
    expect(
      screen.getByText("仅在当前浏览器标签页处理，不保存个人文件，不读取或分析成绩"),
    ).toBeInTheDocument();
    expect(screen.queryByText("本学期已选")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("记录类型 1")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("课程名称 1")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("课程代码 1")).not.toBeInTheDocument();
    expect(screen.queryByText(/待处理提醒/)).not.toBeInTheDocument();
    expect(screen.queryByText("截图识别内容需要逐项确认")).not.toBeInTheDocument();
    expect(screen.getByText("截图/来源 1 个")).toBeInTheDocument();
    expect(screen.getByText("已识别课程 1 门")).toBeInTheDocument();
  });

  test("disables final confirmation before any courses are imported", () => {
    render(<LocalCourseImportPanel />);

    expect(
      screen.getByRole("button", { name: "完成导入，统一检查" }),
    ).toBeDisabled();
  });

  test("accumulates separate selections in one session and confirms them once", async () => {
    const user = userEvent.setup();
    const append = vi
      .fn<LocalCourseImportSession["append"]>()
      .mockResolvedValueOnce(result("植物生态学", 0, "需要核对第一张截图"))
      .mockResolvedValueOnce(result("线性代数", 1));
    const importSession = session(append);
    const createSession = vi.fn(() => importSession);
    const onConfirm = vi.fn();
    const request = vi.fn();
    vi.stubGlobal("fetch", request);
    const storageWrite = vi.spyOn(Storage.prototype, "setItem");
    const view = render(
      <LocalCourseImportPanel createSession={createSession} onConfirm={onConfirm} />,
    );
    const input = screen.getByLabelText("选择课程文件");

    expect(
      screen.getByText("可一次选择同一成绩表的多张连续截图；首张需包含完整表头"),
    ).toBeInTheDocument();
    expect(screen.getByText("添加成绩截图")).toBeInTheDocument();

    await user.upload(input, new File(["first"], "selection.png", { type: "image/png" }));
    await waitFor(() => expect(importSession.append).toHaveBeenCalledTimes(1));
    expect(input).toHaveValue("");
    expect(screen.getByText("继续添加成绩截图")).toBeInTheDocument();

    await user.upload(input, new File(["second"], "selection.png", { type: "image/png" }));

    await waitFor(() => expect(importSession.append).toHaveBeenCalledTimes(2));
    expect(createSession).toHaveBeenCalledOnce();
    expect(importSession.append).toHaveBeenNthCalledWith(
      1,
      [expect.any(File)],
      { signal: expect.any(AbortSignal) },
    );
    expect(importSession.append).toHaveBeenNthCalledWith(
      2,
      [expect.any(File)],
      { signal: expect.any(AbortSignal) },
    );
    expect(screen.getByText("截图/来源 2 个")).toBeInTheDocument();
    expect(screen.getByText("已识别课程 2 门")).toBeInTheDocument();
    expect(screen.getByText("表头已建立")).toBeInTheDocument();
    expect(screen.queryByText("需要核对第一张截图")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "完成导入，统一检查" }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onConfirm).toHaveBeenCalledWith([
      expect.objectContaining({ courseName: "植物生态学" }),
      expect.objectContaining({ courseName: "线性代数" }),
    ]);
    expect(importSession.terminate).toHaveBeenCalledOnce();
    view.unmount();
    expect(importSession.terminate).toHaveBeenCalledOnce();
    expect(request).not.toHaveBeenCalled();
    expect(storageWrite).not.toHaveBeenCalled();
  });

  test("clears the current session and creates a fresh one for the next selection", async () => {
    const user = userEvent.setup();
    const firstSession = session(vi.fn().mockResolvedValue(result("植物生态学", 0)));
    const secondSession = session(vi.fn().mockResolvedValue(result("线性代数", 0)));
    const createSession = vi
      .fn<() => LocalCourseImportSession>()
      .mockReturnValueOnce(firstSession)
      .mockReturnValueOnce(secondSession);
    render(<LocalCourseImportPanel createSession={createSession} />);
    const input = screen.getByLabelText("选择课程文件");

    await user.upload(input, new File(["first"], "selection.png", { type: "image/png" }));
    await screen.findByText("已识别课程 1 门");
    await user.click(screen.getByRole("button", { name: "清空重新导入" }));

    expect(firstSession.terminate).toHaveBeenCalledOnce();
    expect(screen.getByText("截图/来源 0 个")).toBeInTheDocument();
    expect(screen.getByText("已识别课程 0 门")).toBeInTheDocument();
    expect(screen.getByText("添加成绩截图")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "完成导入，统一检查" })).toBeDisabled();

    await user.upload(input, new File(["second"], "selection.png", { type: "image/png" }));

    await waitFor(() => expect(secondSession.append).toHaveBeenCalledOnce());
    expect(createSession).toHaveBeenCalledTimes(2);
    expect(screen.getByText("线性代数")).toBeInTheDocument();
  });

  test("ends a cancelled session and retries with a fresh coordinator", async () => {
    const user = userEvent.setup();
    let activeSignal: AbortSignal | undefined;
    const firstAppend = vi
      .fn<LocalCourseImportSession["append"]>()
      .mockResolvedValueOnce(result("植物生态学", 0))
      .mockImplementationOnce((_, options) => {
        activeSignal = options?.signal;
        return new Promise((_, reject) => {
          options?.signal?.addEventListener(
            "abort",
            () => reject(new LocalFileImportError("IMPORT_ABORTED")),
            { once: true },
          );
        });
      });
    const firstSession = session(firstAppend);
    const secondSession = session(vi.fn().mockResolvedValue(result("线性代数", 0)));
    const createSession = vi
      .fn<() => LocalCourseImportSession>()
      .mockReturnValueOnce(firstSession)
      .mockReturnValueOnce(secondSession);
    render(<LocalCourseImportPanel createSession={createSession} />);
    const input = screen.getByLabelText("选择课程文件");

    await user.upload(input, new File(["first"], "selection-1.png", { type: "image/png" }));
    await screen.findByText("植物生态学");
    await user.upload(input, new File(["second"], "selection-2.png", { type: "image/png" }));
    await waitFor(() => expect(activeSignal).toBeDefined());
    await user.click(screen.getByRole("button", { name: "取消" }));

    expect(activeSignal?.aborted).toBe(true);
    await waitFor(() => expect(firstSession.terminate).toHaveBeenCalledOnce());
    expect(screen.getByText("植物生态学")).toBeInTheDocument();
    expect(screen.getByText("已识别课程 1 门")).toBeInTheDocument();
    expect(screen.getByText("继续添加成绩截图")).toBeInTheDocument();

    await user.upload(input, new File(["retry"], "selection-2.png", { type: "image/png" }));

    await screen.findByText("线性代数");
    expect(createSession).toHaveBeenCalledTimes(2);
    expect(firstSession.append).toHaveBeenCalledTimes(2);
    expect(secondSession.append).toHaveBeenCalledOnce();
    expect(screen.getByText("已识别课程 2 门")).toBeInTheDocument();
  });

  test("waits for one shared termination before handling repeated back requests", async () => {
    const user = userEvent.setup();
    let resolveTermination: (() => void) | undefined;
    const importSession = session(vi.fn().mockResolvedValue(result("植物生态学", 0)));
    vi.mocked(importSession.terminate).mockImplementation(() => {
      return new Promise((resolve) => {
        resolveTermination = resolve;
      });
    });
    const onBack = vi.fn();
    render(
      <LocalCourseImportPanel createSession={() => importSession} onBack={onBack} />,
    );

    await user.upload(
      screen.getByLabelText("选择课程文件"),
      new File(["content"], "selection.png", { type: "image/png" }),
    );
    await screen.findByText("已识别课程 1 门");
    const back = screen.getByRole("button", { name: "返回上一步" });
    await user.click(back);
    await user.click(back);

    expect(importSession.terminate).toHaveBeenCalledOnce();
    expect(onBack).not.toHaveBeenCalled();
    await act(async () => resolveTermination?.());
    await waitFor(() => expect(onBack).toHaveBeenCalledOnce());
    expect(importSession.terminate).toHaveBeenCalledOnce();
  });

  test("aborts and terminates without updating state after an in-flight unmount", async () => {
    const user = userEvent.setup();
    let activeSignal: AbortSignal | undefined;
    let resolveAppend: ((value: Readonly<LocalImportResult>) => void) | undefined;
    const append = vi.fn<LocalCourseImportSession["append"]>((_, options) => {
      activeSignal = options?.signal;
      return new Promise((resolve) => {
        resolveAppend = resolve;
      });
    });
    const importSession = session(append);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const view = render(<LocalCourseImportPanel createSession={() => importSession} />);

    await user.upload(
      screen.getByLabelText("选择课程文件"),
      new File(["content"], "selection.png", { type: "image/png" }),
    );
    await waitFor(() => expect(importSession.append).toHaveBeenCalledOnce());
    view.unmount();

    expect(activeSignal?.aborted).toBe(true);
    expect(importSession.terminate).toHaveBeenCalledOnce();
    await act(async () => resolveAppend?.(result("植物生态学", 0)));
    expect(consoleError).not.toHaveBeenCalled();
    expect(importSession.terminate).toHaveBeenCalledOnce();
  });

  test("keeps the coordinator after a missing-header error and accepts a later selection", async () => {
    const user = userEvent.setup();
    const append = vi
      .fn<LocalCourseImportSession["append"]>()
      .mockRejectedValueOnce(new LocalFileImportError("OCR_HEADER_REQUIRED"))
      .mockResolvedValueOnce(result("植物生态学", 0));
    const importSession = session(append, vi.fn(() => append.mock.calls.length > 1));
    const createSession = vi.fn(() => importSession);
    render(<LocalCourseImportPanel createSession={createSession} />);
    const input = screen.getByLabelText("选择课程文件");
    const file = new File(["content"], "selection.png", { type: "image/png" });

    await user.upload(input, file);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "请先上传包含完整表头的成绩截图",
    );
    expect(input).toHaveValue("");

    await user.upload(input, file);

    await screen.findByText("植物生态学");
    expect(importSession.append).toHaveBeenCalledTimes(2);
    expect(createSession).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
