"use client";

import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  LogOut,
  Plus,
  Rocket,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { ThemeToggle } from "@/features/student-flow/ThemeToggle";

import {
  getAdminDraft,
  importAdminCurriculum,
  listAdminDrafts,
  publishAdminDraft,
  saveAdminDraft,
  validateAdminDraft,
  verifyAdminKey,
} from "./admin-api";
import type {
  AdminCourse,
  AdminCurriculumDraft,
  AdminRequirement,
  DraftDetail,
  DraftSummary,
  ImportMetadata,
} from "./contracts";
import {
  addRequirement,
  isRequirementReferenced,
  removeRequirement,
} from "./requirement-draft";


const defaultMetadata: ImportMetadata = {
  programVersionId: "",
  school: "南京农业大学",
  college: "",
  major: "",
  entryYear: 2024,
  revision: "",
  totalCredits: 160,
  sourceDocumentName: "",
};

function Field({
  label,
  value,
  onChange,
  type = "text",
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  type?: "text" | "number";
}) {
  return (
    <label className="grid min-w-0 gap-1.5 text-xs text-[var(--text-secondary)]">
      {label}
      <input
        className="workspace-input min-w-0 w-full px-3 text-sm"
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function LoginPanel({ onAuthenticated }: { onAuthenticated: (key: string) => void }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await verifyAdminKey(key);
      sessionStorage.setItem("njau-admin-key", key);
      onAuthenticated(key);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "登录失败");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[var(--surface-page)] px-5">
      <form
        className="w-full max-w-md border-y border-[var(--divider)] py-10"
        onSubmit={submit}
      >
        <ShieldCheck className="mb-6 h-7 w-7 text-[var(--text-secondary)]" aria-hidden="true" />
        <h1 className="editorial-heading text-4xl">管理员后台</h1>
        <p className="mt-4 text-sm leading-7 text-[var(--text-secondary)]">
          使用服务器配置的管理密钥进入。学生账号和教务系统密码不能用于此处。
        </p>
        <label className="mt-8 grid gap-2 text-sm">
          管理密钥
          <input
            className="workspace-input px-3"
            type="password"
            autoComplete="current-password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
          />
        </label>
        {error ? <p className="mt-3 text-sm text-[var(--status-error-text)]" role="alert">{error}</p> : null}
        <button
          className="workspace-primary-action mt-6 w-full px-4 text-sm"
          type="submit"
          disabled={pending || !key}
        >
          {pending ? "正在验证" : "进入后台"}
        </button>
      </form>
    </main>
  );
}

function ImportPanel({
  onImport,
  pending,
}: {
  onImport: (metadata: ImportMetadata, file: File) => void;
  pending: boolean;
}) {
  const [metadata, setMetadata] = useState(defaultMetadata);
  const [file, setFile] = useState<File | null>(null);
  function update<K extends keyof ImportMetadata>(key: K, value: ImportMetadata[K]) {
    setMetadata((current) => ({ ...current, [key]: value }));
  }

  return (
    <form
      className="border-y border-[var(--divider)] py-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (file) onImport(metadata, file);
      }}
    >
      <div className="mb-5 flex items-center gap-2">
        <Upload className="h-4 w-4" aria-hidden="true" />
        <h2 className="font-semibold">导入培养方案</h2>
      </div>
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Field label="专业版本编号" value={metadata.programVersionId} onChange={(value) => update("programVersionId", value)} />
        <Field label="专业名称" value={metadata.major} onChange={(value) => update("major", value)} />
        <Field label="学院" value={metadata.college} onChange={(value) => update("college", value)} />
        <Field label="入学年份" type="number" value={metadata.entryYear} onChange={(value) => update("entryYear", Number(value))} />
        <Field label="修订版本" value={metadata.revision} onChange={(value) => update("revision", value)} />
        <Field label="毕业总学分" type="number" value={metadata.totalCredits} onChange={(value) => update("totalCredits", Number(value))} />
        <Field label="来源文件名称" value={metadata.sourceDocumentName} onChange={(value) => update("sourceDocumentName", value)} />
        <label className="grid min-w-0 gap-1.5 text-xs text-[var(--text-secondary)]">
          培养方案 DOCX
          <input
            className="workspace-input min-w-0 w-full px-3 py-2 text-sm"
            type="file"
            accept=".docx"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
      </div>
      <button
        className="workspace-primary-action mt-5 flex items-center gap-2 px-4 text-sm"
        type="submit"
        disabled={pending || !file || !metadata.programVersionId || !metadata.major}
      >
        <Upload className="h-4 w-4" aria-hidden="true" />
        {pending ? "正在解析" : "上传并生成草稿"}
      </button>
    </form>
  );
}

function RequirementEditor({
  requirement,
  onChange,
  onRemove,
  removeDisabled,
}: {
  requirement: AdminRequirement;
  onChange: (next: AdminRequirement) => void;
  onRemove: () => void;
  removeDisabled: boolean;
}) {
  return (
    <tr className="border-b border-[var(--divider)] align-top">
      <td className="p-2"><input aria-label={`模块“${requirement.name}”名称`} className="workspace-input w-52 px-2 text-sm" value={requirement.name} onChange={(event) => onChange({ ...requirement, name: event.target.value })} /></td>
      <td className="p-2"><input aria-label={`模块“${requirement.name}”最低学分`} className="workspace-input w-24 px-2 text-sm" type="number" step="0.5" value={requirement.minimum_credits} onChange={(event) => onChange({ ...requirement, minimum_credits: Number(event.target.value) })} /></td>
      <td className="p-2"><input aria-label={`模块“${requirement.name}”最低门数`} className="workspace-input w-20 px-2 text-sm" type="number" value={requirement.minimum_courses} onChange={(event) => onChange({ ...requirement, minimum_courses: Number(event.target.value) })} /></td>
      <td className="p-2">
        <select aria-label={`模块“${requirement.name}”计数方式`} className="workspace-input w-32 px-2 text-sm" value={requirement.counting_mode} onChange={(event) => onChange({ ...requirement, counting_mode: event.target.value as AdminRequirement["counting_mode"] })}>
          <option value="PRIMARY">主模块</option>
          <option value="TAG">附加标签</option>
        </select>
      </td>
      <td className="p-2">
        <select aria-label={`模块“${requirement.name}”类型`} className="workspace-input w-36 px-2 text-sm" value={requirement.kind} onChange={(event) => onChange({ ...requirement, kind: event.target.value as AdminRequirement["kind"] })}>
          <option value="ORDINARY">普通模块</option>
          <option value="GENERAL_EDUCATION">通识教育</option>
          <option value="ADDITIONAL_TAG">附加标签</option>
          <option value="MANUAL_CHECKLIST">人工核验</option>
          <option value="PRACTICE_EXCLUDED">实践排除</option>
        </select>
      </td>
      <td className="p-2"><input aria-label={`模块“${requirement.name}”优先级`} className="workspace-input w-20 px-2 text-sm" type="number" min="1" max="100" value={requirement.recommendation_priority} onChange={(event) => onChange({ ...requirement, recommendation_priority: Number(event.target.value) })} /></td>
      <td className="p-2 text-center"><input aria-label={`模块“${requirement.name}”纳入分析`} type="checkbox" checked={requirement.included_in_scope} onChange={(event) => onChange({ ...requirement, included_in_scope: event.target.checked })} /></td>
      <td className="p-2 text-center">
        <button
          className="workspace-secondary-action inline-grid h-9 w-9 place-items-center"
          type="button"
          aria-label={`删除模块“${requirement.name}”`}
          title={removeDisabled ? "该模块仍被课程引用，请先调整课程归类" : "删除模块"}
          disabled={removeDisabled}
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </td>
    </tr>
  );
}

function CourseEditor({
  course,
  requirements,
  onChange,
}: {
  course: AdminCourse;
  requirements: readonly AdminRequirement[];
  onChange: (next: AdminCourse) => void;
}) {
  return (
    <tr className="border-b border-[var(--divider)] align-top">
      <td className="p-2">
        <input aria-label={`课程“${course.name}”名称`} className="workspace-input w-56 px-2 text-sm" value={course.name} onChange={(event) => onChange({ ...course, name: event.target.value })} />
        <p className="mt-1 max-w-56 truncate text-[10px] text-[var(--text-muted)]">{course.source_section.join(" / ")}</p>
      </td>
      <td className="p-2"><input aria-label={`课程“${course.name}”学分`} className="workspace-input w-20 px-2 text-sm" type="number" step="0.5" value={course.credits} onChange={(event) => onChange({ ...course, credits: Number(event.target.value) })} /></td>
      <td className="p-2">
        <select aria-label={`课程“${course.name}”的主模块`} className="workspace-input w-44 px-2 text-sm" value={course.primary_requirement_id} onChange={(event) => onChange({ ...course, primary_requirement_id: event.target.value })}>
          {requirements.filter((requirement) => requirement.counting_mode === "PRIMARY").map((requirement) => <option key={requirement.requirement_id} value={requirement.requirement_id}>{requirement.name}</option>)}
        </select>
      </td>
      <td className="p-2">
        <select
          className="workspace-input h-20 w-48 px-2 py-1 text-sm"
          multiple
          aria-label={`课程“${course.name}”的课程体系`}
          title="可选择多个课程体系"
          value={course.tag_requirement_ids}
          onChange={(event) => onChange({
            ...course,
            tag_requirement_ids: Array.from(
              event.currentTarget.selectedOptions,
              (option) => option.value,
            ),
          })}
        >
          {requirements.filter((requirement) => requirement.counting_mode === "TAG").map((requirement) => <option key={requirement.requirement_id} value={requirement.requirement_id}>{requirement.name}</option>)}
        </select>
      </td>
      <td className="p-2">
        <select aria-label={`课程“${course.name}”选择方式`} className="workspace-input w-36 px-2 text-sm" value={course.selection_mode} onChange={(event) => onChange({ ...course, selection_mode: event.target.value as AdminCourse["selection_mode"] })}>
          <option value="AUTO_PRELOADED">学校置入</option>
          <option value="SELF_SELECT">学生自选</option>
          <option value="LOTTERY">抽签</option>
          <option value="ASSIGNED">统一安排</option>
          <option value="UNKNOWN">待确认</option>
        </select>
      </td>
      <td className="p-2"><input aria-label={`课程“${course.name}”推荐学期`} className="workspace-input w-20 px-2 text-sm" type="number" min="1" max="8" value={course.recommended_term ?? ""} onChange={(event) => onChange({ ...course, recommended_term: event.target.value ? Number(event.target.value) : null })} /></td>
      <td className="p-2"><input aria-label={`课程“${course.name}”合法别名`} className="workspace-input w-52 px-2 text-sm" value={course.aliases.join("，")} onChange={(event) => onChange({ ...course, aliases: event.target.value.split(/[，,]/).map((item) => item.trim()).filter(Boolean) })} /></td>
    </tr>
  );
}

export function AdminCurriculumConsole() {
  const [key, setKey] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftSummary[]>([]);
  const [selected, setSelected] = useState<DraftDetail | null>(null);
  const [workingDraft, setWorkingDraft] = useState<AdminCurriculumDraft | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem("njau-admin-key");
    if (!stored) return;
    verifyAdminKey(stored).then(() => setKey(stored)).catch(() => sessionStorage.removeItem("njau-admin-key"));
  }, []);

  useEffect(() => {
    if (!key) return;
    listAdminDrafts(key).then(setDrafts).catch((nextError) => setError(nextError instanceof Error ? nextError.message : "草稿加载失败"));
  }, [key]);

  async function selectDraft(id: string) {
    if (!key) return;
    setPending(true);
    setError(null);
    try {
      const detail = await getAdminDraft(key, id);
      setSelected(detail);
      setWorkingDraft(detail.draft);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "草稿加载失败");
    } finally {
      setPending(false);
    }
  }

  async function importDraft(metadata: ImportMetadata, file: File) {
    if (!key) return;
    setPending(true);
    setError(null);
    try {
      const detail = await importAdminCurriculum(key, metadata, file);
      setSelected(detail);
      setWorkingDraft(detail.draft);
      setDrafts(await listAdminDrafts(key));
      setMessage("培养方案已解析为草稿，请完成规则和课程校对。");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "培养方案导入失败");
    } finally {
      setPending(false);
    }
  }

  async function save() {
    if (!key || !selected || !workingDraft) return;
    setPending(true);
    setError(null);
    try {
      const detail = await saveAdminDraft(key, selected.id, workingDraft);
      setSelected(detail);
      setWorkingDraft(detail.draft);
      setMessage("草稿已保存。");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "草稿保存失败");
    } finally {
      setPending(false);
    }
  }

  async function validate() {
    if (!key || !selected) return;
    setPending(true);
    setError(null);
    try {
      if (workingDraft) await saveAdminDraft(key, selected.id, workingDraft);
      const validation = await validateAdminDraft(key, selected.id);
      setSelected((current) => current ? { ...current, validation, status: validation.publishable ? "VALIDATED" : "DRAFT" } : current);
      setMessage(validation.publishable ? "检查通过，可以发布。" : "检查发现阻断问题，请先修改。");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "检查失败");
    } finally {
      setPending(false);
    }
  }

  async function publish() {
    if (!key || !selected || !selected.validation?.publishable) return;
    if (!window.confirm("发布后该培养方案将立即出现在学生端，确认继续吗？")) return;
    setPending(true);
    setError(null);
    try {
      const detail = await publishAdminDraft(key, selected.id);
      setSelected(detail);
      setWorkingDraft(detail.draft);
      setDrafts(await listAdminDrafts(key));
      setMessage("培养方案已正式发布。");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "发布失败");
    } finally {
      setPending(false);
    }
  }

  if (!key) return <LoginPanel onAuthenticated={setKey} />;

  return (
    <div className="min-h-screen bg-[var(--surface-page)] text-[var(--text-primary)]">
      <header className="border-b border-[var(--divider)] bg-[var(--surface-raised)]">
        <div className="mx-auto flex min-h-16 max-w-[1480px] items-center gap-4 px-5">
          <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold">南农选课辅助指南</p>
            <p className="text-[10px] text-[var(--text-muted)]">培养方案管理后台</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <button
              className="workspace-secondary-action flex items-center gap-2 px-3 text-sm"
              type="button"
              onClick={() => {
                sessionStorage.removeItem("njau-admin-key");
                setKey(null);
              }}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              退出
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1480px] gap-8 px-5 py-8 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside>
          <p className="mb-3 text-xs font-semibold text-[var(--text-secondary)]">培养方案草稿</p>
          <div className="grid border-y border-[var(--divider)]">
            {drafts.length === 0 ? <p className="py-5 text-sm text-[var(--text-muted)]">暂无草稿</p> : null}
            {drafts.map((draft) => (
              <button
                key={draft.id}
                className="border-b border-[var(--divider)] px-2 py-3 text-left hover:bg-[var(--surface-raised)]"
                type="button"
                onClick={() => void selectDraft(draft.id)}
              >
                <span className="block text-sm font-medium">{draft.major}</span>
                <span className="mt-1 block text-xs text-[var(--text-muted)]">{draft.entry_year} · {draft.revision} · {draft.course_count} 门 · {draft.status}</span>
              </button>
            ))}
          </div>
        </aside>

        <main className="min-w-0">
          <h1 className="editorial-heading text-4xl">培养方案管理</h1>
          <p className="mt-3 text-sm leading-7 text-[var(--text-secondary)]">上传文件只会生成草稿。完成课程归类、学分和学期检查后，才能发布到学生端。</p>
          <ImportPanel onImport={importDraft} pending={pending} />

          {message ? <p className="mt-5 border-y border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3 py-3 text-sm text-[var(--status-info-text)]" role="status">{message}</p> : null}
          {error ? <p className="mt-5 border-y border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3 py-3 text-sm text-[var(--status-error-text)]" role="alert">{error}</p> : null}

          {workingDraft && selected ? (
            <section className="mt-8">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--divider)] pb-5">
                <div>
                  <p className="text-xs text-[var(--text-muted)]">{workingDraft.metadata.program_version_id}</p>
                  <h2 className="mt-1 text-2xl font-semibold">{workingDraft.metadata.major}</h2>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">{workingDraft.metadata.college} · {workingDraft.metadata.entry_year} 级 · {workingDraft.metadata.revision}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button className="workspace-secondary-action flex items-center gap-2 px-3 text-sm" type="button" disabled={pending || selected.status === "PUBLISHED"} onClick={() => void save()}><Save className="h-4 w-4" aria-hidden="true" />保存草稿</button>
                  <button className="workspace-secondary-action flex items-center gap-2 px-3 text-sm" type="button" disabled={pending || selected.status === "PUBLISHED"} onClick={() => void validate()}><CheckCircle2 className="h-4 w-4" aria-hidden="true" />运行检查</button>
                  <button className="workspace-primary-action flex items-center gap-2 px-3 text-sm" type="button" disabled={pending || !selected.validation?.publishable || selected.status === "PUBLISHED"} onClick={() => void publish()}><Rocket className="h-4 w-4" aria-hidden="true" />正式发布</button>
                </div>
              </div>

              {selected.validation ? (
                <div className="mt-6">
                  <h3 className="flex items-center gap-2 text-sm font-semibold"><AlertTriangle className="h-4 w-4" aria-hidden="true" />检查结果</h3>
                  {selected.validation.issues.length === 0 ? <p className="mt-3 text-sm text-[var(--status-info-text)]">没有发现问题。</p> : (
                    <ul className="mt-3 grid gap-2">
                      {selected.validation.issues.map((issue, index) => (
                        <li key={`${issue.code}-${index}`} className={`border-l-2 px-3 py-2 text-sm ${issue.severity === "BLOCKING" ? "border-[var(--status-error-border)] text-[var(--status-error-text)]" : "border-[var(--status-warning-border)] text-[var(--status-warning-text)]"}`}>
                          {issue.severity === "BLOCKING" ? "阻断：" : "提醒："}{issue.message}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ) : null}

              <div className="mt-8">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h3 className="flex items-center gap-2 font-semibold"><FileText className="h-4 w-4" aria-hidden="true" />课程模块规则</h3>
                  <button
                    className="workspace-secondary-action flex items-center gap-2 px-3 text-sm"
                    type="button"
                    disabled={selected.status === "PUBLISHED"}
                    onClick={() => setWorkingDraft((current) => current ? addRequirement(current) : current)}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    新增模块
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1040px] text-left text-xs">
                    <thead className="border-y border-[var(--divider)] text-[var(--text-secondary)]"><tr><th className="p-2">模块名称</th><th className="p-2">最低学分</th><th className="p-2">最低门数</th><th className="p-2">计数方式</th><th className="p-2">类型</th><th className="p-2">优先级</th><th className="p-2 text-center">纳入分析</th><th className="p-2 text-center">操作</th></tr></thead>
                    <tbody>{workingDraft.requirements.map((requirement, index) => <RequirementEditor key={requirement.requirement_id} requirement={requirement} removeDisabled={isRequirementReferenced(workingDraft, requirement.requirement_id)} onRemove={() => setWorkingDraft((current) => current ? removeRequirement(current, requirement.requirement_id) : current)} onChange={(next) => setWorkingDraft((current) => current ? { ...current, requirements: current.requirements.map((item, itemIndex) => itemIndex === index ? next : item) } : current)} />)}</tbody>
                  </table>
                </div>
              </div>

              <div className="mt-10">
                <h3 className="mb-3 font-semibold">课程校对（{workingDraft.courses.length} 门）</h3>
                <div className="max-h-[720px] overflow-auto border-y border-[var(--divider)]">
                  <table className="w-full min-w-[1320px] text-left text-xs">
                    <thead className="sticky top-0 z-10 bg-[var(--surface-raised)] text-[var(--text-secondary)]"><tr><th className="p-2">课程名称</th><th className="p-2">学分</th><th className="p-2">主模块</th><th className="p-2">课程体系</th><th className="p-2">选择方式</th><th className="p-2">学期</th><th className="p-2">合法别名</th></tr></thead>
                    <tbody>{workingDraft.courses.map((course, index) => <CourseEditor key={course.course_id} course={course} requirements={workingDraft.requirements} onChange={(next) => setWorkingDraft((current) => current ? { ...current, courses: current.courses.map((item, itemIndex) => itemIndex === index ? next : item) } : current)} />)}</tbody>
                  </table>
                </div>
              </div>
            </section>
          ) : (
            <div className="mt-10 border-y border-[var(--divider)] py-10 text-center text-sm text-[var(--text-muted)]">导入新的培养方案，或从左侧打开已有草稿。</div>
          )}
        </main>
      </div>
    </div>
  );
}
