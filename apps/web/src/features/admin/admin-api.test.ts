import { afterEach, expect, test, vi } from "vitest";

import { importAdminCurriculum, verifyAdminKey } from "./admin-api";


afterEach(() => {
  vi.restoreAllMocks();
});

test("sends the administrator key only in the authorization header", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ authenticated: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );

  await verifyAdminKey("private-admin-key");

  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).not.toContain("private-admin-key");
  expect(new Headers(init?.headers).get("authorization")).toBe(
    "Bearer private-admin-key",
  );
});

test("uploads a curriculum as multipart data with explicit metadata", async () => {
  const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(JSON.stringify({ id: "draft-id" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
  const file = new File(["docx"], "生态学.docx", {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });

  await importAdminCurriculum(
    "admin-key",
    {
      programVersionId: "ecology-2025",
      school: "南京农业大学",
      college: "资源与环境科学学院",
      major: "生态学",
      entryYear: 2025,
      revision: "2026.3",
      totalCredits: 160,
      sourceDocumentName: "生态学培养方案",
    },
    file,
  );

  const [url, init] = fetchMock.mock.calls[0];
  expect(String(url)).toContain("/api/v1/admin/curricula/import?");
  expect(String(url)).toContain("program_version_id=ecology-2025");
  expect(init?.body).toBeInstanceOf(FormData);
  const body = init?.body as FormData;
  expect(body.get("kind")).toBe("CURRICULUM");
  expect(body.get("file")).toBe(file);
});
