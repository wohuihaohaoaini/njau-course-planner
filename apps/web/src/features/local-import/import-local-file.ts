import type { CourseImportSource, LocalImportResult } from "./contracts";
import { mergeLocalImportResults } from "./merge-results";
import { createCourseOcrSession, type CourseOcrSession } from "./ocr-worker";
import { projectSafeResult } from "./privacy";
import { parseCourseWorkbook } from "./spreadsheet";


type LocalFileKind = "xlsx" | "xls" | "png" | "jpeg";

export type LocalFileImportErrorCode =
  | "EMPTY_FILE"
  | "FILE_TOO_LARGE"
  | "UNSUPPORTED_FILE_TYPE"
  | "FILE_TYPE_MISMATCH"
  | "IMPORT_ABORTED"
  | "OCR_HEADER_REQUIRED";

export class LocalFileImportError extends Error {
  constructor(public readonly code: LocalFileImportErrorCode) {
    super(code);
    this.name = "LocalFileImportError";
  }
}

export interface LocalFileImportOptions {
  source: CourseImportSource;
  fileIndex?: number;
  imageIndex?: number;
  signal?: AbortSignal;
}

export interface LocalFileImportDependencies {
  parseWorkbook(
    data: ArrayBuffer,
    source: CourseImportSource,
    fileIndex?: number,
  ): Readonly<LocalImportResult>;
  createOcrSession(): Promise<CourseOcrSession>;
  createObjectUrl(image: Blob): string;
  revokeObjectUrl(url: string): void;
}

export interface LocalCourseImportSession {
  append(
    files: readonly File[],
    options?: { signal?: AbortSignal },
  ): Promise<Readonly<LocalImportResult>>;
  hasTrustedHeader(): boolean;
  terminate(): Promise<void>;
}

const maximumFileBytes = 15 * 1024 * 1024;
const extensionKinds: Readonly<Record<string, LocalFileKind>> = Object.freeze({
  xlsx: "xlsx",
  xls: "xls",
  png: "png",
  jpg: "jpeg",
  jpeg: "jpeg",
});
const acceptedMimeTypes: Readonly<Record<LocalFileKind, ReadonlySet<string>>> = {
  xlsx: new Set([
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/zip",
    "application/octet-stream",
  ]),
  xls: new Set(["application/vnd.ms-excel", "application/octet-stream"]),
  png: new Set(["image/png", "application/octet-stream"]),
  jpeg: new Set(["image/jpeg", "image/jpg", "application/octet-stream"]),
};

const defaultDependencies: LocalFileImportDependencies = {
  parseWorkbook: parseCourseWorkbook,
  createOcrSession: createCourseOcrSession,
  createObjectUrl: (image) => URL.createObjectURL(image),
  revokeObjectUrl: (url) => URL.revokeObjectURL(url),
};


function failIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new LocalFileImportError("IMPORT_ABORTED");
}


function extensionKind(name: string): LocalFileKind {
  const extension = name.trim().toLowerCase().split(".").pop() ?? "";
  const kind = extensionKinds[extension];
  if (!kind) throw new LocalFileImportError("UNSUPPORTED_FILE_TYPE");
  return kind;
}


function hasPrefix(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value);
}


function signatureKind(bytes: Uint8Array): LocalFileKind | undefined {
  if (hasPrefix(bytes, [0x50, 0x4b, 0x03, 0x04])) return "xlsx";
  if (hasPrefix(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "xls";
  if (hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (hasPrefix(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  return undefined;
}


async function validatedKind(file: File, signal: AbortSignal | undefined): Promise<LocalFileKind> {
  failIfAborted(signal);
  if (file.size === 0) throw new LocalFileImportError("EMPTY_FILE");
  if (file.size > maximumFileBytes) throw new LocalFileImportError("FILE_TOO_LARGE");
  const expected = extensionKind(file.name);
  let prefix: Uint8Array | undefined;
  try {
    prefix = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    failIfAborted(signal);
    const detected = signatureKind(prefix);
    const mime = file.type.trim().toLowerCase().split(";", 1)[0];
    if (
      detected !== expected ||
      (mime.length > 0 && !acceptedMimeTypes[expected].has(mime))
    ) {
      throw new LocalFileImportError("FILE_TYPE_MISMATCH");
    }
    return expected;
  } finally {
    prefix?.fill(0);
  }
}


function waitForImport<T>(
  operation: Promise<T>,
  signal: AbortSignal | undefined,
  cancel: () => void,
): Promise<T> {
  if (!signal) return operation;
  if (signal.aborted) {
    cancel();
    return Promise.reject(new LocalFileImportError("IMPORT_ABORTED"));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      cancel();
      reject(new LocalFileImportError("IMPORT_ABORTED"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
    operation.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}


async function importSpreadsheet(
  file: File,
  options: LocalFileImportOptions,
  dependencies: LocalFileImportDependencies,
): Promise<Readonly<LocalImportResult>> {
  let data: ArrayBuffer | undefined;
  try {
    data = await file.arrayBuffer();
    failIfAborted(options.signal);
    return projectSafeResult(
      dependencies.parseWorkbook(data, options.source, options.fileIndex ?? 0),
    );
  } finally {
    if (data) new Uint8Array(data).fill(0);
  }
}


async function importImage(
  file: File,
  options: LocalFileImportOptions,
  dependencies: LocalFileImportDependencies,
): Promise<Readonly<LocalImportResult>> {
  let session: CourseOcrSession | undefined;
  let objectUrl: string | undefined;
  let termination: Promise<void> | undefined;
  const terminate = () => {
    if (session) termination ??= session.terminate();
    return termination;
  };

  try {
    session = await dependencies.createOcrSession();
    failIfAborted(options.signal);
    objectUrl = dependencies.createObjectUrl(file);
    const operation = session.recognize(
      objectUrl,
      options.source,
      options.fileIndex ?? 0,
      options.imageIndex ?? 0,
    );
    const result = await waitForImport(operation, options.signal, () => {
      void terminate()?.catch(() => undefined);
    });
    failIfAborted(options.signal);
    return projectSafeResult(result);
  } finally {
    if (objectUrl) dependencies.revokeObjectUrl(objectUrl);
    await terminate()?.catch(() => undefined);
  }
}


export async function importLocalCourseFile(
  file: File,
  options: LocalFileImportOptions,
  overrides: Partial<LocalFileImportDependencies> = {},
): Promise<Readonly<LocalImportResult>> {
  failIfAborted(options.signal);
  const dependencies = { ...defaultDependencies, ...overrides };
  const kind = await validatedKind(file, options.signal);
  if (kind === "xlsx" || kind === "xls") {
    return importSpreadsheet(file, options, dependencies);
  }
  return importImage(file, options, dependencies);
}

function isSpreadsheet(kind: LocalFileKind): kind is "xlsx" | "xls" {
  return kind === "xlsx" || kind === "xls";
}


function isHeaderRequired(
  result: Readonly<LocalImportResult>,
  session: CourseOcrSession,
): boolean {
  return result.candidates.length === 0
    && result.warnings.some((warning) => warning.code === "OCR_COURSE_HEADERS_NOT_FOUND")
    && !session.hasTrustedLayout();
}


function createLocalCourseImportSessionForSource(
  source: CourseImportSource,
  overrides: Partial<LocalFileImportDependencies> = {},
  indexes: { fileIndex?: number; imageIndex?: number } = {},
): LocalCourseImportSession {
  const dependencies = { ...defaultDependencies, ...overrides };
  let nextFileIndex = indexes.fileIndex ?? 0;
  let nextImageIndex = indexes.imageIndex ?? 0;
  let ocrSession: CourseOcrSession | undefined;
  let sessionCreation: Promise<CourseOcrSession> | undefined;
  let termination: Promise<void> | undefined;
  let terminated = false;

  const terminate = async (): Promise<void> => {
    terminated = true;
    termination ??= (async () => {
      let session = ocrSession;
      if (!session && sessionCreation) {
        try {
          session = await sessionCreation;
        } catch {
          return;
        }
      }
      await session?.terminate();
    })();
    await termination;
  };

  const getOcrSession = async (): Promise<CourseOcrSession> => {
    if (terminated) throw new LocalFileImportError("IMPORT_ABORTED");
    if (ocrSession) return ocrSession;
    sessionCreation ??= dependencies.createOcrSession().then(async (session) => {
      if (terminated) {
        await session.terminate();
        throw new LocalFileImportError("IMPORT_ABORTED");
      }
      ocrSession = session;
      return session;
    });
    try {
      return await sessionCreation;
    } catch (error) {
      sessionCreation = undefined;
      throw error;
    }
  };

  return {
    async append(files, options = {}) {
      if (terminated) throw new LocalFileImportError("IMPORT_ABORTED");
      failIfAborted(options.signal);
      if (files.length === 0) throw new LocalFileImportError("EMPTY_FILE");

      const verified: {
        file: File;
        kind: LocalFileKind;
        fileIndex: number;
        imageIndex?: number;
      }[] = [];
      let imageOffset = 0;
      for (let fileOffset = 0; fileOffset < files.length; fileOffset += 1) {
        const kind = await validatedKind(files[fileOffset], options.signal);
        verified.push({
          file: files[fileOffset],
          kind,
          fileIndex: nextFileIndex + fileOffset,
          imageIndex: isSpreadsheet(kind) ? undefined : nextImageIndex + imageOffset++,
        });
      }

      const images = verified.filter((entry) => !isSpreadsheet(entry.kind));
      nextFileIndex += files.length;
      nextImageIndex += images.length;

      const results: Readonly<LocalImportResult>[] = [];
      for (const entry of verified) {
        if (!isSpreadsheet(entry.kind)) continue;
        results.push(await importSpreadsheet(entry.file, {
          source,
          fileIndex: entry.fileIndex,
          signal: options.signal,
        }, dependencies));
      }

      if (images.length > 0) {
        const session = await getOcrSession();
        const objectUrls: string[] = [];
        try {
          const batch = images.map((entry) => {
            const image = dependencies.createObjectUrl(entry.file);
            objectUrls.push(image);
            return {
              image,
              fileIndex: entry.fileIndex,
              imageIndex: entry.imageIndex!,
            };
          });
          const result = await waitForImport(
            session.recognizeBatch(batch, source),
            options.signal,
            () => { void terminate().catch(() => undefined); },
          );
          failIfAborted(options.signal);
          const safeResult = projectSafeResult(result);
          if (isHeaderRequired(safeResult, session)) {
            throw new LocalFileImportError("OCR_HEADER_REQUIRED");
          }
          results.push(safeResult);
        } finally {
          for (const objectUrl of objectUrls) dependencies.revokeObjectUrl(objectUrl);
        }
      }

      return mergeLocalImportResults(results);
    },
    hasTrustedHeader() {
      return ocrSession?.hasTrustedLayout() ?? false;
    },
    terminate,
  };
}


export function createLocalCourseImportSession(
  overrides: Partial<LocalFileImportDependencies> = {},
): LocalCourseImportSession {
  return createLocalCourseImportSessionForSource("COMPLETED", overrides);
}


export async function importLocalCourseFiles(
  files: readonly File[],
  options: LocalFileImportOptions,
  overrides: Partial<LocalFileImportDependencies> = {},
): Promise<Readonly<LocalImportResult>> {
  const session = createLocalCourseImportSessionForSource(options.source, overrides, options);
  try {
    return await session.append(files, { signal: options.signal });
  } finally {
    await session.terminate().catch(() => undefined);
  }
}
