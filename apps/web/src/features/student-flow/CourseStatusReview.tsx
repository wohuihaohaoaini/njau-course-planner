"use client";

import { ArrowLeft, ArrowRight, CheckCircle2 } from "lucide-react";
import { useState } from "react";

import type { ReviewedCourse } from "./contracts";


type Props = {
  courses: readonly ReviewedCourse[];
  onContinue: (courses: readonly ReviewedCourse[]) => void;
  onBack: () => void;
};

type CandidateChanges = Partial<ReviewedCourse["candidate"]>;

const inputClass =
  "mt-1 h-9 w-full rounded-md border border-[#c9c9c4] bg-white px-2 text-sm text-[#30312d] outline-none transition focus:border-[#447264] focus:ring-2 focus:ring-[#447264]/20";

function asCompleted(course: ReviewedCourse): ReviewedCourse {
  return {
    ...course,
    candidate: { ...course.candidate, source: "COMPLETED" },
    status: "COMPLETED",
    selectionMode: "UNKNOWN",
  };
}

function needsAttention(course: ReviewedCourse): boolean {
  return course.candidate.needsConfirmation || course.candidate.confidence !== "HIGH";
}


export function CourseStatusReview({ courses, onContinue, onBack }: Props) {
  const [reviewedCourses, setReviewedCourses] = useState<readonly ReviewedCourse[]>(() => courses.map(asCompleted));
  const displayedCourses = reviewedCourses
    .map((course, index) => ({ course, index }))
    .sort((left, right) => {
      const priority = Number(needsAttention(right.course)) - Number(needsAttention(left.course));
      return priority === 0 ? left.index - right.index : priority;
    });

  function updateCourse(index: number, changes: CandidateChanges) {
    setReviewedCourses((current) =>
      current.map((course, courseIndex) =>
        courseIndex === index
          ? asCompleted({ ...course, candidate: { ...course.candidate, ...changes } })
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
          请核对导入课程信息，确认后将按已完成课程进行课程规划检查。
        </p>
      </header>

      <section className="py-7" aria-labelledby="completed-courses-title">
        <div className="mb-4 flex items-center gap-2 text-[#42675a]">
          <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
          <h2 id="completed-courses-title" className="text-sm font-semibold text-[#343530]">已完成课程</h2>
        </div>
        {displayedCourses.length === 0 ? (
          <p className="text-sm text-[#74756f]">暂无已完成课程记录</p>
        ) : (
          <div className="divide-y divide-[#deded9] border-y border-[#deded9]">
            {displayedCourses.map(({ course, index }) => (
              <article key={`completed-course-${index}`} className="px-3 py-5 sm:px-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                  <label>
                    <span className="text-xs text-[#74756f]">课程名称</span>
                    <input
                      className={inputClass}
                      value={course.candidate.courseName}
                      onChange={(event) => updateCourse(index, { courseName: event.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-xs text-[#74756f]">学分</span>
                    <input
                      className={inputClass}
                      min="0"
                      step="0.5"
                      type="number"
                      value={course.candidate.credits ?? ""}
                      onChange={(event) => updateCourse(index, {
                        credits: event.target.value === "" ? undefined : Number(event.target.value),
                      })}
                    />
                  </label>
                  <label>
                    <span className="text-xs text-[#74756f]">学期</span>
                    <input
                      className={inputClass}
                      value={course.candidate.academicTerm ?? ""}
                      onChange={(event) => updateCourse(index, { academicTerm: event.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-xs text-[#74756f]">课程属性</span>
                    <input
                      className={inputClass}
                      value={course.candidate.courseAttribute ?? ""}
                      onChange={(event) => updateCourse(index, { courseAttribute: event.target.value })}
                    />
                  </label>
                  <label>
                    <span className="text-xs text-[#74756f]">课程体系</span>
                    <input
                      className={inputClass}
                      value={course.candidate.courseSystem ?? ""}
                      onChange={(event) => updateCourse(index, { courseSystem: event.target.value })}
                    />
                  </label>
                </div>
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
