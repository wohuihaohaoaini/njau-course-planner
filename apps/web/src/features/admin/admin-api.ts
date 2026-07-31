import type {
  AdminCurriculumDraft,
  AdminValidationReport,
  DraftDetail,
  DraftSummary,
  ImportMetadata,
} from "./contracts";


const apiBaseUrl = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

async function adminRequest<T>(
  path: string,
  key: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${key}`);
  const response = await fetch(`${apiBaseUrl}${path}`, { ...init, headers });
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as {
      detail?: string | { code?: string };
    } | null;
    const detail = typeof payload?.detail === "string"
      ? payload.detail
      : payload?.detail?.code;
    throw new Error(detail || "管理员请求失败");
  }
  return response.json() as Promise<T>;
}

export function verifyAdminKey(key: string) {
  return adminRequest<{ authenticated: boolean }>(
    "/api/v1/admin/session/verify",
    key,
    { method: "POST" },
  );
}

export function listAdminDrafts(key: string) {
  return adminRequest<DraftSummary[]>("/api/v1/admin/curricula", key);
}

export function getAdminDraft(key: string, draftId: string) {
  return adminRequest<DraftDetail>(
    `/api/v1/admin/curricula/${draftId}`,
    key,
  );
}

export function importAdminCurriculum(
  key: string,
  metadata: ImportMetadata,
  file: File,
) {
  const search = new URLSearchParams({
    program_version_id: metadata.programVersionId,
    school: metadata.school,
    college: metadata.college,
    major: metadata.major,
    entry_year: String(metadata.entryYear),
    revision: metadata.revision,
    total_credits: String(metadata.totalCredits),
    source_document_name: metadata.sourceDocumentName,
  });
  const body = new FormData();
  body.set("kind", "CURRICULUM");
  body.set("file", file);
  return adminRequest<DraftDetail>(
    `/api/v1/admin/curricula/import?${search}`,
    key,
    { method: "POST", body },
  );
}

export function saveAdminDraft(
  key: string,
  draftId: string,
  draft: AdminCurriculumDraft,
) {
  return adminRequest<DraftDetail>(
    `/api/v1/admin/curricula/${draftId}`,
    key,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(draft),
    },
  );
}

export function validateAdminDraft(key: string, draftId: string) {
  return adminRequest<AdminValidationReport>(
    `/api/v1/admin/curricula/${draftId}/validate`,
    key,
    { method: "POST" },
  );
}

export function publishAdminDraft(key: string, draftId: string) {
  return adminRequest<DraftDetail>(
    `/api/v1/admin/curricula/${draftId}/publish`,
    key,
    { method: "POST" },
  );
}
