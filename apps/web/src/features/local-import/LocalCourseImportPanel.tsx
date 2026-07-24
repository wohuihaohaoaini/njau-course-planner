"use client";

import {
  CheckCheck,
  ChevronLeft,
  FileSpreadsheet,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import type { ImportedCourseCandidate, LocalImportResult } from "./contracts";
import {
  createLocalCourseImportSession,
  LocalFileImportError,
  type LocalCourseImportSession,
} from "./import-local-file";
import { mergeLocalImportResults } from "./merge-results";
import { MotionGlyph, PlannerLineArt } from "../student-flow/PlannerVisuals";


type Props = {
  initialResult?: LocalImportResult;
  createSession?: () => LocalCourseImportSession;
  onConfirm?: (candidates: readonly Readonly<ImportedCourseCandidate>[]) => void;
  variant?: "standalone" | "embedded";
  onBack?: () => void;
};


function emptyImportResult(): Readonly<LocalImportResult> {
  return { candidates: [], warnings: [], sourceCount: 0 };
}


function importErrorMessage(error: unknown): string {
  if (!(error instanceof LocalFileImportError)) return "文件解析失败，请检查文件后重试";
  switch (error.code) {
    case "EMPTY_FILE":
      return "文件为空";
    case "FILE_TOO_LARGE":
      return "文件超过 15 MB";
    case "UNSUPPORTED_FILE_TYPE":
      return "仅支持 XLS、XLSX、PNG、JPG 和 JPEG";
    case "FILE_TYPE_MISMATCH":
      return "文件扩展名、格式或类型不一致";
    case "IMPORT_ABORTED":
      return "导入已取消";
    case "OCR_HEADER_REQUIRED":
      return "请先上传包含完整表头的成绩截图";
  }
}


export function LocalCourseImportPanel({
  initialResult,
  createSession = createLocalCourseImportSession,
  onConfirm,
  variant = "standalone",
  onBack,
}: Props) {
  const [aggregate, setAggregate] = useState<Readonly<LocalImportResult>>(
    () => initialResult ?? emptyImportResult(),
  );
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [headerEstablished, setHeaderEstablished] = useState<boolean | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sessionRef = useRef<LocalCourseImportSession | null>(null);
  const terminationRef = useRef<{
    session: LocalCourseImportSession;
    promise: Promise<void>;
  } | null>(null);
  const backTransitionRef = useRef<Promise<void> | null>(null);
  const mountedRef = useRef(false);
  const confirmedRef = useRef(false);

  function abortActiveImport() {
    const controller = abortRef.current;
    abortRef.current = null;
    controller?.abort();
  }

  function terminateSession(): Promise<void> {
    const session = sessionRef.current;
    sessionRef.current = null;
    if (!session) return terminationRef.current?.promise ?? Promise.resolve();
    if (terminationRef.current?.session === session) {
      return terminationRef.current.promise;
    }

    let termination: Promise<void>;
    try {
      termination = session.terminate().catch(() => undefined);
    } catch {
      termination = Promise.resolve();
    }
    const tracked = termination.finally(() => {
      if (terminationRef.current?.session === session) {
        terminationRef.current = null;
      }
    });
    terminationRef.current = { session, promise: tracked };
    return tracked;
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortActiveImport();
      void terminateSession();
    };
  }, []);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (files.length === 0) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setImportError(null);
    setImporting(true);

    try {
      let session = sessionRef.current;
      if (!session) {
        session = createSession();
        sessionRef.current = session;
        setHeaderEstablished(session.hasTrustedHeader());
      }

      const next = await session.append(files, { signal: controller.signal });
      if (!controller.signal.aborted && mountedRef.current) {
        setAggregate((current) => mergeLocalImportResults([current, next]));
        setHeaderEstablished(session.hasTrustedHeader());
      }
    } catch (error) {
      if (!controller.signal.aborted && mountedRef.current) {
        setImportError(importErrorMessage(error));
        setHeaderEstablished(sessionRef.current?.hasTrustedHeader() ?? null);
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        if (mountedRef.current) setImporting(false);
      }
    }
  }

  function cancelImport() {
    abortActiveImport();
    void terminateSession();
    setHeaderEstablished(null);
    setImporting(false);
  }

  function clearAll() {
    abortActiveImport();
    void terminateSession();
    if (inputRef.current) inputRef.current.value = "";
    confirmedRef.current = false;
    setAggregate(emptyImportResult());
    setHeaderEstablished(null);
    setImporting(false);
    setImportError(null);
  }

  function confirmImport() {
    if (confirmedRef.current || aggregate.candidates.length === 0) return;
    confirmedRef.current = true;
    try {
      onConfirm?.(aggregate.candidates);
    } finally {
      void terminateSession();
    }
  }

  function goBack(): Promise<void> {
    if (backTransitionRef.current) return backTransitionRef.current;
    abortActiveImport();
    const transition = terminateSession().then(() => {
      onBack?.();
    });
    backTransitionRef.current = transition;
    return transition;
  }

  const embedded = variant === "embedded";
  const Wrapper = embedded ? "section" : "main";
  const canClear = importing
    || aggregate.sourceCount > 0
    || aggregate.candidates.length > 0
    || aggregate.warnings.length > 0
    || headerEstablished !== null
    || importError !== null;
  const uploadLabel = aggregate.sourceCount > 0
    ? "继续添加成绩截图"
    : "添加成绩截图";

  return (
    <Wrapper className={embedded ? "text-[var(--text-primary)]" : "workspace-app min-h-screen"}>
      <div className="workspace-raised workspace-divider border-b">
        <div className="workspace-secondary-text mx-auto flex min-h-12 max-w-[1180px] items-center gap-2 px-5 py-2 text-sm sm:px-8">
          <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>仅在当前浏览器标签页处理，不保存个人文件，不读取或分析成绩</span>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-12">
        <header className="workspace-divider flex flex-col gap-6 border-b pb-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            {onBack ? (
              <button
                type="button"
                className="mb-4 flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-menu)] hover:text-[var(--text-primary)]"
                onClick={() => void goBack()}
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                返回上一步
              </button>
            ) : null}
            <p className="workspace-muted-text mb-2 text-xs font-semibold uppercase">个人课程记录</p>
            <h1 className="editorial-heading text-3xl font-normal text-[var(--text-primary)] sm:text-4xl">
              导入并确认课程
            </h1>
          </div>

          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            {importing ? (
              <button
                type="button"
                className="workspace-secondary-action flex h-9 items-center justify-center gap-2 px-3 text-sm hover:bg-[var(--surface-menu)]"
                onClick={cancelImport}
              >
                <X aria-hidden="true" className="h-4 w-4" />
                取消
              </button>
            ) : (
              <label
                className="workspace-primary-action flex h-9 cursor-pointer items-center justify-center gap-2 px-4 text-sm font-medium transition hover:opacity-90"
                htmlFor="local-course-file"
              >
                <MotionGlyph variant="upload" />
                {uploadLabel}
              </label>
            )}
            <input
              ref={inputRef}
              id="local-course-file"
              aria-label="选择课程文件"
              className="sr-only"
              type="file"
              multiple
              accept=".xls,.xlsx,.png,.jpg,.jpeg,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/png,image/jpeg"
              disabled={importing}
              onChange={handleFileChange}
            />
          </div>
        </header>

        <p className="workspace-divider workspace-muted-text border-b py-3 text-xs">
          可一次选择同一成绩表的多张连续截图；首张需包含完整表头
        </p>

        {importing ? (
          <div className="workspace-divider workspace-secondary-text flex min-h-24 items-center gap-3 border-b text-sm" role="status">
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            正在本地解析文件
          </div>
        ) : null}

        {importError ? (
          <p className="border-b border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3 py-3 text-sm text-[var(--status-error-text)]" role="alert">
            {importError}
          </p>
        ) : null}

        <section className="py-7" aria-labelledby="import-summary-title">
          <div className="workspace-divider flex flex-col gap-4 border-y py-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <FileSpreadsheet aria-hidden="true" className="h-4 w-4 text-[var(--text-secondary)]" />
                <h2 id="import-summary-title" className="text-sm font-semibold">
                  导入概览
                </h2>
              </div>
              <div className="workspace-secondary-text mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-live="polite">
                <span>截图/来源 {aggregate.sourceCount} 个</span>
                <span>已识别课程 {aggregate.candidates.length} 门</span>
                {headerEstablished === null ? null : (
                  <span>{headerEstablished ? "表头已建立" : "表头未建立"}</span>
                )}
              </div>
            </div>
            <button
              type="button"
              className="workspace-secondary-action flex h-9 items-center justify-center gap-1.5 px-3 text-sm hover:bg-[var(--surface-menu)] disabled:cursor-not-allowed disabled:opacity-45"
              disabled={!canClear}
              onClick={clearAll}
            >
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              清空重新导入
            </button>
          </div>

          {aggregate.candidates.length === 0 ? (
            <div className="workspace-muted-text flex min-h-40 flex-col items-center justify-center gap-3 border-b border-dashed border-[var(--divider)] text-sm">
              <PlannerLineArt variant="transcript" />
              <span>尚未导入课程记录</span>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--divider)] border-b border-[var(--divider)]" aria-label="已识别课程">
              {aggregate.candidates.map((item, index) => (
                <li
                  key={`${item.courseName}-${item.sourceReferences[0]?.fileIndex ?? index}-${index}`}
                  className="flex min-h-12 items-center justify-between gap-4 px-1 py-3 text-sm"
                >
                  <span className="font-medium text-[var(--text-primary)]">{item.courseName}</span>
                  {item.credits === undefined ? null : (
                    <span className="workspace-muted-text shrink-0">{item.credits} 学分</span>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="mt-5 flex justify-end">
            <button
              type="button"
              className="workspace-primary-action flex items-center justify-center gap-2 px-4 text-sm font-medium transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
              disabled={aggregate.candidates.length === 0 || importing}
              onClick={confirmImport}
            >
              <CheckCheck aria-hidden="true" className="h-4 w-4" />
              完成导入，统一检查
            </button>
          </div>
        </section>
      </div>
    </Wrapper>
  );
}
