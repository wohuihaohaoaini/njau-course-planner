import { afterEach, expect, test, vi } from "vitest";

import type {
  AnalysisRequest,
  AnalysisResponse,
  OfferingCatalogResponse,
  OfferingQuery,
  ProgramSummary,
} from "./client";


const request: AnalysisRequest = {
  program_version_id: "ecology-2024",
  goal: "NORMAL",
  current_academic_year: "2025-2026",
  current_term: 2,
  courses: [],
};

const response: AnalysisResponse = {
  program_version_id: "ecology-2024",
  rule_version: "2025.3+2024-2025-1",
  progress: [],
  recommendations: [],
  unresolved_courses: [],
};

const programs: ProgramSummary[] = [
  {
    id: "ecology-2024",
    college: "资源与环境科学学院",
    major: "生态学",
    entry_year: 2024,
    revision: "2025.3",
  },
];

const offeringCatalog: OfferingCatalogResponse = {
  academic_year: "2025-2026",
  term: 1,
  campus: "BINJIANG",
  status: "AVAILABLE",
  source_versions: ["2025-2026-1"],
  offerings: [],
};


afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});


test("uses the configured API base URL without a trailing slash", async () => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.example.test/");
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(response), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const { analyzeCoursePlan } = await import("./client");
  await expect(analyzeCoursePlan(request)).resolves.toEqual(response);

  expect(fetchMock).toHaveBeenCalledWith(
    "https://api.example.test/api/v1/analysis/course-plan",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    },
  );
});


test("uses the local API base URL when no public API base URL is configured", async () => {
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(response), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const { analyzeCoursePlan } = await import("./client");
  await analyzeCoursePlan(request);

  expect(fetchMock).toHaveBeenCalledWith(
    "http://localhost:8000/api/v1/analysis/course-plan",
    expect.any(Object),
  );
});


test("throws when the API response is not successful", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

  const { analyzeCoursePlan } = await import("./client");

  await expect(analyzeCoursePlan(request)).rejects.toThrow();
});

test("loads published programs with an exact GET request", async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(programs), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const { listPrograms } = await import("./client");
  await expect(listPrograms()).resolves.toEqual(programs);

  expect(fetchMock).toHaveBeenCalledWith(
    "http://localhost:8000/api/v1/programs",
  );
});

test("throws the published programs error when the API response is not successful", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 500 })));

  const { listPrograms } = await import("./client");

  await expect(listPrograms()).rejects.toThrow("培养方案列表加载失败");
});

test("serializes an exact offering query with URLSearchParams", async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(offeringCatalog), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const query: OfferingQuery = {
    academicYear: "2025-2026",
    term: 1,
    campus: "BINJIANG",
    profile: "CULTURAL_QUALITY_ELECTIVE",
  };
  const { listOfferings } = await import("./client");

  await expect(listOfferings(query)).resolves.toEqual(offeringCatalog);

  expect(fetchMock).toHaveBeenCalledWith(
    "http://localhost:8000/api/v1/offerings?academic_year=2025-2026&term=1&campus=BINJIANG&profile=CULTURAL_QUALITY_ELECTIVE",
  );
});

test("encodes offering query values through URLSearchParams", async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(offeringCatalog), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const { listOfferings } = await import("./client");
  await listOfferings({
    academicYear: "2025-2026 & special",
    term: 2,
    campus: "PUKOU",
  });

  expect(fetchMock).toHaveBeenCalledWith(
    "http://localhost:8000/api/v1/offerings?academic_year=2025-2026+%26+special&term=2&campus=PUKOU",
  );
});

test("throws a catalog-specific error when the offering response is not successful", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 503 })));

  const { listOfferings } = await import("./client");

  await expect(
    listOfferings({ academicYear: "2025-2026", term: 1, campus: "BINJIANG" }),
  ).rejects.toThrow("当前学期开课目录加载失败");
});
