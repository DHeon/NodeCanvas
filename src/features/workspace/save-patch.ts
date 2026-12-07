import {
  applyPatch,
  buildDocument,
  diffEntries,
  flattenDocument,
  sameValue,
  type Patch,
} from "./timelapse";
import type { WorkspaceDocument } from "./types";

/**
 * 저장할 때 보내는 "바뀐 부분". 타임랩스 기록과 같은 항목 단위(노드·선·획·그룹·태그 하나하나)다.
 * 서버는 마지막으로 저장된 문서에 이것을 얹어 새 문서를 만든다.
 */
export type SavePatch = Patch;

/** 저장된 문서(base)에 바뀐 부분을 얹은 새 문서. 브라우저의 확인과 서버 저장이 같은 함수를 쓴다. */
export function applySavePatch(
  base: WorkspaceDocument,
  patch: SavePatch,
): WorkspaceDocument {
  const entries = flattenDocument(base);
  applyPatch(entries, patch);
  return buildDocument(entries);
}

/**
 * base(마지막 저장본)에서 next(지금 문서)로 가는 바뀐 부분. 얹은 결과가 next와 완전히 같을 때만
 * 돌려준다. 다르면(예: 선·획이 가운데에 새로 끼어 순서가 달라짐) null — 그때는 문서 전체를 보낸다.
 */
export function buildSavePatch(
  base: WorkspaceDocument,
  next: WorkspaceDocument,
): SavePatch | null {
  const patch = diffEntries(flattenDocument(base), flattenDocument(next));
  return sameValue(applySavePatch(base, patch), next) ? patch : null;
}
