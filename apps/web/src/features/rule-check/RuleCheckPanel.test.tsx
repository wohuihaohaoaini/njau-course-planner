import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";

import { RuleCheckPanel } from "./RuleCheckPanel";


afterEach(cleanup);


test("keeps an exactly positive decimal missing-credit requirement visible", async () => {
  const analyze = vi.fn().mockResolvedValue({
    program_version_id: "ecology-2024",
    rule_version: "2025.3+2024-2025-1",
    progress: [
      {
        requirement_id: "complete",
        name: "zero credit",
        required_credits: "1.0",
        required_courses: 0,
        completed_credits: "1.0",
        completed_courses: 0,
        stable_projected_credits: "0",
        stable_projected_courses: 0,
        lottery_projected_credits: "0",
        lottery_projected_courses: 0,
        missing_credits: "0.000",
        missing_courses: 0,
        remaining_after_stable_credits: "0.000",
        remaining_after_stable_courses: 0,
        remaining_if_lottery_wins_credits: "0.000",
        remaining_if_lottery_wins_courses: 0,
        confidence: "HIGH",
        evidence: [],
      },
      {
        requirement_id: "tiny-credit",
        name: "tiny credit",
        required_credits: "1.0",
        required_courses: 0,
        completed_credits: "0",
        completed_courses: 0,
        stable_projected_credits: "0",
        stable_projected_courses: 0,
        lottery_projected_credits: "0",
        lottery_projected_courses: 0,
        missing_credits: "1e-1000",
        missing_courses: 0,
        remaining_after_stable_credits: "1e-1000",
        remaining_after_stable_courses: 0,
        remaining_if_lottery_wins_credits: "1e-1000",
        remaining_if_lottery_wins_courses: 0,
        confidence: "HIGH",
        evidence: [],
      },
    ],
    recommendations: [],
    unresolved_courses: [],
  });

  render(<RuleCheckPanel analyze={analyze} />);
  await userEvent.click(screen.getByRole("button"));

  expect(await screen.findByText("tiny credit")).toBeInTheDocument();
  expect(screen.queryByText("zero credit")).not.toBeInTheDocument();
});


test("clears the previous result when a rerun fails", async () => {
  const analyze = vi
    .fn()
    .mockResolvedValueOnce({
      program_version_id: "ecology-2024",
      rule_version: "2025.3+2024-2025-1",
      progress: [
        {
          requirement_id: "first-run",
          name: "first run result",
          required_credits: "1.0",
          required_courses: 0,
          completed_credits: "0",
          completed_courses: 0,
          stable_projected_credits: "0",
          stable_projected_courses: 0,
          lottery_projected_credits: "0",
          lottery_projected_courses: 0,
          missing_credits: "1.0",
          missing_courses: 0,
          remaining_after_stable_credits: "1.0",
          remaining_after_stable_courses: 0,
          remaining_if_lottery_wins_credits: "1.0",
          remaining_if_lottery_wins_courses: 0,
          confidence: "HIGH",
          evidence: [],
        },
      ],
      recommendations: [],
      unresolved_courses: [],
    })
    .mockRejectedValueOnce(new Error("request failed"));

  render(<RuleCheckPanel analyze={analyze} />);
  const button = screen.getByRole("button");

  await userEvent.click(button);
  expect(await screen.findByText("first run result")).toBeInTheDocument();

  await userEvent.click(button);

  expect(screen.queryByText("first run result")).not.toBeInTheDocument();
  expect(await screen.findByRole("alert")).toBeInTheDocument();
});


test("shows missing history and philosophy without forbidden metrics", async () => {
  const analyze = vi.fn().mockResolvedValue({
    program_version_id: "ecology-2024",
    rule_version: "2025.3+2024-2025-1",
    progress: [
      {
        requirement_id: "general.history",
        name: "历史研究",
        required_credits: "2.0",
        required_courses: 1,
        completed_credits: "0",
        completed_courses: 0,
        stable_projected_credits: "0",
        stable_projected_courses: 0,
        lottery_projected_credits: "0",
        lottery_projected_courses: 0,
        missing_credits: "2.0",
        missing_courses: 1,
        remaining_after_stable_credits: "2.0",
        remaining_after_stable_courses: 1,
        remaining_if_lottery_wins_credits: "2.0",
        remaining_if_lottery_wins_courses: 1,
        confidence: "HIGH",
        evidence: [],
      },
      {
        requirement_id: "general.philosophy",
        name: "哲学方法",
        required_credits: "2.0",
        required_courses: 2,
        completed_credits: "1.0",
        completed_courses: 1,
        stable_projected_credits: "0",
        stable_projected_courses: 0,
        lottery_projected_credits: "0",
        lottery_projected_courses: 0,
        missing_credits: "1.0",
        missing_courses: 1,
        remaining_after_stable_credits: "1.0",
        remaining_after_stable_courses: 1,
        remaining_if_lottery_wins_credits: "1.0",
        remaining_if_lottery_wins_courses: 1,
        confidence: "HIGH",
        evidence: [],
      },
    ],
    recommendations: [],
    unresolved_courses: [],
  });

  render(<RuleCheckPanel analyze={analyze} />);
  await userEvent.click(screen.getByRole("button", { name: "运行规则示例" }));

  expect(await screen.findByText("历史研究")).toBeInTheDocument();
  expect(screen.getByText("还缺 1 门 / 2.0 学分")).toBeInTheDocument();
  expect(screen.queryByText(/成绩|绩点|排名/)).not.toBeInTheDocument();
});
