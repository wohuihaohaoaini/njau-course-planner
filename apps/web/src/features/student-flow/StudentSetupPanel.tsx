"use client";

import { ArrowRight, GraduationCap, LoaderCircle, Network, RotateCw } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";

import type { ProgramSummary } from "@/lib/api/client";

import type { StudentProfile } from "./contracts";
import { MotionGlyph, PlannerLineArt } from "./PlannerVisuals";


type Props = {
  programs: readonly ProgramSummary[];
  loading: boolean;
  loadError?: unknown;
  initialProfile?: StudentProfile;
  onContinue: (profile: StudentProfile) => void;
  onRetryPrograms: () => void;
};

type InvalidField = "program" | "academicYear" | "transfer" | null;

const inputClass =
  "workspace-input h-10 w-full px-3 text-sm outline-none transition disabled:cursor-not-allowed disabled:opacity-55";


function RadioChoice({
  checked,
  label,
  name,
  onChange,
  value,
}: {
  checked: boolean;
  label: string;
  name: string;
  onChange: () => void;
  value: string;
}) {
  return (
    <label
      className={`flex h-10 cursor-pointer items-center justify-center rounded-[4px] border px-3 text-sm transition focus-within:ring-2 focus-within:ring-[var(--action-bg)]/40 ${
        checked
          ? "border-[var(--text-muted)] bg-[var(--divider)] text-[var(--text-primary)]"
          : "border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-menu)]"
      }`}
    >
      <input
        checked={checked}
        className="sr-only"
        name={name}
        required
        type="radio"
        value={value}
        onChange={onChange}
      />
      {label}
    </label>
  );
}


export function StudentSetupPanel({
  programs,
  loading,
  loadError,
  initialProfile,
  onContinue,
  onRetryPrograms,
}: Props) {
  const [programVersionId, setProgramVersionId] = useState(initialProfile?.programVersionId ?? "");
  const [currentAcademicYear, setCurrentAcademicYear] = useState(
    initialProfile?.currentAcademicYear ?? "2026-2027",
  );
  const [currentTerm, setCurrentTerm] = useState<1 | 2>(initialProfile?.currentTerm ?? 1);
  const [campus, setCampus] = useState<StudentProfile["campus"]>(initialProfile?.campus ?? "WEIGANG");
  const [goal, setGoal] = useState<StudentProfile["goal"]>(initialProfile?.goal ?? "NORMAL");
  const [hasNotTransferred, setHasNotTransferred] = useState(false);
  const [invalidField, setInvalidField] = useState<InvalidField>(null);
  const programRef = useRef<HTMLSelectElement>(null);
  const academicYearRef = useRef<HTMLInputElement>(null);
  const transferRef = useRef<HTMLInputElement>(null);

  function showValidationError(field: Exclude<InvalidField, null>) {
    setInvalidField(field);
    if (field === "program") programRef.current?.focus();
    if (field === "academicYear") academicYearRef.current?.focus();
    if (field === "transfer") transferRef.current?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selectedProgram = programs.find((program) => program.id === programVersionId);

    if (!selectedProgram) {
      showValidationError("program");
      return;
    }
    if (!/^\d{4}-\d{4}$/.test(currentAcademicYear)) {
      showValidationError("academicYear");
      return;
    }
    if (!hasNotTransferred) {
      showValidationError("transfer");
      return;
    }

    setInvalidField(null);
    onContinue({
      programVersionId: selectedProgram.id,
      entryYear: selectedProgram.entry_year,
      currentAcademicYear,
      currentTerm,
      campus,
      goal,
    });
  }

  return (
    <main className="workspace-app min-h-screen">
      <div className="workspace-raised workspace-divider border-b">
        <div className="workspace-secondary-text mx-auto flex max-w-[1180px] items-start gap-2 px-5 py-3 text-sm sm:items-center sm:px-8">
          <MotionGlyph variant="notice" />
          <div className="flex flex-1 flex-wrap gap-x-2 gap-y-1 sm:flex-nowrap">
            <span className="w-full sm:w-auto">无需提供账号或密码</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="w-full sm:w-auto">不读取或分析成绩</span>
            <span aria-hidden="true" className="hidden sm:inline">·</span>
            <span className="w-full sm:w-auto">本次使用期间，课程记录仅保留在当前浏览器标签页</span>
          </div>
        </div>
      </div>

      <div className="mx-auto grid w-full max-w-[1180px] gap-8 px-5 py-8 sm:px-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_19rem] lg:gap-12">
        <section aria-labelledby="setup-title">
          <header className="workspace-divider border-b pb-6">
            <p className="workspace-muted-text mb-2 text-xs font-semibold uppercase">个人设置</p>
            <h1 id="setup-title" className="editorial-heading text-3xl font-normal text-[var(--text-primary)] sm:text-4xl">
              设置本次选课分析
            </h1>
            <p className="workspace-secondary-text mt-3 max-w-2xl text-sm leading-6">
              先确认培养方案与当前学期，后续课程建议会据此计算。
            </p>
          </header>

          <form noValidate className="mt-7 grid gap-6" onSubmit={handleSubmit}>
            <label className="grid gap-2 text-sm font-medium text-[var(--text-primary)]">
              培养方案
              <select
                required
                aria-label="培养方案"
                aria-describedby={invalidField === "program" ? "program-help program-error" : "program-help"}
                aria-invalid={invalidField === "program"}
                className={inputClass}
                disabled={loading}
                ref={programRef}
                value={programVersionId}
                onChange={(event) => {
                  setProgramVersionId(event.target.value);
                  if (invalidField === "program") setInvalidField(null);
                }}
              >
                <option value="">请选择培养方案</option>
                {programs.map((program) => (
                  <option key={program.id} value={program.id}>
                    {program.major} · {program.entry_year}级 · {program.revision}
                  </option>
                ))}
              </select>
              <span id="program-help" className="workspace-muted-text text-xs font-normal">
                入学年份会随所选培养方案自动确定。
              </span>
              {invalidField === "program" ? (
                <span id="program-error" className="text-xs font-normal text-[var(--status-error-text)]" role="alert">
                  请选择培养方案
                </span>
              ) : null}
            </label>

            {loading ? (
              <p className="workspace-secondary-text flex items-center gap-2 text-sm" role="status">
                <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
                正在加载培养方案
              </p>
            ) : null}

            {!loading && loadError ? (
              <div className="flex items-center justify-between gap-4 border-y border-[var(--status-error-border)] bg-[var(--status-error-bg)] px-3 py-3 text-sm text-[var(--status-error-text)]" role="alert">
                <span>培养方案加载失败，请重试</span>
                <button
                  type="button"
                  className="flex h-8 shrink-0 items-center gap-1.5 rounded-md border border-[var(--status-error-border)] px-2.5 text-sm hover:opacity-80"
                  onClick={onRetryPrograms}
                >
                  <RotateCw aria-hidden="true" className="h-3.5 w-3.5" />
                  重新加载培养方案
                </button>
              </div>
            ) : null}

            <label className="grid gap-2 text-sm font-medium text-[var(--text-primary)]">
              当前学年
              <input
                required
                aria-describedby={invalidField === "academicYear" ? "academic-year-error" : undefined}
                aria-invalid={invalidField === "academicYear"}
                className={inputClass}
                inputMode="text"
                pattern="\d{4}-\d{4}"
                placeholder="YYYY-YYYY"
                ref={academicYearRef}
                value={currentAcademicYear}
                onChange={(event) => {
                  setCurrentAcademicYear(event.target.value);
                  if (invalidField === "academicYear") setInvalidField(null);
                }}
              />
              {invalidField === "academicYear" ? (
                <span id="academic-year-error" className="text-xs font-normal text-[var(--status-error-text)]" role="alert">
                  请按 YYYY-YYYY 格式填写当前学年
                </span>
              ) : null}
            </label>

            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-[var(--text-primary)]">当前学期</legend>
              <div className="grid grid-cols-2 rounded-md border border-[var(--divider)] bg-[var(--surface-raised)] p-0.5">
                <RadioChoice
                  checked={currentTerm === 1}
                  label="第一学期"
                  name="current-term"
                  value="1"
                  onChange={() => setCurrentTerm(1)}
                />
                <RadioChoice
                  checked={currentTerm === 2}
                  label="第二学期"
                  name="current-term"
                  value="2"
                  onChange={() => setCurrentTerm(2)}
                />
              </div>
            </fieldset>

            <label className="grid gap-2 text-sm font-medium text-[var(--text-primary)]">
              校区
              <select
                required
                className={inputClass}
                value={campus}
                onChange={(event) => setCampus(event.target.value as StudentProfile["campus"])}
              >
                <option value="WEIGANG">卫岗校区</option>
                <option value="PUKOU">浦口校区</option>
                <option value="BINJIANG">滨江校区</option>
              </select>
            </label>

            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-[var(--text-primary)]">本次目标</legend>
              <div className="grid grid-cols-1 rounded-md border border-[var(--divider)] bg-[var(--surface-raised)] p-0.5 sm:grid-cols-3">
                <RadioChoice
                  checked={goal === "NORMAL"}
                  label="常规选课"
                  name="goal"
                  value="NORMAL"
                  onChange={() => setGoal("NORMAL")}
                />
                <RadioChoice
                  checked={goal === "RECOMMENDATION_TRACK"}
                  label="保研规划"
                  name="goal"
                  value="RECOMMENDATION_TRACK"
                  onChange={() => setGoal("RECOMMENDATION_TRACK")}
                />
                <RadioChoice
                  checked={goal === "UNDECIDED"}
                  label="尚未确定"
                  name="goal"
                  value="UNDECIDED"
                  onChange={() => setGoal("UNDECIDED")}
                />
              </div>
            </fieldset>

            <div className="workspace-divider border-y py-4">
              <label className="workspace-secondary-text flex items-start gap-3 text-sm leading-6">
                <input
                  required
                  aria-describedby={invalidField === "transfer" ? "transfer-error" : undefined}
                  aria-invalid={invalidField === "transfer"}
                  aria-label="未发生转专业"
                  checked={hasNotTransferred}
                  className="mt-1 h-4 w-4 rounded border-[var(--text-muted)] bg-[var(--surface-raised)] text-[var(--action-bg)] focus:ring-[var(--action-bg)]"
                  ref={transferRef}
                  type="checkbox"
                  onChange={(event) => {
                    setHasNotTransferred(event.target.checked);
                    if (invalidField === "transfer") setInvalidField(null);
                  }}
                />
                <span>我确认未发生转专业。当前版本暂不支持转专业后的方案匹配。</span>
              </label>
              {invalidField === "transfer" ? (
                <span id="transfer-error" className="mt-2 block text-xs text-[var(--status-error-text)]" role="alert">
                  当前版本暂不支持转专业后的方案匹配
                </span>
              ) : null}
            </div>

            <div className="workspace-divider flex flex-col-reverse gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-h-5 text-sm" />
              <button
                className="workspace-primary-action flex items-center justify-center gap-2 px-4 text-sm font-medium transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                disabled={loading || programs.length === 0}
                type="submit"
              >
                继续
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </form>
        </section>

        <aside className="workspace-divider border-y py-6 lg:border-y-0 lg:border-l lg:pl-8" aria-labelledby="relationship-title">
          <div className="flex items-center gap-2 text-[var(--text-primary)]">
            <Network aria-hidden="true" className="h-4 w-4" />
            <h2 id="relationship-title" className="text-sm font-semibold">课程关系</h2>
          </div>
          <p className="workspace-secondary-text mt-3 text-sm leading-6">分析会把培养方案与本次课程记录放在同一条关系链中核对。</p>
          <div className="mt-6 grid gap-0 text-sm">
            {[
              ["培养方案", "读取培养方案中的课程要求"],
              ["已修课程", "确认已完成的课程"],
              ["本轮选课", "整理本学期计划"],
              ["课程建议", "生成可执行的选课建议"],
            ].map(([label, detail], index) => (
              <div key={label} className="relative grid grid-cols-[1.75rem_1fr] gap-3 pb-5 last:pb-0">
                {index < 3 ? <span aria-hidden="true" className="absolute left-[0.84rem] top-7 h-[calc(100%-0.25rem)] border-l border-dashed border-[var(--text-muted)]" /> : null}
                <span className="relative z-10 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--text-muted)] bg-[var(--surface-page)] text-[var(--text-primary)]">
                  {index + 1}
                </span>
                <div className="pt-0.5">
                  <p className="font-medium text-[var(--text-primary)]">{label}</p>
                  <p className="workspace-muted-text mt-1 text-xs leading-5">{detail}</p>
                </div>
              </div>
            ))}
          </div>
          <div className="workspace-divider workspace-secondary-text mt-6 flex items-center gap-2 border-t pt-4 text-xs leading-5">
            <GraduationCap aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
            课程记录会在后续步骤由你导入并确认。
          </div>
          <p className="workspace-muted-text mt-3 text-xs leading-5">仅供课程规划参考，不替代学校正式毕业审核</p>
          <PlannerLineArt variant="path" />
        </aside>
      </div>
    </main>
  );
}
