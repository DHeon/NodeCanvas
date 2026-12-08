import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createWorkspace } from "../src/features/workspace/create-workspace";
import {
  createNode,
  newNodeSize,
} from "../src/features/workspace/node-factory";
import { workspaceDocumentSchema } from "../src/features/workspace/workspace-schema";
import type { WorkspaceNode } from "../src/features/workspace/types";

const types: WorkspaceNode["type"][] = [
  "text_node",
  "image_node",
  "canvas_node",
  "link_node",
  "checklist_node",
];

test("새 노드 크기: 무한 캔버스는 기본 크기, 작은 유한 캔버스는 캔버스 안으로 줄인다", () => {
  assert.deepEqual(
    newNodeSize("link_node", { width: 100, height: 100, infinite: true }),
    { width: 480, height: 318 },
  );
  assert.deepEqual(newNodeSize("text_node", { width: 200, height: 150 }), {
    width: 200,
    height: 150,
  });
  assert.deepEqual(newNodeSize("canvas_node", { width: 2000, height: 1200 }), {
    width: 260,
    height: 140,
  });
});

test("종류마다 빈 노드를 만들고, 만든 문서는 저장 조건을 통과한다", () => {
  const document = createWorkspace();
  for (const type of types) {
    const node = createNode(
      type,
      {
        id: randomUUID(),
        position: { x: 10, y: 20 },
        ...newNodeSize(type, document.canvas),
      },
      document.canvas,
    );
    assert.equal(node.type, type);
    assert.deepEqual(node.position, { x: 10, y: 20 });
    document.nodes.push(node);
  }
  assert.ok(workspaceDocumentSchema.safeParse(document).success);
  const titles = Object.fromEntries(
    document.nodes.map((n) => [n.type, n.title]),
  );
  assert.equal(titles.canvas_node, "새 작업 공간");
  assert.equal(titles.checklist_node, "체크리스트");
  assert.equal(titles.text_node, "");
});

test("새 텍스트 노드의 글자 크기는 자동이다", () => {
  const canvas = createWorkspace().canvas;
  const node = createNode(
    "text_node",
    { id: randomUUID(), position: { x: 0, y: 0 }, width: 320, height: 220 },
    canvas,
  );
  assert.equal(node.type, "text_node");
  if (node.type !== "text_node") return;
  assert.deepEqual(node.textStyle, { size: "auto" });
});

test("새 하위 캔버스는 지금 공간의 선 모양·점 배경 설정을 물려받는다", () => {
  const parent = createWorkspace().canvas;
  parent.lineStyle = "orthogonal";
  parent.grid = false;
  const node = createNode(
    "canvas_node",
    { id: randomUUID(), position: { x: 0, y: 0 }, width: 260, height: 140 },
    parent,
  );
  assert.equal(node.type, "canvas_node");
  if (node.type !== "canvas_node") return;
  assert.equal(node.document.canvas.lineStyle, "orthogonal");
  assert.equal(node.document.canvas.grid, false);
});
