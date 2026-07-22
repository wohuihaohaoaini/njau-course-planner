import { describe, expect, test, vi } from "vitest";

import type { LocalImportResult } from "./contracts";
import {
  createLocalCourseImportSession,
  importLocalCourseFile,
  importLocalCourseFiles,
  type LocalFileImportDependencies,
} from "./import-local-file";


const emptyResult: Readonly<LocalImportResult> = Object.freeze({
  candidates: Object.freeze([]),
  warnings: Object.freeze([]),
  sourceCount: 1,
});

const xlsxBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const headerWarningResult: Readonly<LocalImportResult> = Object.freeze({
  candidates: Object.freeze([]),
  warnings: Object.freeze([{
    code: "OCR_COURSE_HEADERS_NOT_FOUND",
    message: "Course headers were not found.",
  }]),
  sourceCount: 1,
});

const recognizedCourseResult: Readonly<LocalImportResult> = Object.freeze({
  candidates: Object.freeze([{
    source: "COMPLETED" as const,
    courseName: "World History",
    confidence: "HIGH" as const,
    needsConfirmation: false,
    sourceReferences: Object.freeze([{ fileIndex: 0, imageIndex: 0 }]),
  }]),
  warnings: Object.freeze([]),
  sourceCount: 1,
});


function file(bytes: Uint8Array, name: string, type: string): File {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new File([buffer], name, { type });
}


describe("local personal file orchestration", () => {
  test("routes a verified spreadsheet and clears its releasable byte copy", async () => {
    let parserView: Uint8Array | undefined;
    const parseWorkbook = vi.fn((data: ArrayBuffer) => {
      parserView = new Uint8Array(data);
      return emptyResult;
    });
    const createOcrSession = vi.fn();

    const result = await importLocalCourseFile(
      file(
        xlsxBytes,
        "history.xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ),
      { source: "COMPLETED", fileIndex: 2 },
      { parseWorkbook, createOcrSession },
    );

    expect(result).toEqual(emptyResult);
    expect(parseWorkbook).toHaveBeenCalledWith(expect.any(ArrayBuffer), "COMPLETED", 2);
    expect(createOcrSession).not.toHaveBeenCalled();
    expect([...parserView!]).toEqual(Array(xlsxBytes.length).fill(0));
  });

  test("uses an object URL for a verified image and always releases the OCR session", async () => {
    const recognize = vi.fn().mockResolvedValue(emptyResult);
    const terminate = vi.fn().mockResolvedValue(undefined);
    const createOcrSession = vi.fn().mockResolvedValue({ recognize, terminate });
    const createObjectUrl = vi.fn().mockReturnValue("blob:local-image");
    const revokeObjectUrl = vi.fn();

    const result = await importLocalCourseFile(
      file(pngBytes, "selection.png", "image/png"),
      { source: "CURRENT_SELECTION", fileIndex: 4, imageIndex: 2 },
      { createOcrSession, createObjectUrl, revokeObjectUrl },
    );

    expect(result).toEqual(emptyResult);
    expect(recognize).toHaveBeenCalledWith(
      "blob:local-image",
      "CURRENT_SELECTION",
      4,
      2,
    );
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:local-image");
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("imports multiple screenshots through one OCR batch and releases every URL", async () => {
    const recognizeBatch = vi.fn().mockResolvedValue({ ...emptyResult, sourceCount: 2 });
    const terminate = vi.fn().mockResolvedValue(undefined);
    const createOcrSession = vi.fn().mockResolvedValue({ recognizeBatch, terminate });
    const createObjectUrl = vi
      .fn()
      .mockReturnValueOnce("blob:first-image")
      .mockReturnValueOnce("blob:second-image");
    const revokeObjectUrl = vi.fn();

    const result = await importLocalCourseFiles(
      [
        file(pngBytes, "selection-1.png", "image/png"),
        file(pngBytes, "selection-2.png", "image/png"),
      ],
      { source: "CURRENT_SELECTION", fileIndex: 4, imageIndex: 7 },
      { createOcrSession, createObjectUrl, revokeObjectUrl },
    );

    expect(result.sourceCount).toBe(2);
    expect(recognizeBatch).toHaveBeenCalledWith(
      [
        { image: "blob:first-image", fileIndex: 4, imageIndex: 7 },
        { image: "blob:second-image", fileIndex: 5, imageIndex: 8 },
      ],
      "CURRENT_SELECTION",
    );
    expect(revokeObjectUrl).toHaveBeenCalledTimes(2);
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("keeps a successful batch result when termination cleanup rejects", async () => {
    const terminate = vi.fn().mockRejectedValue(new Error("TERMINATE_FAILED"));

    await expect(
      importLocalCourseFiles(
        [file(pngBytes, "selection.png", "image/png")],
        { source: "CURRENT_SELECTION" },
        {
          createOcrSession: vi.fn().mockResolvedValue({
            recognizeBatch: vi.fn().mockResolvedValue(emptyResult),
            hasTrustedLayout: vi.fn(() => true),
            terminate,
          }),
          createObjectUrl: vi.fn().mockReturnValue("blob:successful-image"),
          revokeObjectUrl: vi.fn(),
        },
      ),
    ).resolves.toEqual(emptyResult);
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("keeps the abort error when termination cleanup rejects", async () => {
    let started!: () => void;
    const recognitionStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const terminate = vi.fn().mockRejectedValue(new Error("TERMINATE_FAILED"));
    const controller = new AbortController();
    const pending = importLocalCourseFiles(
      [file(pngBytes, "selection.png", "image/png")],
      { source: "CURRENT_SELECTION", signal: controller.signal },
      {
        createOcrSession: vi.fn().mockResolvedValue({
          recognizeBatch: vi.fn(() => {
            started();
            return new Promise<Readonly<LocalImportResult>>(() => undefined);
          }),
          hasTrustedLayout: vi.fn(() => true),
          terminate,
        }),
        createObjectUrl: vi.fn().mockReturnValue("blob:aborted-image"),
        revokeObjectUrl: vi.fn(),
      },
    );

    await recognitionStarted;
    controller.abort();

    await expect(pending).rejects.toMatchObject({ code: "IMPORT_ABORTED" });
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("keeps OCR alive across appends and advances file and image indexes", async () => {
    const recognizeBatch = vi.fn()
      .mockResolvedValueOnce(emptyResult)
      .mockResolvedValueOnce(emptyResult);
    const terminate = vi.fn().mockResolvedValue(undefined);
    const ocr = {
      recognize: vi.fn(),
      recognizeBatch,
      hasTrustedLayout: vi.fn(() => true),
      terminate,
    };
    const createOcrSession = vi.fn().mockResolvedValue(ocr);
    const createObjectUrl = vi
      .fn()
      .mockReturnValueOnce("blob:first-image")
      .mockReturnValueOnce("blob:second-image");
    const revokeObjectUrl = vi.fn();
    const session = createLocalCourseImportSession({
      parseWorkbook: vi.fn(() => emptyResult),
      createOcrSession,
      createObjectUrl,
      revokeObjectUrl,
    });

    await session.append([
      file(xlsxBytes, "history.xlsx", "application/octet-stream"),
      file(pngBytes, "selection-1.png", "image/png"),
    ]);
    await session.append([file(pngBytes, "selection-2.png", "image/png")]);

    expect(createOcrSession).toHaveBeenCalledOnce();
    expect(recognizeBatch).toHaveBeenNthCalledWith(1, [
      { image: "blob:first-image", fileIndex: 1, imageIndex: 0 },
    ], "COMPLETED");
    expect(recognizeBatch).toHaveBeenNthCalledWith(2, [
      { image: "blob:second-image", fileIndex: 2, imageIndex: 1 },
    ], "COMPLETED");
    expect(revokeObjectUrl).toHaveBeenCalledTimes(2);
    expect(terminate).not.toHaveBeenCalled();

    await session.terminate();
    await session.terminate();
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("requires headers for the first image page but recovers with a later valid page", async () => {
    const recognizeBatch = vi.fn()
      .mockResolvedValueOnce(headerWarningResult)
      .mockResolvedValueOnce(recognizedCourseResult);
    const hasTrustedLayout = vi.fn(() => false);
    const ocr = {
      recognize: vi.fn(),
      recognizeBatch,
      hasTrustedLayout,
      terminate: vi.fn().mockResolvedValue(undefined),
    };
    const session = createLocalCourseImportSession({
      createOcrSession: vi.fn().mockResolvedValue(ocr),
      createObjectUrl: vi
        .fn()
        .mockReturnValueOnce("blob:missing-header")
        .mockReturnValueOnce("blob:valid-header"),
      revokeObjectUrl: vi.fn(),
    });

    await expect(
      session.append([file(pngBytes, "missing-header.png", "image/png")]),
    ).rejects.toMatchObject({ code: "OCR_HEADER_REQUIRED" });
    expect(session.hasTrustedHeader()).toBe(false);
    expect(recognizeBatch).toHaveBeenLastCalledWith([
      { image: "blob:missing-header", fileIndex: 0, imageIndex: 0 },
    ], "COMPLETED");

    hasTrustedLayout.mockReturnValue(true);
    await expect(
      session.append([file(pngBytes, "valid-header.png", "image/png")]),
    ).resolves.toEqual(recognizedCourseResult);
    expect(recognizeBatch).toHaveBeenCalledTimes(2);
    expect(recognizeBatch).toHaveBeenLastCalledWith([
      { image: "blob:valid-header", fileIndex: 1, imageIndex: 1 },
    ], "COMPLETED");
    expect(session.hasTrustedHeader()).toBe(true);

    await session.terminate();
  });

  test("rejects later appends after the coordinator terminates", async () => {
    const session = createLocalCourseImportSession();

    await session.terminate();

    await expect(
      session.append([file(pngBytes, "selection.png", "image/png")]),
    ).rejects.toMatchObject({ code: "IMPORT_ABORTED" });
  });

  test("rejects a disguised file before invoking either parser", async () => {
    const parseWorkbook = vi.fn();
    const createOcrSession = vi.fn();

    await expect(
      importLocalCourseFile(
        file(pngBytes, "history.xlsx", "application/vnd.ms-excel"),
        { source: "COMPLETED" },
        { parseWorkbook, createOcrSession },
      ),
    ).rejects.toMatchObject({ code: "FILE_TYPE_MISMATCH" });
    expect(parseWorkbook).not.toHaveBeenCalled();
    expect(createOcrSession).not.toHaveBeenCalled();
  });

  test("clears spreadsheet bytes when the parser fails", async () => {
    let parserView: Uint8Array | undefined;
    const parseWorkbook = vi.fn((data: ArrayBuffer) => {
      parserView = new Uint8Array(data);
      throw new Error("PARSER_FAILED");
    });

    await expect(
      importLocalCourseFile(
        file(xlsxBytes, "history.xlsx", "application/octet-stream"),
        { source: "COMPLETED" },
        { parseWorkbook },
      ),
    ).rejects.toThrow("PARSER_FAILED");
    expect([...parserView!]).toEqual(Array(xlsxBytes.length).fill(0));
  });

  test("revokes the image URL and terminates OCR after a recognition failure", async () => {
    const recognize = vi.fn().mockRejectedValue(new Error("OCR_FAILED"));
    const terminate = vi.fn().mockResolvedValue(undefined);
    const revokeObjectUrl = vi.fn();

    await expect(
      importLocalCourseFile(
        file(pngBytes, "selection.png", "image/png"),
        { source: "CURRENT_SELECTION" },
        {
          createOcrSession: vi.fn().mockResolvedValue({ recognize, terminate }),
          createObjectUrl: vi.fn().mockReturnValue("blob:failed-image"),
          revokeObjectUrl,
        },
      ),
    ).rejects.toThrow("OCR_FAILED");
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:failed-image");
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("cancels an active OCR import and performs the same cleanup", async () => {
    let started!: () => void;
    const recognitionStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    const recognize = vi.fn(() => {
      started();
      return new Promise<Readonly<LocalImportResult>>(() => undefined);
    });
    const terminate = vi.fn().mockResolvedValue(undefined);
    const revokeObjectUrl = vi.fn();
    const controller = new AbortController();

    const pending = importLocalCourseFile(
      file(pngBytes, "selection.png", "image/png"),
      { source: "CURRENT_SELECTION", signal: controller.signal },
      {
        createOcrSession: vi.fn().mockResolvedValue({ recognize, terminate }),
        createObjectUrl: vi.fn().mockReturnValue("blob:cancelled-image"),
        revokeObjectUrl,
      },
    );
    await recognitionStarted;
    controller.abort();

    await expect(pending).rejects.toMatchObject({ code: "IMPORT_ABORTED" });
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:cancelled-image");
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("observes cancellation that occurs just before the listener is attached", async () => {
    const controller = new AbortController();
    const recognize = vi.fn(() => {
      controller.abort();
      return new Promise<Readonly<LocalImportResult>>(() => undefined);
    });
    const terminate = vi.fn().mockResolvedValue(undefined);
    const pending = importLocalCourseFile(
      file(pngBytes, "selection.png", "image/png"),
      { source: "CURRENT_SELECTION", signal: controller.signal },
      {
        createOcrSession: vi.fn().mockResolvedValue({ recognize, terminate }),
        createObjectUrl: vi.fn().mockReturnValue("blob:racing-image"),
        revokeObjectUrl: vi.fn(),
      },
    );

    const outcome = await Promise.race([
      pending.then(
        () => "resolved",
        (error: unknown) =>
          error && typeof error === "object" && "code" in error
            ? String(error.code)
            : "unexpected",
      ),
      new Promise<string>((resolve) => setTimeout(() => resolve("timed-out"), 40)),
    ]);

    expect(outcome).toBe("IMPORT_ABORTED");
    expect(terminate).toHaveBeenCalledOnce();
  });

  test("does not read a file when cancellation was already requested", async () => {
    const controller = new AbortController();
    controller.abort();
    const dependencies: Partial<LocalFileImportDependencies> = {
      parseWorkbook: vi.fn(),
      createOcrSession: vi.fn(),
    };

    await expect(
      importLocalCourseFile(
        file(xlsxBytes, "history.xlsx", "application/octet-stream"),
        { source: "COMPLETED", signal: controller.signal },
        dependencies,
      ),
    ).rejects.toMatchObject({ code: "IMPORT_ABORTED" });
    expect(dependencies.parseWorkbook).not.toHaveBeenCalled();
    expect(dependencies.createOcrSession).not.toHaveBeenCalled();
  });
});
