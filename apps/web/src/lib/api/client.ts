import type { components } from "./generated";

export type AnalysisRequest = components["schemas"]["AnalysisRequest"];
export type AnalysisResponse = components["schemas"]["AnalysisResponse"];

export async function analyzeCoursePlan(
  input: AnalysisRequest,
): Promise<AnalysisResponse> {
  const response = await fetch(
    "http://localhost:8000/api/v1/analysis/course-plan",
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
