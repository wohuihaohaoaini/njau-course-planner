import type { components } from "./generated";

export type AnalysisRequest = components["schemas"]["AnalysisRequest"];
export type AnalysisResponse = components["schemas"]["AnalysisResponse"];

const apiBaseUrl = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export async function analyzeCoursePlan(
  input: AnalysisRequest,
): Promise<AnalysisResponse> {
  const response = await fetch(
    `${apiBaseUrl}/api/v1/analysis/course-plan`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input),
    },
  );

  if (!response.ok) {
    throw new Error("课程规则分析失败");
  }

  return response.json() as Promise<AnalysisResponse>;
}
