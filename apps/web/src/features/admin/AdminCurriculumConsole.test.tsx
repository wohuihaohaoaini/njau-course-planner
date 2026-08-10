import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";

import { AdminCurriculumConsole } from "./AdminCurriculumConsole";


afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

test("requires the server administrator key before showing curriculum tools", async () => {
  const user = userEvent.setup();
  const fetchMock = vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ authenticated: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  render(<AdminCurriculumConsole />);

  expect(
    screen.getByRole("heading", { name: "管理员后台" }),
  ).toBeVisible();
  expect(
    screen.queryByRole("heading", { name: "培养方案管理" }),
  ).not.toBeInTheDocument();

  await user.type(screen.getByLabelText("管理密钥"), "test-key");
  await user.click(screen.getByRole("button", { name: "进入后台" }));

  expect(
    await screen.findByRole("heading", { name: "培养方案管理" }),
  ).toBeVisible();
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(sessionStorage.getItem("njau-admin-key")).toBe("test-key");
  expect(screen.getByText("上传并生成草稿")).toBeVisible();
});

test("does not retain an invalid administrator key", async () => {
  const user = userEvent.setup();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ detail: "管理员凭据无效" }), {
      status: 403,
      headers: { "content-type": "application/json" },
    }),
  );
  render(<AdminCurriculumConsole />);

  await user.type(screen.getByLabelText("管理密钥"), "wrong-key");
  await user.click(screen.getByRole("button", { name: "进入后台" }));

  expect(await screen.findByRole("alert")).toHaveTextContent("管理员凭据无效");
  expect(sessionStorage.getItem("njau-admin-key")).toBeNull();
});

test("adds and removes an unused curriculum requirement", async () => {
  const user = userEvent.setup();
  const summary = {
    id: "5a754956-bafa-4ae7-86c4-37fe6e91a921",
    status: "DRAFT",
    program_version_id: "ecology-2024",
    major: "生态学",
    entry_year: 2024,
    revision: "2025.3",
    course_count: 1,
    updated_at: "2026-08-09T00:00:00Z",
  };
  const detail = {
    ...summary,
    draft: {
      metadata: {
        program_version_id: "ecology-2024",
        school: "南京农业大学",
        college: "资源与环境科学学院",
        major: "生态学",
        entry_year: 2024,
        revision: "2025.3",
        total_credits: 160,
        source_document_name: "生态学培养方案.docx",
        source_sha256: "a".repeat(64),
      },
      requirements: [
        {
          requirement_id: "ecology-2024.public-required",
          name: "公共必修课",
          minimum_credits: 60,
          minimum_courses: 0,
          recommendation_priority: 20,
          kind: "ORDINARY",
          counting_mode: "PRIMARY",
          included_in_scope: true,
          active_goals: [],
        },
        {
          requirement_id: "ecology-2024.professional-core",
          name: "专业核心课",
          minimum_credits: 17,
          minimum_courses: 0,
          recommendation_priority: 50,
          kind: "ADDITIONAL_TAG",
          counting_mode: "TAG",
          included_in_scope: false,
          active_goals: [],
        },
      ],
      courses: [
        {
          course_id: "course-1",
          course_code: null,
          name: "高等数学",
          credits: 5,
          aliases: [],
          primary_requirement_id: "ecology-2024.public-required",
          tag_requirement_ids: ["ecology-2024.professional-core"],
          counts_toward_progress: true,
          recommended_term: 1,
          selection_mode: "AUTO_PRELOADED",
          source_section: ["公共必修课60学分"],
          source_row_number: 1,
        },
      ],
      parser_warnings: [],
    },
    validation: null,
    published_program_version_id: null,
  };
  sessionStorage.setItem("njau-admin-key", "test-key");
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ authenticated: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify([summary]), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify(detail), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

  render(<AdminCurriculumConsole />);
  await user.click(await screen.findByRole("button", { name: /生态学/ }));

  expect(
    await screen.findByRole("button", { name: "删除模块“公共必修课”" }),
  ).toBeDisabled();
  expect(
    screen.getByRole("button", { name: "删除模块“专业核心课”" }),
  ).toBeDisabled();
  expect(
    within(screen.getByLabelText("课程“高等数学”的主模块")).queryByRole(
      "option",
      { name: "专业核心课" },
    ),
  ).not.toBeInTheDocument();
  expect(
    within(screen.getByLabelText("课程“高等数学”的课程体系")).getByRole(
      "option",
      { name: "专业核心课" },
    ),
  ).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "新增模块" }));
  expect(screen.getByDisplayValue("新课程模块")).toBeVisible();

  await user.click(
    screen.getByRole("button", { name: "删除模块“新课程模块”" }),
  );
  expect(screen.queryByDisplayValue("新课程模块")).not.toBeInTheDocument();
});
