import type { NodeDate, WorkspaceDocument, WorkspaceNode } from "./types";
import { updateWorkspaceAtPath } from "./workspace-tree";

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "YYYY-MM-DD" 꼴이고 달력에 있는 날인지(2월 30일 같은 날은 아니다). */
export function isValidDay(value: string): boolean {
  const match = DAY_PATTERN.exec(value);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** 끝 날짜가 비었거나 시작과 같으면 하루로, 시작보다 이르면 앞뒤를 바꾼다. */
export function normalizeNodeDate(date: {
  start: string;
  end?: string;
}): NodeDate {
  const { start, end } = date;
  if (!end || end === start) return { start };
  return end < start ? { start: end, end: start } : { start, end };
}

/** path 공간의 nodeIds 노드에 날짜를 넣는다. null이면 날짜를 지운다. 바뀐 게 없으면 같은 문서. */
export function setNodeDate(
  root: WorkspaceDocument,
  path: readonly string[],
  nodeIds: readonly string[],
  date: NodeDate | null,
): WorkspaceDocument {
  const ids = new Set(nodeIds);
  const next = date && normalizeNodeDate(date);
  return updateWorkspaceAtPath(root, path, (document) => {
    let changed = false;
    const nodes = document.nodes.map((node): WorkspaceNode => {
      if (!ids.has(node.id)) return node;
      if (!next) {
        if (!node.date) return node;
        changed = true;
        const copy = { ...node };
        delete copy.date;
        return copy;
      }
      if (node.date?.start === next.start && node.date.end === next.end)
        return node;
      changed = true;
      return { ...node, date: next };
    });
    return changed ? { ...document, nodes } : document;
  });
}

function parts(day: string) {
  const [year, month, date] = day.split("-").map(Number);
  return { year, month, date };
}

/** 노드 머리에 보일 짧은 날짜. 모두 올해면 "3/2~3/4", 다른 해가 끼면 연도까지 붙인다. */
export function formatNodeDate(date: NodeDate, today = new Date()): string {
  const days = [date.start, ...(date.end ? [date.end] : [])].map(parts);
  const withYear = days.some((day) => day.year !== today.getFullYear());
  return days
    .map((day) =>
      withYear
        ? `${day.year}/${day.month}/${day.date}`
        : `${day.month}/${day.date}`,
    )
    .join("~");
}

/** 내보내기·읽기 도구용 전체 날짜. "2026-03-02" 또는 "2026-03-02 ~ 2026-03-04". */
export function fullNodeDate(date: NodeDate): string {
  return date.end ? `${date.start} ~ ${date.end}` : date.start;
}

const pad = (value: number) => String(value).padStart(2, "0");

/** 이 컴퓨터 시간대의 오늘("YYYY-MM-DD"). 날짜 특성을 처음 넣을 때 쓴다. */
export function todayDay(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** day에서 count일 뒤("YYYY-MM-DD"). 끝 날짜를 처음 넣을 때 다음 날로 쓴다. */
export function addDays(day: string, count: number): string {
  const { year, month, date } = parts(day);
  const next = new Date(Date.UTC(year, month - 1, date + count));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}
