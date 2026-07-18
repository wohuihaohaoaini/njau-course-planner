"use client";

import { Search } from "lucide-react";
import { useMemo, useState, type Ref } from "react";

import type { AnalysisResponse, OfferingCatalogResponse, OfferingProfile } from "@/lib/api/client";

type Props = {
  response: OfferingCatalogResponse;
  result: AnalysisResponse;
  titleRef?: Ref<HTMLHeadingElement>;
};

type ProfileGroup = {
  profile: OfferingProfile;
  requirementSuffix: string;
  title: string;
  risk: string;
};

const INITIAL_ROWS = 12;

const campusLabels: Record<string, string> = {
  WEIGANG: "卫岗校区",
  PUKOU: "浦口校区",
  BINJIANG: "滨江校区",
};

const profileGroups: readonly ProfileGroup[] = [
  {
    profile: "CULTURAL_QUALITY_ELECTIVE",
    requirementSuffix: "cultural-quality",
    title: "文化素质选修",
    risk: "文化素质与跨专业课程可能需要抽签，请以中签结果为准。",
  },
  {
    profile: "PROFESSOR_OPEN_RESEARCH",
    requirementSuffix: "professor-open-research",
    title: "教授开放研究",
    risk: "教授开放研究课程需向开课教师确认，不保证可选。",
  },
  {
    profile: "OTHER_MAJOR_RECOMMENDED_ELECTIVE",
    requirementSuffix: "other-major-recommended",
    title: "跨专业推荐选修",
    risk: "文化素质与跨专业课程可能需要抽签，请以中签结果为准。",
  },
];

function isStillMissing(value: string | number): boolean {
  const numericValue = Number(value);
  return Number.isFinite(numericValue) && numericValue > 0;
}

function activeProfileGroups(result: AnalysisResponse): readonly ProfileGroup[] {
  return profileGroups.filter((group) => result.progress.some((progress) => (
    progress.requirement_id.endsWith(`.${group.requirementSuffix}`)
    && (
      isStillMissing(progress.remaining_after_stable_credits)
      || progress.remaining_after_stable_courses > 0
    )
  )));
}

export function hasActiveOfferingGroups(result: AnalysisResponse): boolean {
  return activeProfileGroups(result).length > 0;
}

function displayValue(value: string | number | null | undefined): string {
  return value === null || value === undefined || value === "" ? "未标注" : String(value);
}

function sourceTerm(offering: OfferingCatalogResponse["offerings"][number]): string {
  if (!offering.academic_year || !offering.term) return "未标注";
  return `${offering.academic_year} 第${offering.term}学期`;
}

function offeringKey(offering: OfferingCatalogResponse["offerings"][number]): string {
  return [
    offering.profile,
    offering.course_code ?? "",
    offering.course_name,
    offering.section_number ?? "",
    offering.teacher ?? "",
    offering.campus,
    offering.academic_year,
    offering.term,
    offering.source_document,
    offering.source_version,
  ].join("|");
}

function OfferingRow({ offering }: { offering: OfferingCatalogResponse["offerings"][number] }) {
  const campusIsUnspecified = offering.campus === "CAMPUS_UNSPECIFIED";
  const campus = campusIsUnspecified
    ? "未标注"
    : campusLabels[offering.campus] ?? displayValue(offering.campus);

  return (
    <article className="grid gap-3 border-b border-[#e1e0db] py-4 last:border-b-0 sm:grid-cols-[minmax(12rem,1.1fr)_minmax(0,2fr)] sm:gap-6" data-testid="offering-row">
      <div className="min-w-0">
        <h4 className="break-words text-sm font-medium text-[#30312d]">{offering.course_name}</h4>
        <p className="mt-1 break-words text-xs text-[#74756f]">课程代码：{displayValue(offering.course_code)}</p>
      </div>
      <div className="grid min-w-0 grid-cols-2 gap-x-4 gap-y-2 text-xs leading-5 text-[#62635d] sm:grid-cols-3">
        <span>学分：{displayValue(offering.credits)}</span>
        <span>教师：{displayValue(offering.teacher)}</span>
        <span>课序号：{displayValue(offering.section_number)}</span>
        <span>校区：{campus}</span>
        <span>来源学期：{sourceTerm(offering)}</span>
        <span>来源：{displayValue(offering.source_document)}</span>
        <span>来源版本：{displayValue(offering.source_version)}</span>
      </div>
      {campusIsUnspecified && (
        <p className="text-xs leading-5 text-[#765522] sm:col-span-2">校区未标注，请在选课系统确认</p>
      )}
    </article>
  );
}

export function OfferingSuggestions({ response, result, titleRef }: Props) {
  const [search, setSearch] = useState("");
  const [expandedProfiles, setExpandedProfiles] = useState<ReadonlySet<OfferingProfile>>(new Set());
  const query = search.trim().toLocaleLowerCase();

  const activeGroups = useMemo(
    () => activeProfileGroups(result),
    [result],
  );

  if (activeGroups.length === 0) return null;

  if (response.status === "UNAVAILABLE") {
    return (
      <section className="w-full border-y border-[#d8d6cf] py-7 text-[#242421]" aria-labelledby="offering-suggestions-title">
        <h2 ref={titleRef} id="offering-suggestions-title" className="text-sm font-semibold text-[#343530]" tabIndex={-1}>本学期开课建议</h2>
        <p className="mt-3 text-sm leading-6 text-[#676862]">当前学期暂无已导入课程表</p>
      </section>
    );
  }

  return (
    <section className="w-full border-y border-[#d8d6cf] py-7 text-[#242421]" aria-labelledby="offering-suggestions-title">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 ref={titleRef} id="offering-suggestions-title" className="text-sm font-semibold text-[#343530]" tabIndex={-1}>本学期开课建议</h2>
          <p className="mt-2 text-sm leading-6 text-[#676862]">仅展示仍需完成的公开课程方向；请以选课系统和院系通知为准。</p>
        </div>
        <label className="relative block w-full sm:w-64">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#74756f]" />
          <span className="sr-only">搜索课程建议</span>
          <input
            className="h-9 w-full rounded-md border border-[#c9c9c4] bg-white py-2 pl-9 pr-3 text-sm text-[#353630] outline-none placeholder:text-[#888982] focus:border-[#4b7668] focus:ring-2 focus:ring-[#b9cdbc]"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="搜索课程、教师或代码"
          />
        </label>
      </div>

      <div className="mt-6 divide-y divide-[#d8d6cf] border-y border-[#d8d6cf]">
        {activeGroups.map((group) => {
          const matching = response.offerings.filter((offering) => (
            offering.profile === group.profile
            && (!query || [offering.course_name, offering.course_code, offering.teacher, offering.section_number]
              .filter((value): value is string => Boolean(value))
              .some((value) => value.toLocaleLowerCase().includes(query)))
          ));
          const isExpanded = expandedProfiles.has(group.profile);
          const visible = matching.slice(0, isExpanded ? matching.length : INITIAL_ROWS);

          return (
            <section key={group.profile} className="py-5" aria-label={`${group.title}课程建议`}>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
                <h3 id={`${group.profile}-title`} className="text-sm font-medium text-[#30312d]">{group.title}</h3>
                <p className="text-xs leading-5 text-[#765522]">{group.risk}</p>
              </div>
              {matching.length === 0 ? (
                <p className="mt-4 text-sm leading-6 text-[#74756f]">当前没有符合条件的开课课程</p>
              ) : (
                <div className="mt-3">
                  {visible.map((offering) => <OfferingRow key={offeringKey(offering)} offering={offering} />)}
                  {!isExpanded && matching.length > INITIAL_ROWS && (
                    <button
                      className="mt-4 h-9 rounded-md border border-[#c9c9c4] bg-white px-3 text-sm font-medium text-[#3d3e39] hover:bg-[#f2f2ef] focus:outline-none focus:ring-2 focus:ring-[#b9cdbc]"
                      type="button"
                      onClick={() => setExpandedProfiles((current) => new Set(current).add(group.profile))}
                    >
                      显示更多课程
                    </button>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
