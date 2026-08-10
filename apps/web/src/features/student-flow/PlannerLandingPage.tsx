"use client";

import { Bug } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { FeedbackDialog } from "./FeedbackDialog";
import { ThemeToggle } from "./ThemeToggle";


const toastDurationMs = 2500;

export type PlannerLandingPageProps = {
  onStart: () => void;
};

export function PlannerLandingPage({
  onStart,
}: PlannerLandingPageProps) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const toastTimerRef = useRef<number | null>(null);
  const feedbackButtonRef = useRef<HTMLButtonElement>(null);

  function replaceToast(message: string) {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }

    setToastMessage(message);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, toastDurationMs);
  }

  function handleCopyResult(copied: boolean) {
    replaceToast(copied
      ? "邮箱已复制，可用于提交反馈或 Bug。"
      : "无法自动复制，请选中邮箱后按 Ctrl+C。");
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  return (
    <div className="planner-landing">
      <header className="planner-landing-header">
        <p className="planner-landing-mark">NJAU 辅助指南</p>
        <div className="planner-landing-actions">
          <ThemeToggle />
          <button
            className="planner-landing-feedback"
            ref={feedbackButtonRef}
            type="button"
            onClick={() => setFeedbackOpen(true)}
          >
            <Bug aria-hidden="true" />
            反馈 / 报 Bug
          </button>
        </div>
      </header>

      <main className="planner-landing-main">
        <div className="planner-landing-content">
          <h1 className="planner-landing-title">南农选课辅助指南</h1>
          <p className="planner-landing-description">
            帮你把培养方案、已修课程和当前选课状态放在一起，重点看自己需要选择的课程与学期建议。
          </p>
          <button
            className="planner-landing-start"
            type="button"
            onClick={onStart}
          >
            开始规划
          </button>
          <p className="planner-landing-disclaimer">
            本工具仅供规划参考，最终以学校培养方案和选课系统为准。
          </p>
        </div>
      </main>
      <FeedbackDialog
        onClose={() => setFeedbackOpen(false)}
        onCopyResult={handleCopyResult}
        open={feedbackOpen}
        returnFocusRef={feedbackButtonRef}
      />
      {toastMessage ? (
        <div
          className="planner-landing-toast"
          role="status"
          aria-live="polite"
        >
          {toastMessage}
        </div>
      ) : null}
    </div>
  );
}
