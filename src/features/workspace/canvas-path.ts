import type { WorkspaceDocument } from "./types";

/** 하위 캔버스는 부모의 선 모양·격자 설정을 이어받는다. */
export function inheritViewSettings(
  document: WorkspaceDocument,
  parent: WorkspaceDocument["canvas"],
): WorkspaceDocument {
  const canvas = { ...document.canvas };
  if (parent.lineStyle) canvas.lineStyle = parent.lineStyle;
  if (parent.grid !== undefined) canvas.grid = parent.grid;
  return { ...document, canvas };
}

/** 열린 하위 캔버스 경로를 주소(?canvas=a.b)에 적는다. */
export function writeCanvasPath(
  path: readonly string[],
  mode: "push" | "replace",
) {
  const params = new URLSearchParams(window.location.search);
  if (path.length) params.set("canvas", path.join("."));
  else params.delete("canvas");
  const query = params.toString();
  const url = query ? `?${query}` : window.location.pathname;
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}
