import { hideMissingImages } from "./image-cleanup";
import { buildTimelapseFrames, type Patch } from "./timelapse";
import type { WorkspaceDocument } from "./types";

/**
 * 서버의 저장 기록을 받아 path 공간의 타임랩스 장면을 만든다. 받지 못하면 오류를 던진다.
 * 이미 지운 사진은 건너뛴다.
 */
export async function fetchTimelapseFrames(
  projectId: string,
  root: WorkspaceDocument,
  path: readonly string[],
) {
  const response = await fetch(`/api/projects/${projectId}/history`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(String(response.status));
  const body = (await response.json()) as {
    history: { baseline: boolean; patch: Patch }[];
    images: string[];
  };
  return hideMissingImages(
    buildTimelapseFrames(body.history, root, path),
    new Set(body.images),
  );
}
