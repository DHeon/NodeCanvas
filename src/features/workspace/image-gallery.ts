import { fitNodeSize, NODE_HEADER_HEIGHT } from "./node-transform";
import type { ImageNode, ImageReference, WorkspaceDocument } from "./types";

/** 이미지 노드 하나에 넣을 수 있는 사진 수. */
export const MAX_NODE_IMAGES = 20;
export const MAX_IMAGE_CAPTION_LENGTH = 60;
/** 격자 칸 사이 간격과 바깥 여백(노드 좌표). 화면과 PNG 내보내기가 같이 쓴다. */
export const GALLERY_GAP = 4;
export const GALLERY_PADDING = 6;
/** 여러 장이 처음 모일 때 칸 하나의 크기. */
const GALLERY_CELL = 160;

/** 노드의 사진 전체(첫 장 + 나머지). 비어 있으면 빈 배열. */
export function nodeImages(node: ImageNode): ImageReference[] {
  return node.image ? [node.image, ...(node.moreImages ?? [])] : [];
}

/** 사진 목록을 노드 저장 모양(image + moreImages)으로 되돌린다. */
export function withNodeImages(
  node: ImageNode,
  images: readonly ImageReference[],
): ImageNode {
  const { moreImages: _unused, ...rest } = node;
  void _unused;
  const next: ImageNode = { ...rest, image: images[0] ?? null };
  if (images.length > 1) next.moreImages = images.slice(1);
  return next;
}

/** 여러 장이 처음 모일 때의 노드 크기. 열은 3장까지는 한 줄, 그 뒤로는 거의 정사각형(최대 4열). */
export function gallerySize(count: number): { width: number; height: number } {
  const columns =
    count <= 3 ? Math.max(1, count) : Math.min(4, Math.ceil(Math.sqrt(count)));
  const rows = Math.ceil(Math.max(1, count) / columns);
  const span = (n: number) =>
    n * GALLERY_CELL + (n - 1) * GALLERY_GAP + GALLERY_PADDING * 2;
  return {
    width: span(columns),
    height: NODE_HEADER_HEIGHT + span(rows),
  };
}

export type GalleryCell = {
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * width×height 영역에 count칸을 나눈다. 칸의 짧은 변이 가장 길게 나오는 열 수를 고르고,
 * 칸은 영역을 빈틈없이 채운다(마지막 줄이 덜 차면 오른쪽이 빈다). 좌표는 영역 왼쪽 위 기준.
 */
export function galleryLayout(
  count: number,
  width: number,
  height: number,
  gap: number,
): { columns: number; rows: number; cells: GalleryCell[] } {
  if (count <= 0) return { columns: 0, rows: 0, cells: [] };
  let best = { columns: 1, rows: count, score: -Infinity };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const cellWidth = (width - gap * (columns - 1)) / columns;
    const cellHeight = (height - gap * (rows - 1)) / rows;
    const score = Math.min(cellWidth, cellHeight);
    if (score > best.score) best = { columns, rows, score };
  }
  const { columns, rows } = best;
  const cellWidth = (width - gap * (columns - 1)) / columns;
  const cellHeight = (height - gap * (rows - 1)) / rows;
  const cells = Array.from({ length: count }, (_, index) => ({
    x: (index % columns) * (cellWidth + gap),
    y: Math.floor(index / columns) * (cellHeight + gap),
    width: cellWidth,
    height: cellHeight,
  }));
  return { columns, rows, cells };
}

function updateImageNode(
  document: WorkspaceDocument,
  nodeId: string,
  update: (node: ImageNode) => ImageNode,
): WorkspaceDocument {
  let changed = false;
  const nodes = document.nodes.map((node) => {
    if (node.id !== nodeId || node.type !== "image_node") return node;
    const next = update(node);
    if (next !== node) changed = true;
    return next;
  });
  return changed ? { ...document, nodes } : document;
}

/**
 * 사진을 뒤에 붙인다(최대 MAX_NODE_IMAGES장). 한 장이 되면 사진 비율에 맞추고,
 * 처음으로 여러 장이 되면 격자 크기로 넓힌다. 이미 여러 장이면 크기는 그대로 둔다.
 */
export function addNodeImages(
  document: WorkspaceDocument,
  nodeId: string,
  images: readonly ImageReference[],
): WorkspaceDocument {
  if (!images.length) return document;
  return updateImageNode(document, nodeId, (node) => {
    const before = nodeImages(node);
    const all = [...before, ...images].slice(0, MAX_NODE_IMAGES);
    if (all.length === before.length) return node;
    const next = withNodeImages(node, all);
    if (all.length === 1)
      return {
        ...next,
        ...fitNodeSize(next, document.canvas, node.width, node.height),
      };
    if (before.length <= 1) {
      const size = gallerySize(all.length);
      return {
        ...next,
        ...fitNodeSize(next, document.canvas, size.width, size.height),
      };
    }
    return next;
  });
}

/** index번째 사진을 뺀다. 뒤의 사진이 자리를 잇는다. */
export function removeNodeImageAt(
  document: WorkspaceDocument,
  nodeId: string,
  index: number,
): WorkspaceDocument {
  return updateImageNode(document, nodeId, (node) => {
    const images = nodeImages(node);
    if (index < 0 || index >= images.length) return node;
    return withNodeImages(
      node,
      images.filter((_, i) => i !== index),
    );
  });
}

/** index번째 사진의 제목. 앞뒤 공백을 지우고, 비면 제목 항목을 없앤다. */
export function setNodeImageCaption(
  document: WorkspaceDocument,
  nodeId: string,
  index: number,
  caption: string,
): WorkspaceDocument {
  const value = caption.trim().slice(0, MAX_IMAGE_CAPTION_LENGTH).trim();
  return updateImageNode(document, nodeId, (node) => {
    const images = nodeImages(node);
    const current = images[index];
    if (!current || (current.caption ?? "") === value) return node;
    const { caption: _old, ...rest } = current;
    void _old;
    const next = value ? { ...rest, caption: value } : rest;
    return withNodeImages(
      node,
      images.map((image, i) => (i === index ? next : image)),
    );
  });
}
