import { linkHostLabel, parseYouTube } from "./link-embed";
import type { WorkspaceNode } from "./types";
import { canvasNodeTitle } from "./workspace-tree";

/** 이보다 작게 축소하면 본문 대신 제목을 크게 보인다. */
const ZOOMED_OUT_BELOW = 0.6;
/** 화면에서 보이는 글자 크기(px). */
const SCREEN_FONT_SIZE = 14;
export const LABEL_LINE_HEIGHT = 1.3;
export const LABEL_PADDING = 12;
/** 아주 작게 축소해도 한 줄에 이만큼은 들어가게 글자 크기를 제한한다. */
const MIN_CHARS = 6;
/** 첫 줄이 아주 길 때 화면에 올리지 않을 나머지를 자른다. */
const MAX_CHARS = 200;

export type ZoomedOutLabel = {
  text: string;
  /** 캔버스 좌표 기준 글자 크기. */
  fontSize: number;
  lines: number;
  /** 그림·영상처럼 축소해도 알아볼 수 있는 내용은 가리지 않고 아래에 띠로 보인다. */
  caption: boolean;
};

function labelText(node: WorkspaceNode): string {
  const title = node.title.trim();
  switch (node.type) {
    case "text_node":
      return title || (/\S[^\r\n]*/.exec(node.text)?.[0].trim() ?? "");
    case "link_node":
      return (
        title ||
        node.preview?.title?.trim() ||
        (node.url ? linkHostLabel(node.url) : "")
      );
    case "canvas_node":
      return canvasNodeTitle(node);
    case "checklist_node":
      return title || "체크리스트";
    case "image_node":
      return title;
  }
}

/** 축소한 화면에서 노드 위에 크게 보일 제목. 보일 것이 없으면 null. */
export function zoomedOutLabel(
  node: WorkspaceNode,
  zoom: number,
): ZoomedOutLabel | null {
  if (zoom >= ZOOMED_OUT_BELOW) return null;
  const text = labelText(node).slice(0, MAX_CHARS);
  if (!text) return null;
  const caption =
    (node.type === "image_node" && node.image !== null) ||
    (node.type === "link_node" && !!parseYouTube(node.url));
  const room = node.height - LABEL_PADDING * 2;
  const fontSize = Math.min(
    SCREEN_FONT_SIZE / zoom,
    node.width / MIN_CHARS,
    room / LABEL_LINE_HEIGHT,
  );
  return {
    text,
    fontSize,
    lines: caption
      ? 1
      : Math.max(1, Math.floor(room / (fontSize * LABEL_LINE_HEIGHT) + 1e-6)),
    caption,
  };
}
