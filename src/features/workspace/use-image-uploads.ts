import { useEffect, useRef, useState } from "react";
import { imageReferenceSchema } from "./workspace-schema";
import type { ImageReference } from "./types";

export async function uploadWorkspaceImage(
  projectId: string,
  file: File,
  signal?: AbortSignal,
): Promise<ImageReference> {
  if (
    !["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)
  )
    throw new Error("PNG, JPEG, WebP, GIF 이미지만 사용할 수 있습니다.");
  if (!file.size || file.size > 10 * 1024 * 1024)
    throw new Error("이미지는 10MB 이하로 선택해주세요.");
  const response = await fetch(`/api/projects/${projectId}/images`, {
    method: "POST",
    headers: { "Content-Type": file.type },
    body: file,
    signal,
  });
  const body = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(body?.message ?? "이미지 업로드에 실패했습니다.");
  return imageReferenceSchema.parse(body);
}

/** 한 번에 함께 올리는 사진 수. */
const PARALLEL_UPLOADS = 3;
const UPLOAD_TIMEOUT_MS = 30_000;

export type ImageUploadState = {
  uploading: boolean;
  error: string;
  /** 여러 장을 올릴 때 끝난 수와 전체 수. */
  done: number;
  total: number;
};

function uploadMessage(error: unknown) {
  if (error instanceof DOMException && error.name === "TimeoutError")
    return "업로드 시간이 초과되었습니다. 다시 시도해주세요.";
  return error instanceof Error
    ? error.message
    : "이미지 업로드에 실패했습니다.";
}

/**
 * 노드별 사진 업로드. 여러 장은 몇 장씩 함께 올리고, 끝나면 성공한 사진만 고른 순서대로
 * onUploaded로 한 번에 넘긴다(실행 취소 한 단계). 같은 노드에 새로 올리면 이전 요청은 취소한다.
 */
export default function useImageUploads(
  projectId: string,
  onUploaded: (
    nodeId: string,
    images: ImageReference[],
    path: readonly string[],
  ) => void,
) {
  const controllers = useRef(new Map<string, AbortController>());
  const [states, setStates] = useState<Record<string, ImageUploadState>>({});
  useEffect(() => {
    const pending = controllers.current;
    return () => {
      for (const controller of pending.values()) controller.abort();
      pending.clear();
    };
  }, []);
  async function upload(
    nodeId: string,
    files: readonly File[],
    path: readonly string[],
  ) {
    if (!files.length) return;
    controllers.current.get(nodeId)?.abort();
    const controller = new AbortController();
    controllers.current.set(nodeId, controller);
    const current = () => controllers.current.get(nodeId) === controller;
    const total = files.length;
    setStates((states) => ({
      ...states,
      [nodeId]: { uploading: true, error: "", done: 0, total },
    }));
    const results: (ImageReference | null)[] = files.map(() => null);
    let failure = "";
    let next = 0;
    let done = 0;
    async function worker() {
      while (next < total && !controller.signal.aborted) {
        const index = next++;
        try {
          results[index] = await uploadWorkspaceImage(
            projectId,
            files[index],
            AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
            ]),
          );
        } catch (error) {
          if (controller.signal.aborted) return;
          failure ||= uploadMessage(error);
        }
        done++;
        if (current())
          setStates((states) => ({
            ...states,
            [nodeId]: { uploading: true, error: "", done, total },
          }));
      }
    }
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL_UPLOADS, total) }, worker),
    );
    if (!current()) return;
    controllers.current.delete(nodeId);
    const images = results.filter((image) => image !== null);
    if (images.length) onUploaded(nodeId, images, path);
    const failed = total - images.length;
    setStates((states) => ({
      ...states,
      [nodeId]: {
        uploading: false,
        error:
          failed === 0
            ? ""
            : total === 1
              ? failure
              : `${failed}장은 올리지 못했어요. ${failure}`,
        done: total,
        total,
      },
    }));
  }
  return {
    upload,
    states,
    isUploading: Object.values(states).some((state) => state.uploading),
  };
}
