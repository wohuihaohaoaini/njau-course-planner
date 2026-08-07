import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
