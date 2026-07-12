"use client";

import { useState } from "react";

import {
  analyzeCoursePlan,
  type AnalysisRequest,
  type AnalysisResponse,
} from "@/lib/api/client";


const SAMPLE_REQUEST: AnalysisRequest = {
  program_version_id: "ecology-2024",
  goal: "NORMAL",
  current_academic_year: "2025-2026",
  current_term: 2,
  courses: [
    {
      record_id: "writing",
      course_name: "中文写作",
      credits: 1,
      academic_year: "2024-2025",
      term: 1,
      source_attribute: "选修",
      source_system: "文学艺术",
      status: "COMPLETED",
      selection_mode: "AUTO_PRELOADED",
    },
    {
      record_id: "opera",
      course_name: "京剧鉴赏",
      credits: 1,
      academic_year: "2024-2025",
      term: 2,
      source_system: "文学艺术",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
    {
      record_id: "social",
      course_name: "人与社会",
      credits: 1,
      academic_year: "2025-2026",
      term: 1,
      source_system: "社会分析",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
    {
      record_id: "philosophy",
      course_name: "系统科学概论",
      credits: 1,
      academic_year: "2025-2026",
      term: 2,
      source_system: "哲学方法",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
    {
      record_id: "science",
      course_name: "畜牧概论",
      credits: 2,
      academic_year: "2024-2025",
      term: 2,
      source_system: "科学探索",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
    {
      record_id: "foreign",
      course_name: "英美文化",
      credits: 1,
      academic_year: "2025-2026",
      term: 2,
      source_system: "外国文化",
      status: "COMPLETED",
      selection_mode: "LOTTERY",
    },
  ],
};


type Props = {
  analyze?: (input: AnalysisRequest) => Promise<AnalysisResponse>;
};


function isPositiveDecimal(value: string): boolean {
  // Only the mantissa determines whether a Decimal value is zero.
  const mantissa = value.split(/[eE]/, 1)[0] ?? "";
  return !mantissa.startsWith("-") && /[1-9]/.test(mantissa);
}


export function RuleCheckPanel({
  analyze = analyzeCoursePlan,
}: Props) {
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function runExample() {
    setResult(null);
    setLoading(true);
    setError(null);
    try {
      setResult(await analyze(SAMPLE_REQUEST));
    } catch {
      setError("规则示例运行失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section>
      <button type="button" onClick={runExample} disabled={loading}>
        {loading ? "正在分析" : "运行规则示例"}
      </button>

      {error ? <p role="alert">{error}</p> : null}

      {result ? (
        <ul>
          {result.progress
            .filter(
              (item) =>
                item.missing_courses > 0 ||
                isPositiveDecimal(item.missing_credits),
            )
            .map((item) => (
              <li key={item.requirement_id}>
                <strong>{item.name}</strong>
                <span>
                  还缺 {item.missing_courses} 门 /{" "}
                  {String(item.missing_credits)} 学分
                </span>
              </li>
            ))}
        </ul>
      ) : null}
    </section>
  );
}
