import { linkHostLabel, parseYouTube } from "./link-embed";
import type { WorkspaceNode } from "./types";
import { canvasNodeTitle } from "./workspace-tree";

/** 이보다 작게 축소하면 본문 대신 제목을 크게 보인다. */
const ZOOMED_OUT_BELOW = 0.6;
/** 화면에서 보이는 글자 크기(px). */
const SCREEN_FONT_SIZE = 14;
/** 화면에서 이보다 작아질 글자는 줄여 보이지 않고 숨긴다(색 막대·점만 남긴다). */
const MIN_SCREEN_FONT = 9;
export const LABEL_LINE_HEIGHT = 1.3;
/** 화면 기준 여백·색 막대 굵기·태그 점 지름(px). */
const SCREEN_PADDING = 10;
const SCREEN_STRIPE = 4;
const SCREEN_DOT = 8;
/** 아주 작게 축소해도 한 줄에 이만큼은 들어가게 글자 크기를 제한한다. */
const MIN_CHARS = 6;
/** 첫 줄이 아주 길 때 화면에 올리지 않을 나머지를 자른다. */
const MAX_CHARS = 200;

export type ZoomedOutLabel = {
  text: string;
  /** 화면에서 읽을 만한 크기로 글자가 들어가는지. 아니면 글자는 숨긴다. */
  showText: boolean;
  /** 캔버스 좌표 기준 글자 크기. */
  fontSize: number;
  lines: number;
  /** 그림·영상처럼 축소해도 알아볼 수 있는 내용은 가리지 않고 아래에 띠로 보인다. */
  caption: boolean;
  /** 캔버스 좌표 기준 여백·태그 색 막대 굵기·태그 점 지름. */
  padding: number;
  stripe: number;
  dot: number;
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

/** 축소한 화면에서 노드 위에 크게 보일 제목과 태그 표시 크기. 축소하지 않았으면 null. */
export function zoomedOutLabel(
  node: WorkspaceNode,
  zoom: number,
  tagCount = 0,
): ZoomedOutLabel | null {
  if (zoom >= ZOOMED_OUT_BELOW) return null;
  const text = labelText(node).slice(0, MAX_CHARS);
  const caption =
    (node.type === "image_node" && node.image !== null) ||
    (node.type === "link_node" && !!parseYouTube(node.url));
  const padding = Math.min(
    SCREEN_PADDING / zoom,
    node.width * 0.08,
    node.height * 0.12,
  );
  const stripe = Math.min(SCREEN_STRIPE / zoom, node.width * 0.03);
  const dot = Math.min(SCREEN_DOT / zoom, node.height * 0.15);
  // 띠는 한 줄에 점과 제목을 나란히 두고, 카드는 제목 아래에 점 줄을 둔다.
  const dotsRow = tagCount > 0 && !caption ? dot + padding * 0.6 : 0;
  const room = node.height - padding * 2 - dotsRow;
  let fontSize = Math.max(
    0,
    Math.min(
      SCREEN_FONT_SIZE / zoom,
      node.width / MIN_CHARS,
      room / LABEL_LINE_HEIGHT,
    ),
  );
  // 한 줄뿐이면 "졸업…"처럼 잘려 알아보기 어렵다. 읽을 만한 크기로 두 줄이 되면 두 줄을 쓴다.
  const twoLines = room / (2 * LABEL_LINE_HEIGHT);
  if (
    !caption &&
    room < fontSize * LABEL_LINE_HEIGHT * 2 &&
    twoLines * zoom >= MIN_SCREEN_FONT
  )
    fontSize = twoLines;
  return {
    text,
    showText: !!text && fontSize * zoom >= MIN_SCREEN_FONT,
    fontSize,
    lines: caption
      ? 1
      : Math.max(1, Math.floor(room / (fontSize * LABEL_LINE_HEIGHT) + 1e-6)),
    caption,
    padding,
    stripe,
    dot,
  };
}
