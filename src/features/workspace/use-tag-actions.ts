"use client";

import { useState, type Dispatch, type RefObject } from "react";
import type { ConnectionColor } from "./connection-colors";
import {
  attachTag,
  createOrFindTag,
  deleteTag,
  detachTag,
  MAX_NODE_TAGS,
  normalizeTagName,
  recolorTag,
  renameTag,
} from "./tags";
import type { WorkspaceDocument } from "./types";
import type { WorkspaceHistoryAction } from "./workspace-history";

type TagActionsOptions = {
  document: WorkspaceDocument;
  /** 지금 열린 공간의 경로. 붙이고 떼는 노드는 이 공간에 있다. */
  path: readonly string[];
  gestureRef: RefObject<unknown>;
  dispatchHistory: Dispatch<WorkspaceHistoryAction>;
  onNotice: (message: string) => void;
};

/** 태그 붙이기·떼기·색·이름·삭제. 하나하나가 실행 취소 한 단계다. 드래그 중에는 하지 않는다. */
export function useTagActions({
  document: rootDocument,
  path,
  gestureRef,
  dispatchHistory,
  onNotice,
}: TagActionsOptions) {
  // 이번 편집에서 붙인 태그 이름(최근 것부터). 저장하지 않아 새로고침하면 비워진다.
  // 새 태그는 붙일 때 ID가 새로 정해지므로 이름(대소문자 무시)으로 기억한다.
  const [recentTags, setRecentTags] = useState<string[]>([]);

  function addTagToNodes(nodeIds: string[], name: string) {
    if (gestureRef.current || !nodeIds.length) return;
    const created = createOrFindTag(rootDocument, name);
    if ("error" in created) {
      onNotice(created.error);
      return;
    }
    const preview = attachTag(created.document, path, nodeIds, created.tag.id);
    if (preview.skipped > 0)
      onNotice(
        `노드 ${preview.skipped}개는 태그가 가득 차(${MAX_NODE_TAGS}개) 붙이지 못했어요.`,
      );
    // 붙일 자리가 하나도 없으면 새 태그도 만들지 않는다.
    if (preview.document === created.document) return;
    const recentName = (normalizeTagName(name) ?? name).toLowerCase();
    setRecentTags((names) =>
      [recentName, ...names.filter((item) => item !== recentName)].slice(0, 20),
    );
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => {
        const found = createOrFindTag(root, name);
        if ("error" in found) return root;
        return attachTag(found.document, path, nodeIds, found.tag.id).document;
      },
    });
  }

  function removeTagFromNodes(nodeIds: string[], tagId: string) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => detachTag(root, path, nodeIds, tagId),
    });
  }

  function recolorTagById(tagId: string, color: ConnectionColor) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => recolorTag(root, tagId, color),
    });
  }

  /** 오류 문구를 돌려주거나, 이름을 바꿨으면 null. */
  function renameTagById(tagId: string, name: string): string | null {
    if (gestureRef.current) return "드래그를 마친 뒤 다시 시도해주세요.";
    const result = renameTag(rootDocument, tagId, name);
    if ("error" in result) return result.error;
    if (result.document === rootDocument) return null;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => {
        const next = renameTag(root, tagId, name);
        return "error" in next ? root : next.document;
      },
    });
    return null;
  }

  function deleteTagById(tagId: string) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => deleteTag(root, tagId),
    });
  }

  return {
    recentTags,
    addTagToNodes,
    removeTagFromNodes,
    recolorTagById,
    renameTagById,
    deleteTagById,
  };
}
