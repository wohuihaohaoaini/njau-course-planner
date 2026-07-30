"use client";

import { Bug } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ThemeToggle } from "./ThemeToggle";


const feedbackEmail = "duibuqiqinaide@gmail.com";
const toastDurationMs = 2500;

function copyTextWithLegacyFallback(text: string) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.readOnly = true;
  textarea.style.position = "fixed";
  textarea.style.opacity = "0";
  document.body.appendChild(textarea);
  textarea.select();
  textarea.setSelectionRange(0, text.length);

  try {
    return document.execCommand?.("copy") ?? false;
  } finally {
    textarea.remove();
  }
}

export type PlannerLandingPageProps = {
  onStart: () => void;
};

export function PlannerLandingPage({
  onStart,
}: PlannerLandingPageProps) {
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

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

  async function copyFeedbackEmail() {
    let copied = false;

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(feedbackEmail);
        copied = true;
      }
    } catch {
      // Some browsers expose the Clipboard API but reject it on HTTP pages.
    }

    if (!copied) {
      copied = copyTextWithLegacyFallback(feedbackEmail);
    }

    if (copied) {
      replaceToast("邮箱已复制，可用于提交反馈或 Bug。");
    } else {
      replaceToast(`复制失败，请手动使用 ${feedbackEmail}。`);
    }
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
            type="button"
            onClick={copyFeedbackEmail}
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
