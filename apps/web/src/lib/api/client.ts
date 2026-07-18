import type { components } from "./generated";

export type AnalysisRequest = components["schemas"]["AnalysisRequest"];
export type AnalysisResponse = components["schemas"]["AnalysisResponse"];
export type OfferingCatalogResponse = components["schemas"]["OfferingCatalogResponse"];
export type OfferingProfile = components["schemas"]["OfferingProfile"];
export type ProgramSummary = components["schemas"]["ProgramSummary"];

export type OfferingQuery = {
  academicYear: string;
  term: 1 | 2;
  campus: "WEIGANG" | "PUKOU" | "BINJIANG";
  profile?: OfferingProfile;
};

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

export async function listPrograms(): Promise<ProgramSummary[]> {
  const response = await fetch(`${apiBaseUrl}/api/v1/programs`);
  if (!response.ok) throw new Error("培养方案列表加载失败");
  return response.json() as Promise<ProgramSummary[]>;
}

export async function listOfferings(
  query: OfferingQuery,
): Promise<OfferingCatalogResponse> {
  const search = new URLSearchParams({
    academic_year: query.academicYear,
    term: String(query.term),
    campus: query.campus,
  });
  if (query.profile) search.set("profile", query.profile);

  const response = await fetch(`${apiBaseUrl}/api/v1/offerings?${search}`);
  if (!response.ok) throw new Error("当前学期开课目录加载失败");
  return response.json() as Promise<OfferingCatalogResponse>;
}
