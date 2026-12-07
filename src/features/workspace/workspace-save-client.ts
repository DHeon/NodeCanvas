import { z } from "zod";
import { buildSavePatch } from "./save-patch";
import { isEmptyPatch } from "./timelapse";
import type { WorkspaceDocument } from "./types";
import { workspaceDocumentSchema } from "./workspace-schema";

export class WorkspaceSaveError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const messages: Record<number, string> = {
  400: "문서가 저장 조건에 맞지 않습니다. 제목·본문 길이와 노드 수를 확인해주세요.",
  401: "로그인이 만료되었습니다. 다시 로그인해주세요.",
  403: "이 주소에서는 저장 요청이 허용되지 않습니다.",
  404: "프로젝트가 삭제됐거나 접근 권한이 없습니다.",
  409: "다른 화면에서 먼저 저장했습니다. 현재 화면의 편집 내용은 아직 저장되지 않았습니다.",
};

async function requestDocument(projectId: string, init?: RequestInit) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch(`/api/projects/${projectId}/document`, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new WorkspaceSaveError(
        response.status,
        messages[response.status] ??
          "서버 저장에 실패했습니다. 다시 시도해주세요.",
      );
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function writeDocument(
  projectId: string,
  method: "PUT" | "PATCH",
  body: object,
  expectedVersion: number,
  options: { keepalive?: boolean },
): Promise<number> {
  const response = await requestDocument(projectId, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...body, expectedVersion }),
    // 화면을 떠나는 중에도 요청이 끝나도록 한다(본문 64KB 이하일 때만 브라우저가 허용).
    keepalive: options.keepalive,
  });
  const result = z
    .object({ documentVersion: z.number().int().nonnegative() })
    .parse(response);
  if (result.documentVersion !== expectedVersion + 1)
    throw new Error("저장 응답의 버전을 확인하지 못했습니다.");
  return result.documentVersion;
}

/** 문서 전체를 저장한다. 덮어쓰기처럼 서버 문서를 기준으로 삼을 수 없을 때 쓴다. */
export function saveWorkspaceDocument(
  projectId: string,
  document: WorkspaceDocument,
  expectedVersion: number,
  options: { keepalive?: boolean } = {},
): Promise<number> {
  return writeDocument(
    projectId,
    "PUT",
    { document },
    expectedVersion,
    options,
  );
}

/**
 * base(expectedVersion으로 저장된 문서)에서 바뀐 부분만 보내 document를 저장한다.
 * 바뀐 부분으로 같은 문서를 만들 수 없거나 서버가 얹지 못하면(422) 문서 전체를 보낸다.
 * 바뀐 것이 없으면 요청하지 않고 expectedVersion을 그대로 돌려준다.
 */
export async function saveWorkspaceChanges(
  projectId: string,
  base: WorkspaceDocument,
  document: WorkspaceDocument,
  expectedVersion: number,
  options: { keepalive?: boolean } = {},
): Promise<number> {
  const patch = buildSavePatch(base, document);
  if (patch && isEmptyPatch(patch)) return expectedVersion;
  if (patch) {
    try {
      return await writeDocument(
        projectId,
        "PATCH",
        { patch },
        expectedVersion,
        options,
      );
    } catch (error) {
      if (!(error instanceof WorkspaceSaveError && error.status === 422))
        throw error;
    }
  }
  return saveWorkspaceDocument(projectId, document, expectedVersion, options);
}

export async function loadWorkspaceDocument(projectId: string) {
  return z
    .object({
      document: workspaceDocumentSchema,
      documentVersion: z.number().int().nonnegative(),
    })
    .parse(await requestDocument(projectId));
}
