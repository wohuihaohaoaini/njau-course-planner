"use client";

import { Bug } from "lucide-react";

import { ThemeToggle } from "./ThemeToggle";


export type PlannerLandingPageProps = {
  onStart: () => void;
};

export function PlannerLandingPage({
  onStart,
}: PlannerLandingPageProps) {
  return (
    <div className="planner-landing">
      <header className="planner-landing-header">
        <p className="planner-landing-mark">NJAU 辅助指南</p>
        <div className="planner-landing-actions">
          <ThemeToggle />
          <button
            className="planner-landing-feedback"
            type="button"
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
    </div>
  );
}
