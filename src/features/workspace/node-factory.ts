import { inheritViewSettings } from "./canvas-path";
import { createWorkspace } from "./create-workspace";
import type { Point, WorkspaceDocument, WorkspaceNode } from "./types";

// 링크 노드는 16:9 영상(480×270)에 제목 바 48px를 더한 크기로 시작한다.
const NEW_NODE_SIZE: Record<WorkspaceNode["type"], [number, number]> = {
  text_node: [320, 220],
  image_node: [360, 280],
  canvas_node: [260, 140],
  link_node: [480, 318],
  checklist_node: [300, 340],
};

/** 새 노드의 크기. 유한 캔버스면 캔버스보다 크지 않게 줄인다. */
export function newNodeSize(
  type: WorkspaceNode["type"],
  canvas: WorkspaceDocument["canvas"],
) {
  const [width, height] = NEW_NODE_SIZE[type];
  return {
    width: Math.min(width, canvas.infinite ? 10000 : canvas.width),
    height: Math.min(height, canvas.infinite ? 10000 : canvas.height),
  };
}

/** 빈 새 노드. 새 하위 공간은 지금 공간(canvas)의 보기 설정(선 모양·점 배경)을 물려받는다. */
export function createNode(
  type: WorkspaceNode["type"],
  frame: { id: string; position: Point; width: number; height: number },
  canvas: WorkspaceDocument["canvas"],
): WorkspaceNode {
  const base = { ...frame, title: "" };
  return type === "link_node"
    ? { ...base, type, url: "" }
    : type === "image_node"
      ? { ...base, type, image: null }
      : type === "canvas_node"
        ? {
            ...base,
            type,
            title: "새 작업 공간",
            document: inheritViewSettings(createWorkspace(), canvas),
          }
        : type === "checklist_node"
          ? { ...base, type, title: "체크리스트", items: [] }
          : // 새 텍스트 노드는 글이 노드에 꽉 차도록 글자 크기를 자동으로 맞춘다.
            { ...base, type, text: "", textStyle: { size: "auto" } };
}
