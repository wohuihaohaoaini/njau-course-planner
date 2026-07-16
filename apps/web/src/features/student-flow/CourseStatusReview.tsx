"use client";

import { ArrowLeft, ArrowRight, CheckCircle2, ListChecks } from "lucide-react";
import { useState } from "react";

import type { CourseStatus, ReviewedCourse, SelectionMode } from "./contracts";


type Props = {
  courses: readonly ReviewedCourse[];
  onContinue: (courses: readonly ReviewedCourse[]) => void;
  onBack: () => void;
};

type StatusChoice = {
  label: string;
  status: CourseStatus;
  selectionMode: SelectionMode;
};

const statusChoices: readonly StatusChoice[] = [
  { label: "本轮稳定选中", status: "SELECTED_STABLE", selectionMode: "SELF_SELECT" },
  { label: "待抽签", status: "LOTTERY_PENDING", selectionMode: "LOTTERY" },
  { label: "学校自动置入", status: "AUTO_PRELOADED", selectionMode: "AUTO_PRELOADED" },
  { label: "正在修读", status: "IN_PROGRESS", selectionMode: "SELF_SELECT" },
];

const choiceClass =
  "flex min-h-9 items-center justify-center rounded-[4px] px-2 text-center text-sm text-[#545650] transition hover:bg-white has-[:checked]:bg-white has-[:checked]:font-medium has-[:checked]:text-[#203f36] has-[:checked]:shadow-sm focus-within:ring-2 focus-within:ring-[#447264]/30";


function CourseProvenance({ course }: { course: ReviewedCourse }) {
  return (
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      <div>
        <dt className="text-xs text-[#74756f]">课程属性</dt>
        <dd className="mt-1 text-[#353630]">{course.candidate.courseAttribute ?? "未提供"}</dd>
      </div>
      <div>
        <dt className="text-xs text-[#74756f]">课程体系</dt>
        <dd className="mt-1 text-[#353630]">{course.candidate.courseSystem ?? "未提供"}</dd>
      </div>
    </dl>
  );
}


export function CourseStatusReview({ courses, onContinue, onBack }: Props) {
  const [reviewedCourses, setReviewedCourses] = useState<readonly ReviewedCourse[]>(courses);
  const completedCourses = reviewedCourses
    .map((course, index) => ({ course, index }))
    .filter(({ course }) => course.candidate.source === "COMPLETED");
  const currentCourses = reviewedCourses
    .map((course, index) => ({ course, index }))
    .filter(({ course }) => course.candidate.source === "CURRENT_SELECTION");

  function updateCurrentCourse(index: number, choice: StatusChoice) {
    setReviewedCourses((current) =>
      current.map((course, courseIndex) =>
        courseIndex === index
          ? { ...course, status: choice.status, selectionMode: choice.selectionMode }
          : course,
      ),
    );
  }

  return (
    <section className="text-[#242421]" aria-labelledby="course-status-review-title">
      <header className="border-b border-[#d8d8d4] pb-6">
        <button
          type="button"
          className="mb-4 flex h-8 items-center gap-1.5 rounded-md px-2 text-sm text-[#315f52] hover:bg-[#e8eeeb]"
          onClick={onBack}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          返回上一步
        </button>
        <p className="mb-2 text-xs font-semibold uppercase text-[#58736a]">课程记录确认</p>
        <h1 id="course-status-review-title" className="editorial-heading text-3xl font-normal text-[#20201d] sm:text-4xl">
          确认课程状态
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#676862]">
          请核对已完成课程与本学期课程的状态，再继续课程规划检查。
        </p>
      </header>

      <section className="border-b border-[#d8d8d4] py-7" aria-labelledby="completed-courses-title">
        <div className="mb-4 flex items-center gap-2 text-[#42675a]">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
          <h2 id="completed-courses-title" className="text-sm font-semibold text-[#343530]">已完成课程</h2>
        </div>
        {completedCourses.length === 0 ? (
          <p className="text-sm text-[#74756f]">暂无已完成课程记录</p>
        ) : (
          <div className="divide-y divide-[#deded9] border-y border-[#deded9]">
            {completedCourses.map(({ course, index }) => (
              <article key={`completed-course-${index}`} className="grid gap-4 px-3 py-4 sm:grid-cols-[minmax(12rem,1fr)_minmax(18rem,2fr)] sm:px-4">
                <div>
                  <h3 className="font-medium text-[#30312d]">{course.candidate.courseName}</h3>
                  <p className="mt-1 text-sm text-[#42675a]">已确认完成</p>
                </div>
                <CourseProvenance course={course} />
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="py-7" aria-labelledby="current-courses-title">
        <div className="mb-4 flex items-center gap-2 text-[#42675a]">
          <ListChecks aria-hidden="true" className="h-4 w-4" />
          <h2 id="current-courses-title" className="text-sm font-semibold text-[#343530]">本学期课程</h2>
        </div>
        {currentCourses.length === 0 ? (
          <p className="text-sm text-[#74756f]">暂无本学期课程记录</p>
        ) : (
          <div className="divide-y divide-[#deded9] border-y border-[#deded9]">
            {currentCourses.map(({ course, index }) => (
              <article key={`${course.candidate.courseName}-${index}`} className="px-3 py-5 sm:px-4">
                <div className="grid gap-4 lg:grid-cols-[minmax(12rem,1fr)_minmax(18rem,2fr)]">
                  <h3 className="font-medium text-[#30312d]">{course.candidate.courseName}</h3>
                  <CourseProvenance course={course} />
                </div>
                <fieldset className="mt-5">
                  <legend className="mb-2 text-xs text-[#74756f]">课程状态</legend>
                  <div className="grid grid-cols-1 rounded-md border border-[#d8d6cf] bg-[#eeeee9] p-0.5 sm:grid-cols-2 lg:grid-cols-4">
                    {statusChoices.map((choice) => (
                      <label key={choice.status} className={choiceClass}>
                        <input
                          aria-label={`${choice.label} ${course.candidate.courseName}`}
                          checked={course.status === choice.status && course.selectionMode === choice.selectionMode}
                          className="sr-only"
                          name={`course-status-${index}`}
                          type="radio"
                          value={choice.status}
                          onChange={() => updateCurrentCourse(index, choice)}
                        />
                        {choice.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </article>
            ))}
          </div>
        )}
      </section>

      <div className="flex flex-col-reverse gap-3 border-t border-[#d8d8d4] pt-5 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          className="flex h-10 items-center justify-center gap-2 rounded-md border border-[#c9c9c4] bg-white px-4 text-sm font-medium text-[#3d3e39] hover:bg-[#f2f2ef]"
          onClick={onBack}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          返回上一步
        </button>
        <button
          type="button"
          className="flex h-10 items-center justify-center gap-2 rounded-md bg-[#242421] px-4 text-sm font-medium text-white transition hover:bg-[#3c3c37]"
          onClick={() => onContinue(reviewedCourses)}
        >
          继续
          <ArrowRight aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
