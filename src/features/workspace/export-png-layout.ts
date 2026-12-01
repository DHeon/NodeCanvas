import { visibleGroups, type Rect } from "./groups";
import type { WorkspaceDocument } from "./types";

/** PNG 바깥 여백(캔버스 단위). 그룹 이름 탭도 이 안에 들어간다. */
export const PNG_MARGIN = 48;
const DEFAULT_SCALE = 2;
/** 브라우저 캔버스가 안전하게 그리는 한도. */
const MAX_SIDE = 8192;
const MAX_AREA = 40_000_000;

/** 노드·그룹·펜 그림을 모두 감싸는 영역(여백 포함). 유한 캔버스는 캔버스 전체도. 아무것도 없으면 null. */
export function contentBounds(document: WorkspaceDocument): Rect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  const add = (x: number, y: number, width = 0, height = 0) => {
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);
  };
  for (const node of document.nodes)
    add(node.position.x, node.position.y, node.width, node.height);
  for (const { bounds } of visibleGroups(document))
    add(bounds.x, bounds.y, bounds.width, bounds.height);
  for (const stroke of document.drawing?.strokes ?? []) {
    const half = stroke.width / 2;
    for (let i = 0; i + 1 < stroke.points.length; i += 2)
      add(
        stroke.points[i] - half,
        stroke.points[i + 1] - half,
        half * 2,
        half * 2,
      );
  }
  if (!document.canvas.infinite)
    add(0, 0, document.canvas.width, document.canvas.height);
  if (left === Infinity) return null;
  // 펜 굵기만큼 넓힌 끝값을 반올림해 픽셀이 반쯤 걸치지 않게 한다.
  left = Math.floor(left);
  top = Math.floor(top);
  right = Math.ceil(right);
  bottom = Math.ceil(bottom);
  return {
    x: left - PNG_MARGIN,
    y: top - PNG_MARGIN,
    width: right - left + PNG_MARGIN * 2,
    height: bottom - top + PNG_MARGIN * 2,
  };
}

/** 선명하게 2배로 그리되, 큰 캔버스는 한 변·넓이 한도 안으로 줄인다. */
export function exportScale(bounds: Rect): number {
  const scale = Math.min(
    DEFAULT_SCALE,
    MAX_SIDE / bounds.width,
    MAX_SIDE / bounds.height,
    Math.sqrt(MAX_AREA / (bounds.width * bounds.height)),
  );
  // 소수 오차로 한도를 살짝 넘지 않게 내림한다.
  return Math.floor(scale * 1000) / 1000;
}

/**
 * 폭에 맞춰 줄을 나눈다. 줄바꿈은 그대로, 낱말(띄어쓰기) 단위로 넘기고
 * 한 낱말이 폭보다 길면 글자 단위로 자른다.
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (value: string) => number,
): string[] {
  const out: string[] = [];
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const words = raw.split(/ +/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= maxWidth) {
        line = next;
        continue;
      }
      if (line) out.push(line);
      line = "";
      if (measure(word) <= maxWidth) {
        line = word;
        continue;
      }
      for (const char of word) {
        if (line && measure(line + char) > maxWidth) {
          out.push(line);
          line = "";
        }
        line += char;
      }
    }
    out.push(line);
  }
  return out;
}

/**
 * 자동 글자 크기 판정: 낱말이 하나도 잘리지 않고(띄어쓰기에서만 줄바꿈) 줄 수 × 줄 높이가
 * 칸 높이 안에 들어가는지. 화면의 자동 크기와 같은 규칙이다.
 */
export function textFitsBox(
  text: string,
  box: { width: number; height: number },
  lineHeight: number,
  measure: (value: string) => number,
): boolean {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.some((word) => measure(word) > box.width)) return false;
  return wrapText(text, box.width, measure).length * lineHeight <= box.height;
}
