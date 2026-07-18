"use client";

import { BookOpenCheck, CircleHelp, Lightbulb, RotateCcw } from "lucide-react";
import { useEffect, useRef } from "react";

import type { AnalysisResponse, OfferingCatalogResponse, ProgramSummary } from "@/lib/api/client";
import type { components } from "@/lib/api/generated";

import type { ReviewedCourse, StudentProfile } from "./contracts";
import { hasActiveOfferingGroups, OfferingSuggestions } from "./OfferingSuggestions";

export type OfferingState =
  | { kind: "IDLE" | "LOADING" }
  | { kind: "READY"; response: OfferingCatalogResponse }
  | { kind: "ERROR" };

type Props = {
  profile: StudentProfile;
  program: ProgramSummary;
  courses: readonly ReviewedCourse[];
  result: AnalysisResponse;
  offeringState: OfferingState;
  onRestart: () => void;
  onRetryOfferings: () => void;
};

type Evidence = components["schemas"]["Evidence"];
type RequirementProgress = components["schemas"]["RequirementProgress"];
type Recommendation = components["schemas"]["Recommendation"];

const actionLabels: Record<Recommendation["action"], string> = {
  CHECK_AUTO_PRELOADED: "只需核对",
  SELECT_REQUIRED_COURSE: "需要操作",
  WATCH_REQUIREMENT: "需要操作",
  PREPARE_LOTTERY_BACKUP: "准备备选",
  DEFER_TO_LATER_TERM: "以后关注",
};

const actionClasses: Record<Recommendation["action"], string> = {
  CHECK_AUTO_PRELOADED: "border-[#b9cdbc] bg-[#eff5ee] text-[#315f52]",
  SELECT_REQUIRED_COURSE: "border-[#d9c6a2] bg-[#fff8e8] text-[#765522]",
  WATCH_REQUIREMENT: "border-[#d9c6a2] bg-[#fff8e8] text-[#765522]",
  PREPARE_LOTTERY_BACKUP: "border-[#aac5d0] bg-[#eff7f8] text-[#315d6d]",
  DEFER_TO_LATER_TERM: "border-[#cfceca] bg-[#f2f2ef] text-[#5e5f59]",
};

const campusLabels = {
  WEIGANG: "卫岗校区",
  PUKOU: "浦口校区",
  BINJIANG: "滨江校区",
} satisfies Record<StudentProfile["campus"], string>;


function percentage(value: string, required: string): number {
  const numericValue = Number(value);
  const numericRequired = Number(required);
  if (!Number.isFinite(numericValue) || !Number.isFinite(numericRequired) || numericValue <= 0 || numericRequired <= 0) {
    return 0;
  }
  return Math.min(100, Math.max(0, (numericValue / numericRequired) * 100));
}

function creditAndCourseText(credits: string, courses: number): string {
  return `${credits} 学分 · ${courses} 门课程`;
}

function EvidenceDetails({ evidence, label }: { evidence: readonly Evidence[]; label: string }) {
  if (evidence.length === 0) return null;

  return (
    <details className="mt-3 border-t border-[#e1e0db] pt-3 text-xs text-[#666760]">
      <summary
        aria-label={label}
        className="cursor-pointer font-medium text-[#315f52] marker:text-[#315f52]"
      >
        查看依据
      </summary>
      <div className="mt-3 grid gap-3">
        {evidence.map((item, index) => (
          <dl key={`${item.rule_id}-${index}`} className="grid gap-2 sm:grid-cols-3 sm:gap-3">
            <div className="min-w-0">
              <dt className="text-[#7b7c75]">来源文件</dt>
              <dd className="mt-1 break-words text-[#42433e]">{item.source_document}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[#7b7c75]">版本</dt>
              <dd className="mt-1 break-words text-[#42433e]">{item.source_version}</dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[#7b7c75]">说明</dt>
              <dd className="mt-1 break-words text-[#42433e]">{item.explanation}</dd>
            </div>
          </dl>
        ))}
      </div>
    </details>
  );
}

function ProgressState({ label, credits, courses }: { label: string; credits: string; courses: number }) {
  return (
    <div className="min-w-0 border-l border-[#dddcd7] pl-3 first:border-l-0 first:pl-0">
      <dt className="text-xs text-[#74756f]">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-[#363731]">{creditAndCourseText(credits, courses)}</dd>
    </div>
  );
}

function RequirementRow({ progress, index }: { progress: RequirementProgress; index: number }) {
  if (progress.kind === "MANUAL_CHECKLIST") {
    return (
      <article className="border-b border-[#dddcd7] py-5 last:border-b-0" data-testid={`requirement-row-${index}`}>
        <h3 className="break-words font-medium text-[#30312d]">{progress.name}</h3>
        <p className="mt-3 w-fit border border-[#aac5d0] bg-[#eff7f8] px-2 py-1 text-xs font-medium text-[#315d6d]">人工核对</p>
        <p className="mt-3 text-sm leading-6 text-[#676862]">此项需人工核对，系统不会自动完成。</p>
        <EvidenceDetails
          evidence={progress.evidence}
          label={`查看第 ${index + 1} 项课程要求“${progress.name}”的依据`}
        />
      </article>
    );
  }

  const completedPercentage = percentage(progress.completed_credits, progress.required_credits);
  const progressLabel = `${progress.name}已完成进度`;

  return (
    <article className="border-b border-[#dddcd7] py-5 last:border-b-0" data-testid={`requirement-row-${index}`}>
      <div className="grid gap-5 lg:grid-cols-[minmax(12rem,0.85fr)_minmax(0,2fr)] lg:gap-8">
        <div className="min-w-0">
          <h3 className="break-words font-medium text-[#30312d]">{progress.name}</h3>
          <p className="mt-1 text-sm text-[#676862]">
            要求 {creditAndCourseText(progress.required_credits, progress.required_courses)}
          </p>
          <div
            aria-label={progressLabel}
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={Math.round(completedPercentage)}
            aria-valuetext={`已完成 ${Math.round(completedPercentage)}%`}
            className="mt-4 h-2 w-full overflow-hidden rounded-full bg-[#e6e5e0]"
            role="progressbar"
          >
            <div className="h-2 rounded-full bg-[#4b7668]" style={{ width: `${completedPercentage}%` }} />
          </div>
          <p className="mt-2 text-xs text-[#676862]">已完成 {Math.round(completedPercentage)}%</p>
        </div>

        <dl className="grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2 xl:grid-cols-4">
          <ProgressState label="已完成" credits={progress.completed_credits} courses={progress.completed_courses} />
          <ProgressState label="稳定已选预计" credits={progress.stable_projected_credits} courses={progress.stable_projected_courses} />
          <ProgressState label="待中签预计" credits={progress.lottery_projected_credits} courses={progress.lottery_projected_courses} />
          <ProgressState label="仍需完成" credits={progress.missing_credits} courses={progress.missing_courses} />
        </dl>
      </div>
      <p className="mt-4 text-xs leading-5 text-[#74756f]">
        稳定已选后仍需 {creditAndCourseText(progress.remaining_after_stable_credits, progress.remaining_after_stable_courses)}；待中签成功后仍需 {creditAndCourseText(progress.remaining_if_lottery_wins_credits, progress.remaining_if_lottery_wins_courses)}。
      </p>
      <EvidenceDetails
        evidence={progress.evidence}
        label={`查看第 ${index + 1} 项课程要求“${progress.name}”的依据`}
      />
    </article>
  );
}

function RecommendationRow({
  index,
  recommendation,
  targetRequirementName,
}: {
  index: number;
  recommendation: Recommendation;
  targetRequirementName: string;
}) {
  return (
    <article className="grid gap-3 border-b border-[#dddcd7] py-4 last:border-b-0 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-4" data-testid="recommendation-row">
      <span className={`h-fit w-fit rounded-[4px] border px-2 py-1 text-xs font-medium ${actionClasses[recommendation.action]}`}>
        {actionLabels[recommendation.action]}
      </span>
      <div className="min-w-0">
        <p className="break-words text-sm leading-6 text-[#353630]">{recommendation.reason}</p>
        <p className="mt-1 break-words text-xs text-[#74756f]">对应要求：{targetRequirementName}</p>
        <EvidenceDetails
          evidence={recommendation.evidence}
          label={`查看第 ${index + 1} 条建议“${recommendation.reason}”的依据`}
        />
      </div>
    </article>
  );
}

export function AnalysisDashboard({
  profile,
  program,
  courses,
  result,
  offeringState,
  onRestart,
  onRetryOfferings,
}: Props) {
  const requirementNames = new Map(
    result.progress.map((progress) => [progress.requirement_id, progress.name]),
  );
  const dashboardTitleRef = useRef<HTMLHeadingElement>(null);
  const offeringTitleRef = useRef<HTMLHeadingElement>(null);
  const retryFocusPendingRef = useRef(false);
  const hasActiveOfferings = hasActiveOfferingGroups(result);

  useEffect(() => {
    if (offeringState.kind !== "READY" || !retryFocusPendingRef.current) return;
    retryFocusPendingRef.current = false;
    (hasActiveOfferings ? offeringTitleRef.current : dashboardTitleRef.current)?.focus();
  }, [hasActiveOfferings, offeringState.kind]);

  function retryOfferings(event: React.MouseEvent<HTMLButtonElement>) {
    retryFocusPendingRef.current = event.currentTarget === document.activeElement;
    onRetryOfferings();
  }

  return (
    <section className="w-full text-[#242421]" aria-labelledby="analysis-dashboard-title">
      <header className="border-b border-[#d8d6cf] pb-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="mb-2 text-xs font-semibold uppercase text-[#58736a]">课程规划检查</p>
            <h1 ref={dashboardTitleRef} id="analysis-dashboard-title" className="editorial-heading text-3xl font-normal text-[#20201d] sm:text-4xl" tabIndex={-1}>
              课程修读进度
            </h1>
            <p className="mt-3 max-w-3xl text-sm leading-6 text-[#62635d]">
              {program.major} · {program.entry_year}级 · {program.revision}
            </p>
          </div>
          <button
            className="flex h-9 shrink-0 items-center justify-center gap-2 rounded-md border border-[#c9c9c4] bg-white px-3 text-sm font-medium text-[#3d3e39] hover:bg-[#f2f2ef]"
            type="button"
            onClick={onRestart}
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
            重新开始
          </button>
        </div>
        <div className="mt-5 flex flex-wrap gap-x-4 gap-y-2 border-t border-[#e0dfda] pt-4 text-xs leading-5 text-[#6a6b64]">
          <span>{profile.currentAcademicYear} 学年 第 {profile.currentTerm} 学期</span>
          <span>{campusLabels[profile.campus]}</span>
          <span>已核对课程 {courses.length} 门</span>
          <span>规则版本 {result.rule_version}</span>
        </div>
      </header>

      <section className="border-b border-[#d8d6cf] py-7" aria-labelledby="progress-title">
        <div className="mb-4 flex items-center gap-2 text-[#42675a]">
          <BookOpenCheck aria-hidden="true" className="h-4 w-4 shrink-0" />
          <h2 id="progress-title" className="text-sm font-semibold text-[#343530]">课程要求</h2>
        </div>
        <p className="mb-5 text-sm leading-6 text-[#676862]">待中签课程仅作为预计情景显示，不计入已完成。</p>
        {result.progress.length === 0 ? (
          <p className="border-y border-[#dddcd7] py-4 text-sm leading-6 text-[#74756f]">
            当前没有可显示的课程要求，请稍后重试或核对培养方案
          </p>
        ) : (
          <div className="border-y border-[#dddcd7]">
            {result.progress.map((progress, index) => (
              <RequirementRow key={`${progress.requirement_id}-${index}`} index={index} progress={progress} />
            ))}
          </div>
        )}
      </section>

      <section className="border-b border-[#d8d6cf] py-7" aria-labelledby="recommendations-title">
        <div className="mb-4 flex items-center gap-2 text-[#42675a]">
          <Lightbulb aria-hidden="true" className="h-4 w-4 shrink-0" />
          <h2 id="recommendations-title" className="text-sm font-semibold text-[#343530]">下一步建议</h2>
        </div>
        {result.recommendations.length === 0 ? (
          <p className="text-sm text-[#74756f]">当前没有需要新增处理的课程建议。</p>
        ) : (
          <div className="border-y border-[#dddcd7]">
            {result.recommendations.map((recommendation, index) => (
              <RecommendationRow
                key={`${recommendation.target_requirement_id}-${index}`}
                index={index}
                recommendation={recommendation}
                targetRequirementName={requirementNames.get(recommendation.target_requirement_id) ?? recommendation.target_requirement_id}
              />
            ))}
          </div>
        )}
      </section>

      {offeringState.kind === "READY" ? (
        <>
          <p className="sr-only" data-testid="offering-ready-status" role="status">
            {hasActiveOfferings ? "本学期开课建议已更新。" : "当前没有适用于未完成要求的本学期开课建议。"}
          </p>
          <OfferingSuggestions response={offeringState.response} result={result} titleRef={offeringTitleRef} />
        </>
      ) : null}
      {offeringState.kind === "LOADING" || offeringState.kind === "ERROR" ? (
        <section className="border-b border-[#d8d6cf] py-7" aria-label="本学期开课建议">
          {offeringState.kind === "LOADING" ? (
            <p className="text-sm text-[#74756f]" data-testid="offering-loading" role="status">正在加载本学期开课目录...</p>
          ) : (
            <p className="text-sm text-[#843f34]" data-testid="offering-error" role="alert">本学期开课目录加载失败，课程规划结果仍可继续查看。</p>
          )}
          <button
            className="mt-3 flex h-8 items-center gap-1.5 rounded-md border border-[#d9aaa0] bg-white px-2.5 text-sm hover:bg-[#fceae6] disabled:cursor-wait disabled:opacity-70"
            disabled={offeringState.kind === "LOADING"}
            type="button"
            onClick={retryOfferings}
          >
            {offeringState.kind === "LOADING" ? "正在加载开课目录" : "重试开课目录"}
          </button>
        </section>
      ) : null}

      <section className="border-b border-[#d8d6cf] py-7" aria-labelledby="unresolved-title">
        <div className="mb-4 flex items-center gap-2 text-[#5c6e82]">
          <CircleHelp aria-hidden="true" className="h-4 w-4 shrink-0" />
          <h2 id="unresolved-title" className="text-sm font-semibold text-[#343530]">待确认</h2>
        </div>
        {result.unresolved_courses.length === 0 ? (
          <p className="text-sm text-[#74756f]">暂无待确认课程。</p>
        ) : (
          <div className="divide-y divide-[#dddcd7] border-y border-[#dddcd7]">
            {result.unresolved_courses.map((course, index) => (
              <article key={`${course.record_id}-${index}`} className="grid gap-1 py-4 sm:grid-cols-[minmax(12rem,0.7fr)_minmax(0,2fr)] sm:gap-5">
                <h3 className="break-words text-sm font-medium text-[#353630]">{course.course_name}</h3>
                <p className="break-words text-sm leading-6 text-[#676862]">{course.reason}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      <p className="py-5 text-xs leading-5 text-[#6a6b64]">仅供课程规划参考，不替代学校正式毕业审核</p>
    </section>
  );
}
