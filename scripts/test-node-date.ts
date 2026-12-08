import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import { createWorkspace } from "../src/features/workspace/create-workspace";
import { buildDocx } from "../src/features/workspace/export-docx";
import { buildMarkdownZip } from "../src/features/workspace/export-markdown";
import { buildOutline } from "../src/features/workspace/export-outline";
import {
  addDays,
  formatNodeDate,
  fullNodeDate,
  normalizeNodeDate,
  setNodeDate,
  todayDay,
} from "../src/features/workspace/node-date";
import type {
  CanvasNode,
  WorkspaceDocument,
  WorkspaceNode,
} from "../src/features/workspace/types";
import { workspaceDocumentSchema } from "../src/features/workspace/workspace-schema";

const textNode = (extra: object = {}): WorkspaceNode =>
  ({
    id: randomUUID(),
    type: "text_node",
    position: { x: 0, y: 0 },
    width: 300,
    height: 200,
    title: "메모",
    text: "",
    ...extra,
  }) as WorkspaceNode;
const doc = (...nodes: WorkspaceNode[]): WorkspaceDocument => ({
  ...createWorkspace(),
  canvas: { width: 1600, height: 900, infinite: true },
  nodes,
});
const valid = (node: WorkspaceNode) =>
  workspaceDocumentSchema.safeParse(doc(node)).success;

test("날짜는 하루 또는 끝 날짜가 더 늦은 기간만 저장할 수 있다", () => {
  assert.ok(valid(textNode({ date: { start: "2026-03-02" } })));
  assert.ok(
    valid(textNode({ date: { start: "2026-03-02", end: "2026-03-04" } })),
  );
  for (const date of [
    { start: "2026-02-30" },
    { start: "2026-3-2" },
    { start: "2026-03-04", end: "2026-03-04" },
    { start: "2026-03-04", end: "2026-03-02" },
    { start: "2026-03-02", end: "" },
  ])
    assert.equal(valid(textNode({ date })), false, JSON.stringify(date));
});

test("체크리스트 노드에도 날짜를 넣을 수 있다(할 일은 안 됨)", () => {
  const { text: _text, ...base } = textNode() as WorkspaceNode & {
    text: string;
  };
  void _text;
  const list = {
    ...base,
    type: "checklist_node",
    items: [],
    date: { start: "2026-03-02" },
  } as unknown as WorkspaceNode;
  assert.ok(valid(list));
});

test("끝 날짜가 같으면 하루로, 더 이르면 앞뒤를 바꾼다", () => {
  assert.deepEqual(
    normalizeNodeDate({ start: "2026-03-04", end: "2026-03-04" }),
    { start: "2026-03-04" },
  );
  assert.deepEqual(
    normalizeNodeDate({ start: "2026-03-04", end: "2026-03-02" }),
    { start: "2026-03-02", end: "2026-03-04" },
  );
  assert.deepEqual(normalizeNodeDate({ start: "2026-03-02", end: "" }), {
    start: "2026-03-02",
  });
});

test("고른 노드들에 날짜를 넣고 지운다(하위 공간 경로 포함)", () => {
  const a = textNode();
  const b = textNode();
  const other = textNode();
  const sub: CanvasNode = {
    id: randomUUID(),
    type: "canvas_node",
    position: { x: 0, y: 0 },
    width: 260,
    height: 140,
    title: "하위",
    document: doc(a, b, other),
  };
  const root = doc(sub);
  const dated = setNodeDate(root, [sub.id], [a.id, b.id], {
    start: "2026-03-02",
    end: "2026-03-04",
  });
  const inner = (dated.nodes[0] as CanvasNode).document.nodes;
  assert.deepEqual(inner[0].date, { start: "2026-03-02", end: "2026-03-04" });
  assert.deepEqual(inner[1].date, inner[0].date);
  assert.equal(inner[2].date, undefined);
  assert.ok(workspaceDocumentSchema.safeParse(dated).success);

  const cleared = setNodeDate(dated, [sub.id], [a.id], null);
  const after = (cleared.nodes[0] as CanvasNode).document.nodes;
  assert.equal("date" in after[0], false);
  assert.deepEqual(after[1].date, inner[1].date);
  // 바뀐 게 없으면 같은 문서를 돌려준다(실행 취소 기록이 쌓이지 않게).
  assert.equal(setNodeDate(cleared, [sub.id], [a.id], null), cleared);
});

test("노드 머리 표시: 올해면 월/일, 다른 해가 끼면 연도까지", () => {
  const today = new Date(2026, 5, 1);
  assert.equal(formatNodeDate({ start: "2026-03-02" }, today), "3/2");
  assert.equal(
    formatNodeDate({ start: "2026-03-02", end: "2026-03-04" }, today),
    "3/2~3/4",
  );
  assert.equal(formatNodeDate({ start: "2025-12-30" }, today), "2025/12/30");
  assert.equal(
    formatNodeDate({ start: "2025-12-30", end: "2026-01-02" }, today),
    "2025/12/30~2026/1/2",
  );
  assert.equal(
    fullNodeDate({ start: "2026-03-02", end: "2026-03-04" }),
    "2026-03-02 ~ 2026-03-04",
  );
});

test("Markdown과 docx에 날짜가 글로 들어간다", () => {
  const node = textNode({
    title: "숙소 체크인",
    date: { start: "2026-03-02", end: "2026-03-04" },
  });
  const outline = buildOutline(doc(node), "여행");
  assert.equal(outline.items[0].date, "2026-03-02 ~ 2026-03-04");

  const md = strFromU8(
    unzipSync(buildMarkdownZip(outline, new Map()))["여행.md"],
  );
  assert.match(md, /날짜: 2026-03-02 ~ 2026-03-04/);

  const body = strFromU8(
    unzipSync(buildDocx(outline, new Map()))["word/document.xml"],
  );
  assert.match(body, /2026-03-02 ~ 2026-03-04/);
});

test("오늘과 다음 날을 YYYY-MM-DD로 만든다(달·해가 넘어가도)", () => {
  assert.equal(todayDay(new Date(2026, 2, 2, 23, 59)), "2026-03-02");
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});
