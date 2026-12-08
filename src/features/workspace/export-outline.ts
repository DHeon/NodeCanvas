import { fullNodeDate } from "./node-date";
import { nodeImages } from "./image-gallery";
import { buildChecklist } from "./checklist";
import { linkHostLabel } from "./link-embed";
import type {
  ImageReference,
  TagDefinition,
  WorkspaceDocument,
  WorkspaceNode,
} from "./types";
import { canvasNodeTitle, nodeDisplayName } from "./workspace-tree";

/**
 * Markdown·docx 내보내기가 함께 쓰는 정리. 캔버스 하나가 섹션 하나,
 * 노드는 읽는 순서(위→아래, 같은 줄은 왼쪽→오른쪽)의 항목이다.
 */
export type OutlineSection = { title: string; items: OutlineItem[] };

export type OutlineItem = {
  id: string;
  type: WorkspaceNode["type"];
  /** 노드 제목(앞뒤 공백 없이). 캔버스 노드는 제목이 없어도 기본 이름. */
  title: string;
  /** 할 일 역할. inChecklist: 같은 캔버스의 체크리스트 노드와 이어져 그 목록에도 나온다. */
  todo: { done: boolean; inChecklist: boolean } | null;
  /** 날짜 특성("2026-03-02" 또는 "2026-03-02 ~ 2026-03-04"). 없으면 null. */
  date: string | null;
  /** 텍스트 노드 본문. */
  text: string;
  /** 링크 노드 주소와, 제목 대신 보일 이름(미리보기 제목·사이트). */
  url: string;
  linkLabel: string;
  /** 이미지 노드의 사진(사진 제목 포함). */
  images: ImageReference[];
  checklist: { text: string; done: boolean }[];
  /** 캔버스 노드 안쪽. */
  section: OutlineSection | null;
  tags: string[];
  group: string | null;
  /** 연결선으로 이어진 노드 이름(읽는 순서). */
  connected: string[];
};

/** 위→아래로 줄을 나누고 줄 안에서는 왼쪽→오른쪽. 줄 높이의 절반 안쪽으로 어긋나면 같은 줄. */
export function readingOrder<T extends WorkspaceNode>(
  nodes: readonly T[],
): T[] {
  const sorted = [...nodes].sort(
    (a, b) => a.position.y - b.position.y || a.position.x - b.position.x,
  );
  const rows: { top: number; height: number; nodes: T[] }[] = [];
  for (const node of sorted) {
    const row = rows.at(-1);
    if (row && node.position.y < row.top + row.height / 2) {
      row.nodes.push(node);
      row.height = Math.min(row.height, node.height);
    } else
      rows.push({ top: node.position.y, height: node.height, nodes: [node] });
  }
  return rows.flatMap((row) =>
    row.nodes.sort((a, b) => a.position.x - b.position.x),
  );
}

export function buildOutline(
  root: WorkspaceDocument,
  title: string,
): OutlineSection {
  const tags = new Map<string, TagDefinition>(
    (root.tags ?? []).map((tag) => [tag.id, tag]),
  );
  return section(root, title.trim() || "제목 없음", tags);
}

function section(
  document: WorkspaceDocument,
  title: string,
  tags: Map<string, TagDefinition>,
): OutlineSection {
  const groups = new Map(
    (document.groups ?? []).map((group) => [group.id, group.title]),
  );
  const ordered = readingOrder(document.nodes);
  const rank = new Map(ordered.map((node, index) => [node.id, index]));
  const byId = new Map(ordered.map((node) => [node.id, node]));
  const neighbors = new Map<string, Set<string>>();
  for (const { source, target } of document.connections) {
    if (source.nodeId === target.nodeId) continue;
    for (const [from, to] of [
      [source.nodeId, target.nodeId],
      [target.nodeId, source.nodeId],
    ]) {
      if (!byId.has(to)) continue;
      const set = neighbors.get(from) ?? new Set();
      set.add(to);
      neighbors.set(from, set);
    }
  }

  const checklistIds = new Set(
    ordered.flatMap((node) =>
      node.type === "checklist_node" ? [node.id] : [],
    ),
  );
  const items = ordered.map((node): OutlineItem => {
    const connected = [...(neighbors.get(node.id) ?? [])]
      .sort((a, b) => rank.get(a)! - rank.get(b)!)
      .map((other) => nodeDisplayName(byId.get(other)!));
    const item: OutlineItem = {
      id: node.id,
      type: node.type,
      title: node.title.trim(),
      todo:
        node.role?.kind === "todo"
          ? {
              done: node.role.done,
              inChecklist: [...(neighbors.get(node.id) ?? [])].some((other) =>
                checklistIds.has(other),
              ),
            }
          : null,
      date: node.date ? fullNodeDate(node.date) : null,
      text: "",
      url: "",
      linkLabel: "",
      images: [],
      checklist: [],
      section: null,
      tags: (node.tags ?? []).flatMap((tagId) => {
        const tag = tags.get(tagId);
        return tag ? [tag.name] : [];
      }),
      group: node.groupId ? (groups.get(node.groupId) ?? null) : null,
      connected,
    };
    switch (node.type) {
      case "text_node":
        item.text = node.text;
        break;
      case "link_node":
        item.url = node.url;
        item.linkLabel =
          node.preview?.title?.trim() ||
          (node.url ? linkHostLabel(node.url) : "");
        break;
      case "image_node":
        item.images = nodeImages(node);
        break;
      case "checklist_node":
        item.checklist = buildChecklist(document, node.id).entries.map(
          (entry) =>
            entry.kind === "node"
              ? { text: nodeDisplayName(entry.node), done: entry.done }
              : { text: entry.item.text, done: entry.item.done },
        );
        break;
      case "canvas_node":
        item.title = canvasNodeTitle(node);
        item.section = section(node.document, item.title, tags);
        break;
    }
    return item;
  });
  return { title, items };
}

/**
 * 항목의 소제목. 제목이 없는 링크는 링크 이름(미리보기 제목·사이트)을 써서
 * 앞 노드의 내용과 섞이지 않게 한다. 없으면 빈 문자열.
 */
export function itemHeading(item: OutlineItem): string {
  if (isLooseTodo(item)) return "";
  if (item.title) return item.title;
  if (item.type === "link_node" && item.url) return item.linkLabel;
  return "";
}

/** 체크리스트에 이어지지 않은 할 일. 소제목 대신 한 줄 체크 항목으로 쓴다. */
export function isLooseTodo(item: OutlineItem): boolean {
  return !!item.todo && !item.todo.inChecklist;
}

/** 한 줄 체크 항목의 글. 제목이 없으면 "할 일". */
export function todoLabel(item: OutlineItem): string {
  return item.title || "할 일";
}

/** 소제목으로 링크 이름을 썼으면 링크 글은 주소로. */
export function linkText(item: OutlineItem): string {
  return item.title ? item.linkLabel || item.url : item.url;
}

/** 내보낼 게 아무것도 없는 노드(빈 텍스트·빈 이미지·주소 없는 링크). */
export function isEmptyItem(item: OutlineItem): boolean {
  if (item.title || item.todo || item.date) return false;
  switch (item.type) {
    case "text_node":
      return !item.text.trim();
    case "image_node":
      return !item.images.length;
    case "link_node":
      return !item.url;
    default:
      return false;
  }
}

/** 문단 나누기: 빈 줄로 문단, 문단 안은 줄 목록. */
export function paragraphs(text: string): string[][] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((block) => block.split("\n").map((line) => line.trimEnd()))
    .map((lines) => {
      while (lines.length && !lines[0].trim()) lines.shift();
      while (lines.length && !lines.at(-1)!.trim()) lines.pop();
      return lines;
    })
    .filter((lines) => lines.length > 0);
}

/** 파일·폴더 이름에 쓸 수 없는 글자를 바꾸고 길이를 줄인다. */
export function safeFileName(name: string, fallback = "제목 없음"): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 80)
    .trim();
  return cleaned || fallback;
}
