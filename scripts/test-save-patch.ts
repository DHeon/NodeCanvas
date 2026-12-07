import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createWorkspace } from "../src/features/workspace/create-workspace";
import {
  applySavePatch,
  buildSavePatch,
} from "../src/features/workspace/save-patch";
import { sameValue } from "../src/features/workspace/timelapse";
import { workspaceDocumentSchema } from "../src/features/workspace/workspace-schema";
import type {
  CanvasNode,
  TextNode,
  WorkspaceDocument,
} from "../src/features/workspace/types";

function text(title: string, body = ""): TextNode {
  return {
    id: randomUUID(),
    type: "text_node",
    position: { x: 0, y: 0 },
    width: 320,
    height: 220,
    title,
    text: body,
  };
}

function fixture(): WorkspaceDocument {
  const document = createWorkspace();
  document.canvas.infinite = true;
  const inner = createWorkspace();
  inner.nodes.push(text("안쪽"));
  const canvas: CanvasNode = {
    id: randomUUID(),
    type: "canvas_node",
    position: { x: 400, y: 0 },
    width: 260,
    height: 140,
    title: "하위",
    document: inner,
  };
  document.nodes.push(text("A", "본문"), text("B"), canvas);
  document.connections.push({
    id: randomUUID(),
    source: { nodeId: document.nodes[0].id, side: "right" },
    target: { nodeId: document.nodes[1].id, side: "left" },
  });
  document.drawing = {
    strokes: [1, 2, 3].map((n) => ({
      id: randomUUID(),
      color: "moss",
      width: 4,
      points: [n, n, n + 10, n + 10],
    })),
  };
  return workspaceDocumentSchema.parse(document);
}

/** 서버가 하는 일: 저장된 문서에 바뀐 부분을 얹어 검사한다. */
function serverApply(base: WorkspaceDocument, next: WorkspaceDocument) {
  const patch = buildSavePatch(base, next);
  assert.ok(patch, "바뀐 부분을 만들 수 있어야 한다");
  const result = workspaceDocumentSchema.parse(
    applySavePatch(workspaceDocumentSchema.parse(base), patch),
  );
  assert.ok(sameValue(result, workspaceDocumentSchema.parse(next)));
  return patch;
}

test("노드 글 하나를 고치면 그 노드만 보낸다", () => {
  const base = fixture();
  const next = structuredClone(base);
  (next.nodes[0] as TextNode).text = "고친 본문";
  const patch = serverApply(base, next);
  assert.deepEqual(
    patch.set.map(([key]) => key),
    [`node||${base.nodes[0].id}`],
  );
  assert.deepEqual(patch.del, []);
});

test("노드 추가·삭제, 하위 캔버스 안 편집, 선 삭제, 태그가 그대로 옮겨진다", () => {
  const base = fixture();
  const next = structuredClone(base);
  next.nodes.splice(1, 1);
  next.connections = [];
  next.nodes.push(text("C"));
  const canvas = next.nodes.find(
    (node): node is CanvasNode => node.type === "canvas_node",
  )!;
  canvas.document.nodes.push(text("안쪽 둘"));
  next.tags = [{ id: randomUUID(), name: "여행", color: "teal" }];
  next.nodes[0].tags = [next.tags[0].id];
  serverApply(base, next);
});

test("노드 순서(겹침 순서)가 바뀌어도 같은 문서가 된다", () => {
  const base = fixture();
  const next = structuredClone(base);
  next.nodes.reverse();
  serverApply(base, next);
});

test("획이 가운데에서 쪼개져 순서가 달라지면 바뀐 부분 대신 전체를 보낸다", () => {
  const base = fixture();
  const next = structuredClone(base);
  const strokes = next.drawing!.strokes;
  strokes.splice(1, 1, { ...strokes[1], id: randomUUID() });
  assert.equal(buildSavePatch(base, next), null);
});

test("내용이 같으면 바뀐 부분이 비어 있다", () => {
  const base = fixture();
  const patch = buildSavePatch(base, structuredClone(base));
  assert.deepEqual(patch, { set: [], del: [] });
});

test("큰 문서에서 노드 하나를 고쳐도 보내는 양은 몇 KB다", () => {
  const base = fixture();
  for (let i = 0; i < 990; i++)
    base.nodes.push(text(`노드 ${i}`, "가".repeat(1000)));
  const next = structuredClone(base);
  (next.nodes[500] as TextNode).title = "고침";
  const patch = serverApply(base, next);
  const full = Buffer.byteLength(JSON.stringify(next));
  const sent = Buffer.byteLength(JSON.stringify(patch));
  assert.ok(full > 3_000_000, `전체 ${full}`);
  assert.ok(sent < 5_000, `보낸 양 ${sent}`);
});
