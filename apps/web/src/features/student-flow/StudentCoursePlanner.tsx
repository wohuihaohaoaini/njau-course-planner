"use client";

import { ArrowLeft, RotateCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from "react";

import { LocalCourseImportPanel } from "@/features/local-import/LocalCourseImportPanel";
import type { ImportedCourseCandidate, LocalImportResult } from "@/features/local-import/contracts";
import { analyzeCoursePlan, listOfferings, listPrograms, type AnalysisResponse, type OfferingQuery, type ProgramSummary } from "@/lib/api/client";

import { AnalysisDashboard, type OfferingState } from "./AnalysisDashboard";
import { CourseStatusReview } from "./CourseStatusReview";
import type { ReviewedCourse, StudentProfile } from "./contracts";
import { AnalysisInputError, buildAnalysisRequest, defaultReviewedCourses } from "./to-analysis-request";
import { StudentSetupPanel } from "./StudentSetupPanel";

export type StudentFlowStep = "SETUP" | "IMPORT" | "REVIEW" | "ANALYZING" | "RESULT";

export type StudentCoursePlannerImportProps = {
  initialResult?: LocalImportResult;
  onBack: () => void;
  onConfirm: (candidates: readonly Readonly<ImportedCourseCandidate>[]) => void;
  variant?: "standalone" | "embedded";
};

export type StudentCoursePlannerReviewProps = {
  courses: readonly ReviewedCourse[];
  onBack: () => void;
  onContinue: (courses: readonly ReviewedCourse[]) => void;
};

type AnalysisErrorState = {
  kind: "MAPPING" | "API";
  message: string;
};

type Props = {
  loadPrograms?: typeof listPrograms;
  loadOfferings?: typeof listOfferings;
  analyze?: typeof analyzeCoursePlan;
  ImportComponent?: ComponentType<StudentCoursePlannerImportProps>;
  ReviewComponent?: ComponentType<StudentCoursePlannerReviewProps>;
};

const stepLabels: readonly [StudentFlowStep, string][] = [
  ["SETUP", "设置"],
  ["IMPORT", "导入"],
  ["REVIEW", "确认状态"],
  ["ANALYZING", "课程规划检查"],
  ["RESULT", "结果"],
];

function keepConfirmedCourse(candidate: Readonly<ImportedCourseCandidate>): Readonly<ImportedCourseCandidate> {
  return {
    source: candidate.source,
    courseName: candidate.courseName,
    ...(candidate.credits === undefined ? {} : { credits: candidate.credits }),
    ...(candidate.academicTerm === undefined ? {} : { academicTerm: candidate.academicTerm }),
    ...(candidate.courseAttribute === undefined ? {} : { courseAttribute: candidate.courseAttribute }),
    ...(candidate.courseSystem === undefined ? {} : { courseSystem: candidate.courseSystem }),
    confidence: candidate.confidence,
    needsConfirmation: candidate.needsConfirmation,
    sourceReferences: candidate.sourceReferences.map((reference) => ({
      fileIndex: reference.fileIndex,
      ...(reference.rowIndex === undefined ? {} : { rowIndex: reference.rowIndex }),
      ...(reference.imageIndex === undefined ? {} : { imageIndex: reference.imageIndex }),
    })),
  };
}

function PlannerNavigation({ step }: { step: StudentFlowStep }) {
  return (
    <nav aria-label="课程规划步骤" className="border-b border-[#d8d6cf] bg-[#fcfbf7]">
      <ol className="mx-auto flex max-w-[1180px] overflow-x-auto px-5 sm:px-8">
        {stepLabels.map(([value, label], index) => (
          <li key={value} className="flex shrink-0 items-center text-sm">
            {index > 0 ? <span aria-hidden="true" className="mx-2 text-[#acaea7]">/</span> : null}
            <span
              aria-current={step === value ? "step" : undefined}
              className={step === value ? "block py-3 font-semibold text-[#24483e]" : "block py-3 text-[#73746e]"}
            >
              {label}
            </span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

function FlowFrame({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[#f7f6f1] text-[#242421]">
      <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-12">{children}</div>
    </main>
  );
}

function focusElement(target: HTMLElement | null) {
  if (!target) return;
  target.tabIndex = -1;
  target.focus();
}

function ResultInvariantFallback({ onRestart }: { onRestart: () => void }) {
  return (
    <section aria-labelledby="result-invariant-title" className="border-y border-[#d8d6cf] py-8">
      <h1 id="result-invariant-title" className="editorial-heading text-3xl font-normal text-[#20201d] sm:text-4xl">
        结果暂不可显示
      </h1>
      <p className="mt-4 text-sm text-[#843f34]" role="alert">
        结果与当前培养方案不一致，请重新开始课程规划检查。
      </p>
      <button
        className="mt-5 flex h-9 items-center gap-1.5 rounded-md border border-[#c9c9c4] bg-white px-3 text-sm text-[#3d3e39] hover:bg-[#f2f2ef]"
        type="button"
        onClick={onRestart}
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" />
        重新开始
      </button>
    </section>
  );
}

export function StudentCoursePlanner({
  loadPrograms = listPrograms,
  loadOfferings = listOfferings,
  analyze = analyzeCoursePlan,
  ImportComponent = LocalCourseImportPanel,
  ReviewComponent = CourseStatusReview,
}: Props) {
  const [step, setStep] = useState<StudentFlowStep>("SETUP");
  const [programs, setPrograms] = useState<readonly ProgramSummary[]>([]);
  const [programsLoading, setProgramsLoading] = useState(true);
  const [programsError, setProgramsError] = useState<unknown>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [candidates, setCandidates] = useState<readonly Readonly<ImportedCourseCandidate>[]>([]);
  const [reviewedCourses, setReviewedCourses] = useState<readonly ReviewedCourse[]>([]);
  const [result, setResult] = useState<AnalysisResponse | null>(null);
  const [offeringState, setOfferingState] = useState<OfferingState>({ kind: "IDLE" });
  const [analysisError, setAnalysisError] = useState<AnalysisErrorState | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const mountedRef = useRef(false);
  const programRequestRef = useRef(0);
  const analysisRequestRef = useRef(0);
  const offeringRequestRef = useRef(0);
  const analysisInFlightRef = useRef<number | null>(null);
  const analysisAlertRef = useRef<HTMLElement | null>(null);
  const previousStepRef = useRef<StudentFlowStep | null>(null);
  const previousAnalysisErrorRef = useRef<AnalysisErrorState | null>(null);
  const previousProgramsErrorRef = useRef<unknown>(null);

  const loadPublishedPrograms = useCallback(async () => {
    if (!mountedRef.current) return;
    const request = ++programRequestRef.current;
    setProgramsLoading(true);
    setProgramsError(null);
    try {
      const nextPrograms = await loadPrograms();
      if (!mountedRef.current || request !== programRequestRef.current) return;
      setPrograms(nextPrograms);
    } catch (error) {
      if (!mountedRef.current || request !== programRequestRef.current) return;
      setProgramsError(error);
    } finally {
      if (mountedRef.current && request === programRequestRef.current) setProgramsLoading(false);
    }
  }, [loadPrograms]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      analysisRequestRef.current += 1;
      offeringRequestRef.current += 1;
      analysisInFlightRef.current = null;
    };
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadPublishedPrograms);
    return () => {
      programRequestRef.current += 1;
    };
  }, [loadPublishedPrograms]);

  useEffect(() => {
    const stepChanged = previousStepRef.current !== null && previousStepRef.current !== step;
    previousStepRef.current = step;
    if (!stepChanged) return;

    const main = rootRef.current?.querySelector<HTMLElement>("main");
    focusElement(main?.querySelector<HTMLElement>("h1") ?? main?.querySelector<HTMLElement>("[role='status']") ?? null);
  }, [step]);

  useEffect(() => {
    const newAnalysisError = analysisError !== null && previousAnalysisErrorRef.current !== analysisError;
    previousAnalysisErrorRef.current = analysisError;
    if (!newAnalysisError) return;

    focusElement(analysisAlertRef.current);
  }, [analysisError]);

  useEffect(() => {
    const newProgramsError = programsError !== null && previousProgramsErrorRef.current !== programsError;
    previousProgramsErrorRef.current = programsError;
    if (!newProgramsError || step !== "SETUP") return;

    const setupMain = rootRef.current?.querySelector<HTMLElement>("main");
    focusElement(setupMain?.querySelector<HTMLElement>("[role='alert']") ?? null);
  }, [programsError, step]);

  const selectedProgram = useMemo(
    () => programs.find((program) => program.id === profile?.programVersionId) ?? null,
    [profile?.programVersionId, programs],
  );
  const restoredImportResult = useMemo<LocalImportResult | undefined>(() => {
    if (candidates.length === 0) return undefined;
    const sourceCount = new Set(
      candidates.flatMap((candidate) => candidate.sourceReferences.map((reference) => reference.fileIndex)),
    ).size;
    return { candidates, warnings: [], sourceCount };
  }, [candidates]);

  const resetOfferings = useCallback(() => {
    offeringRequestRef.current += 1;
    setOfferingState({ kind: "IDLE" });
  }, []);

  const loadCurrentOfferings = useCallback((nextProfile: StudentProfile) => {
    const requestId = ++offeringRequestRef.current;
    const query: OfferingQuery = {
      academicYear: nextProfile.currentAcademicYear,
      term: nextProfile.currentTerm,
      campus: nextProfile.campus,
    };
    setOfferingState({ kind: "LOADING" });
    void Promise.resolve()
      .then(() => loadOfferings(query))
      .then(
        (response) => {
          if (!mountedRef.current || requestId !== offeringRequestRef.current) return;
          setOfferingState({ kind: "READY", response });
        },
        () => {
          if (!mountedRef.current || requestId !== offeringRequestRef.current) return;
          setOfferingState({ kind: "ERROR" });
        },
      );
  }, [loadOfferings]);

  const runAnalysis = useCallback((courses: readonly ReviewedCourse[]) => {
    if (!profile || analysisInFlightRef.current !== null) return;
    let request;
    try {
      request = buildAnalysisRequest(profile, courses);
    } catch (error) {
      setReviewedCourses(courses);
      setAnalysisError({
        kind: "MAPPING",
        message: error instanceof AnalysisInputError
          ? error.message
          : "课程信息无法用于分析，请返回导入步骤核对后再试。",
      });
      setStep("REVIEW");
      return;
    }

    const requestId = ++analysisRequestRef.current;
    analysisInFlightRef.current = requestId;
    resetOfferings();
    setReviewedCourses(courses);
    setAnalysisError(null);
    setResult(null);
    setStep("ANALYZING");
    void Promise.resolve()
      .then(() => analyze(request))
      .then(
        (nextResult) => {
          if (!mountedRef.current || requestId !== analysisRequestRef.current) return;
          setResult(nextResult);
          setStep("RESULT");
          loadCurrentOfferings(profile);
        },
        () => {
          if (!mountedRef.current || requestId !== analysisRequestRef.current) return;
          setAnalysisError({ kind: "API", message: "课程规则分析失败，请稍后重试" });
          setStep("REVIEW");
        },
      )
      .finally(() => {
        if (analysisInFlightRef.current === requestId) analysisInFlightRef.current = null;
      });
  }, [analyze, loadCurrentOfferings, profile, resetOfferings]);

  function handleSetupContinue(nextProfile: StudentProfile) {
    resetOfferings();
    setProfile(nextProfile);
    setAnalysisError(null);
    setResult(null);
    setStep("IMPORT");
  }

  function handleImportConfirm(nextCandidates: readonly Readonly<ImportedCourseCandidate>[]) {
    resetOfferings();
    const confirmedCandidates = nextCandidates.map(keepConfirmedCourse);
    setCandidates(confirmedCandidates);
    setReviewedCourses(defaultReviewedCourses(confirmedCandidates));
    setAnalysisError(null);
    setResult(null);
    setStep("REVIEW");
  }

  function restart() {
    analysisRequestRef.current += 1;
    analysisInFlightRef.current = null;
    resetOfferings();
    setProfile(null);
    setCandidates([]);
    setReviewedCourses([]);
    setResult(null);
    setAnalysisError(null);
    setStep("SETUP");
  }

  const resultIsValid = profile !== null
    && selectedProgram !== null
    && result !== null
    && result.program_version_id === profile.programVersionId;

  return (
    <div ref={rootRef} id="student-course-planner" className="min-h-screen bg-[#f7f6f1]">
      <PlannerNavigation step={step} />
      {step === "SETUP" ? (
        <StudentSetupPanel
          initialProfile={profile ?? undefined}
          loadError={programsError}
          loading={programsLoading}
          programs={programs}
          onContinue={handleSetupContinue}
          onRetryPrograms={() => void loadPublishedPrograms()}
        />
      ) : null}
      {step === "IMPORT" ? (
        <FlowFrame>
          <ImportComponent
            initialResult={restoredImportResult}
            variant="embedded"
            onBack={() => setStep("SETUP")}
            onConfirm={handleImportConfirm}
          />
        </FlowFrame>
      ) : null}
      {step === "REVIEW" ? (
        <FlowFrame>
          {analysisError ? (
            <aside ref={analysisAlertRef} className="mb-6 border-y border-[#dfc8c2] bg-[#fff7f5] px-3 py-3 text-sm text-[#843f34]" role="alert">
              <p>{analysisError.message}</p>
              {analysisError.kind === "MAPPING" ? <p className="mt-2">可返回导入步骤修改课程信息后再分析。</p> : null}
              <div className="mt-3 flex flex-wrap gap-3">
                <button className="flex h-8 items-center gap-1.5 rounded-md border border-[#d9aaa0] bg-white px-2.5 text-sm hover:bg-[#fceae6]" type="button" onClick={() => setStep("IMPORT")}>
                  <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                  返回导入修改课程信息
                </button>
                {analysisError.kind === "API" ? (
                  <button className="flex h-8 items-center gap-1.5 rounded-md border border-[#d9aaa0] bg-white px-2.5 text-sm hover:bg-[#fceae6]" type="button" onClick={() => runAnalysis(reviewedCourses)}>
                    <RotateCw aria-hidden="true" className="h-3.5 w-3.5" />
                    重试分析
                  </button>
                ) : null}
              </div>
            </aside>
          ) : null}
          <ReviewComponent courses={reviewedCourses} onBack={() => setStep("IMPORT")} onContinue={runAnalysis} />
        </FlowFrame>
      ) : null}
      {step === "ANALYZING" ? (
        <FlowFrame>
          <section aria-labelledby="analysis-pending-title" className="border-y border-[#d8d6cf] py-8">
            <p id="analysis-pending-title" className="text-sm text-[#4e6159]" role="status">正在进行课程规划检查</p>
            <button className="mt-4 flex h-9 items-center gap-1.5 rounded-md border border-[#c9c9c4] bg-white px-3 text-sm text-[#3d3e39] hover:bg-[#f2f2ef]" type="button" onClick={restart}>
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              重新开始
            </button>
          </section>
        </FlowFrame>
      ) : null}
      {step === "RESULT" ? (
        <FlowFrame>
          {resultIsValid ? (
            <AnalysisDashboard
              courses={reviewedCourses}
              offeringState={offeringState}
              onRestart={restart}
              onRetryOfferings={() => loadCurrentOfferings(profile)}
              profile={profile}
              program={selectedProgram}
              result={result}
            />
          ) : (
            <ResultInvariantFallback onRestart={restart} />
          )}
        </FlowFrame>
      ) : null}
    </div>
  );
}
