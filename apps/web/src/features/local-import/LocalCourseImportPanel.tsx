"use client";

import {
  BookCheck,
  Check,
  CheckCheck,
  ChevronLeft,
  FileSpreadsheet,
  ListChecks,
  LoaderCircle,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";

import type {
  CourseImportSource,
  ImportedCourseCandidate,
  LocalImportResult,
} from "./contracts";
import {
  importLocalCourseFiles,
  LocalFileImportError,
  type LocalFileImportOptions,
} from "./import-local-file";
import { useLocalImportConfirmation } from "./useLocalImportConfirmation";


type ImportFiles = (
  files: readonly File[],
  options: LocalFileImportOptions,
) => Promise<Readonly<LocalImportResult>>;

type Props = {
  initialResult?: LocalImportResult;
  importFiles?: ImportFiles;
  onConfirm?: (candidates: readonly Readonly<ImportedCourseCandidate>[]) => void;
  variant?: "standalone" | "embedded";
  onBack?: () => void;
};

const inputClass =
  "h-9 w-full rounded-md border border-[#d8d8d4] bg-white px-2.5 text-sm text-[#242421] outline-none transition focus:border-[#447264] focus:ring-2 focus:ring-[#447264]/15";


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
  }
}


function SourceSelector({
  value,
  onChange,
  label,
}: {
  value: CourseImportSource;
  onChange: (source: CourseImportSource) => void;
  label: string;
}) {
  return (
    <select
      aria-label={label}
      className={inputClass}
      value={value}
      onChange={(event) => onChange(event.target.value as CourseImportSource)}
    >
      <option value="COMPLETED">已修课程</option>
      <option value="CURRENT_SELECTION">本学期已选</option>
    </select>
  );
}


export function LocalCourseImportPanel({
  initialResult,
  importFiles = importLocalCourseFiles,
  onConfirm,
  variant = "standalone",
  onBack,
}: Props) {
  const confirmation = useLocalImportConfirmation(initialResult);
  const { state } = confirmation;
  const [defaultSource, setDefaultSource] = useState<CourseImportSource>("COMPLETED");
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reportedConfirmation = useRef<readonly Readonly<ImportedCourseCandidate>[] | null>(null);

  useEffect(() => {
    if (state.confirmed && reportedConfirmation.current !== state.confirmed) {
      reportedConfirmation.current = state.confirmed;
      onConfirm?.(state.confirmed);
    }
  }, [onConfirm, state.confirmed]);

  useEffect(() => () => abortRef.current?.abort(), []);

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setImportError(null);
    setImporting(true);
    try {
      const result = await importFiles(files, {
        source: defaultSource,
        fileIndex: 0,
        imageIndex: 0,
        signal: controller.signal,
      });
      if (!controller.signal.aborted) confirmation.load(result as LocalImportResult);
    } catch (error) {
      if (!controller.signal.aborted) setImportError(importErrorMessage(error));
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
        setImporting(false);
      }
    }
  }

  function clearAll() {
    abortRef.current?.abort();
    abortRef.current = null;
    if (inputRef.current) inputRef.current.value = "";
    setImporting(false);
    setImportError(null);
    reportedConfirmation.current = null;
    confirmation.reset();
  }

  const unresolvedWarnings = state.warnings.filter((warning) => !warning.resolved);
  const embedded = variant === "embedded";
  const Wrapper = embedded ? "section" : "main";

  return (
    <Wrapper className={embedded ? "text-[#242421]" : "min-h-screen bg-[#f5f6f7] text-[#242421]"}>
      <div className="border-b border-[#deded9] bg-white">
        <div className="mx-auto flex min-h-12 max-w-[1180px] items-center gap-2 px-5 py-2 text-sm text-[#4b625b] sm:px-8">
          <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>仅在当前浏览器标签页处理，不保存个人文件，不读取或分析成绩</span>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-12">
        <header className="flex flex-col gap-6 border-b border-[#d8d8d4] pb-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            {onBack ? (
              <button
                type="button"
                className="mb-4 flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-[#315f52] hover:bg-[#e8eeeb]"
                onClick={onBack}
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                返回上一步
              </button>
            ) : null}
            <p className="mb-2 text-xs font-semibold uppercase text-[#58736a]">个人课程记录</p>
            <h1 className="editorial-heading text-3xl font-normal text-[#20201d] sm:text-4xl">
              导入并确认课程
            </h1>
          </div>

          <div className="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <div
              aria-label="导入记录类型"
              className="grid h-9 grid-cols-2 rounded-md border border-[#d2d3cf] bg-[#eceeec] p-0.5"
              role="group"
            >
              <button
                type="button"
                className={`flex min-w-28 items-center justify-center gap-1.5 rounded-[4px] px-3 text-sm transition ${
                  defaultSource === "COMPLETED"
                    ? "bg-white text-[#203f36] shadow-sm"
                    : "text-[#646761] hover:text-[#242421]"
                }`}
                onClick={() => setDefaultSource("COMPLETED")}
              >
                <BookCheck aria-hidden="true" className="h-4 w-4" />
                已修课程
              </button>
              <button
                type="button"
                className={`flex min-w-28 items-center justify-center gap-1.5 rounded-[4px] px-3 text-sm transition ${
                  defaultSource === "CURRENT_SELECTION"
                    ? "bg-white text-[#203f36] shadow-sm"
                    : "text-[#646761] hover:text-[#242421]"
                }`}
                onClick={() => setDefaultSource("CURRENT_SELECTION")}
              >
                <ListChecks aria-hidden="true" className="h-4 w-4" />
                本学期已选
              </button>
            </div>

            {importing ? (
              <button
                type="button"
                className="flex h-9 items-center justify-center gap-2 rounded-md border border-[#c9c9c4] bg-white px-3 text-sm text-[#4d4e49] hover:bg-[#f2f2ef]"
                onClick={() => abortRef.current?.abort()}
              >
                <X aria-hidden="true" className="h-4 w-4" />
                取消
              </button>
            ) : (
              <label className="flex h-9 cursor-pointer items-center justify-center gap-2 rounded-md bg-[#28584b] px-4 text-sm font-medium text-white transition hover:bg-[#214a40]" htmlFor="local-course-file">
                <Upload aria-hidden="true" className="h-4 w-4" />
                导入文件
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

        {importing ? (
          <div className="flex min-h-24 items-center gap-3 border-b border-[#deded9] text-sm text-[#545651]">
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            正在本地解析文件
          </div>
        ) : null}

        {importError ? (
          <p className="border-b border-[#e0c9c4] bg-[#fff7f5] px-3 py-3 text-sm text-[#8a3f32]" role="alert">
            {importError}
          </p>
        ) : null}

        {unresolvedWarnings.length > 0 ? (
          <section className="border-b border-[#d8d8d4] py-6" aria-labelledby="warning-title">
            <div className="mb-3 flex items-center justify-between gap-4">
              <h2 id="warning-title" className="text-sm font-semibold text-[#33342f]">
                待处理提醒 · {unresolvedWarnings.length}
              </h2>
              {unresolvedWarnings.length > 1 ? (
                <button
                  type="button"
                  className="flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-[#315f52] hover:bg-[#e8eeeb]"
                  onClick={confirmation.resolveAllWarnings}
                >
                  <CheckCheck aria-hidden="true" className="h-4 w-4" />
                  全部处理
                </button>
              ) : null}
            </div>
            <ul className="divide-y divide-[#e2e2de] border-y border-[#e2e2de]">
              {unresolvedWarnings.map((warning, index) => (
                <li key={warning.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <span className="text-[#61625d]">{warning.warning.message}</span>
                  <button
                    type="button"
                    aria-label={`处理提醒 ${index + 1}`}
                    title="标记为已处理"
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#315f52] hover:bg-[#e8eeeb]"
                    onClick={() => confirmation.resolveWarning(warning.id)}
                  >
                    <Check aria-hidden="true" className="h-4 w-4" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="py-7" aria-labelledby="records-title">
          <div className="mb-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <FileSpreadsheet aria-hidden="true" className="h-4 w-4 text-[#4c6c62]" />
              <h2 id="records-title" className="text-sm font-semibold">
                课程记录 · {state.drafts.length}
              </h2>
            </div>
            {state.drafts.length > 0 ? (
              <button
                type="button"
                className="flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-[#676863] hover:bg-[#e8e9e7]"
                onClick={clearAll}
              >
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
                清空
              </button>
            ) : null}
          </div>

          {state.drafts.length === 0 ? (
            <div className="flex min-h-44 items-center justify-center border-y border-dashed border-[#cfd1cd] text-sm text-[#777873]">
              尚未导入课程记录
            </div>
          ) : (
            <div className="divide-y divide-[#d8d8d4] border-y border-[#d8d8d4] bg-white">
              {state.drafts.map((draft, index) => (
                <div key={draft.id} className="px-3 py-4 sm:px-4">
                  <div className="grid gap-3 lg:grid-cols-[minmax(15rem,2fr)_6rem_9.5rem_2.25rem]">
                    <label className="grid gap-1 text-xs text-[#70716c]">
                      课程名称
                      <input
                        aria-label={`课程名称 ${index + 1}`}
                        className={inputClass}
                        value={draft.courseName}
                        onChange={(event) =>
                          confirmation.updateField(draft.id, "courseName", event.target.value)
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-xs text-[#70716c]">
                      学分
                      <input
                        aria-label={`学分 ${index + 1}`}
                        className={inputClass}
                        inputMode="decimal"
                        value={draft.credits}
                        onChange={(event) =>
                          confirmation.updateField(draft.id, "credits", event.target.value)
                        }
                      />
                    </label>
                    <label className="grid gap-1 text-xs text-[#70716c]">
                      记录类型
                      <SourceSelector
                        label={`记录类型 ${index + 1}`}
                        value={draft.source}
                        onChange={(source) => confirmation.updateSource(draft.id, source)}
                      />
                    </label>
                    <button
                      type="button"
                      aria-label={`删除课程 ${index + 1}`}
                      title="删除课程"
                      className="mt-5 flex h-9 w-9 items-center justify-center rounded-md text-[#8a4b42] hover:bg-[#f7eae7]"
                      onClick={() => confirmation.removeDraft(draft.id)}
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {(
                      [
                        ["academicTerm", "学期", draft.academicTerm],
                        ["courseAttribute", "课程属性", draft.courseAttribute],
                        ["courseSystem", "课程体系", draft.courseSystem],
                      ] as const
                    ).map(([field, label, value]) => (
                      <label key={field} className="grid gap-1 text-xs text-[#70716c]">
                        {label}
                        <input
                          aria-label={`${label} ${index + 1}`}
                          className={inputClass}
                          value={value}
                          onChange={(event) =>
                            confirmation.updateField(draft.id, field, event.target.value)
                          }
                        />
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div aria-live="polite" className="min-h-5 text-sm">
              {state.validationMessage ? (
                <span className="text-[#9a4437]" role="alert">{state.validationMessage}</span>
              ) : state.confirmed ? (
                <span className="text-[#315f52]">已确认 {state.confirmed.length} 门课程</span>
              ) : null}
            </div>
            <button
              type="button"
              className="flex h-10 items-center justify-center gap-2 rounded-md bg-[#242421] px-4 text-sm font-medium text-white transition hover:bg-[#3c3c37] disabled:cursor-not-allowed disabled:bg-[#b5b6b1]"
              disabled={state.drafts.length === 0}
              onClick={confirmation.confirm}
            >
              <CheckCheck aria-hidden="true" className="h-4 w-4" />
              确认课程记录
            </button>
          </div>
        </section>
      </div>
    </Wrapper>
  );
}
