import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, test, vi } from "vitest";

import { RuleCheckPanel } from "./RuleCheckPanel";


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
