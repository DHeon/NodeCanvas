import assert from "node:assert/strict";
import test from "node:test";
import { findCutConnections } from "@/features/workspace/connection-cut";
import type { NodeConnection, WorkspaceNode } from "@/features/workspace/types";

const node = (id: string, x: number, y: number): WorkspaceNode => ({
  id,
  type: "text_node",
  position: { x, y },
  width: 100,
  height: 100,
  title: "",
  text: "",
});

// a(0..100)의 오른쪽 → b(300..400)의 왼쪽. 선은 y=50 근처를 지난다.
const nodes = [node("a", 0, 0), node("b", 300, 0), node("c", 0, 300)];
const ab: NodeConnection = {
  id: "ab",
  source: { nodeId: "a", side: "right" },
  target: { nodeId: "b", side: "left" },
};
const ac: NodeConnection = {
  id: "ac",
  source: { nodeId: "a", side: "bottom" },
  target: { nodeId: "c", side: "top" },
};

test("칼로 그은 선이 지나간 연결선만 잘린다", () => {
  const cut = [
    { x: 200, y: -50 },
    { x: 200, y: 150 },
  ];
  assert.deepEqual(findCutConnections(nodes, [ab, ac], undefined, cut), ["ab"]);
});

test("여러 점으로 그은 선은 지나간 모든 연결선을 자른다", () => {
  const cut = [
    { x: 200, y: -50 },
    { x: 200, y: 150 },
    { x: -50, y: 200 },
    { x: 150, y: 200 },
  ];
  assert.deepEqual(findCutConnections(nodes, [ab, ac], undefined, cut).sort(), [
    "ab",
    "ac",
  ]);
});

test("선에 닿지 않으면 아무것도 자르지 않는다", () => {
  const cut = [
    { x: 500, y: -50 },
    { x: 500, y: 150 },
  ];
  assert.deepEqual(findCutConnections(nodes, [ab, ac], undefined, cut), []);
  assert.deepEqual(
    findCutConnections(nodes, [ab], undefined, [{ x: 200, y: 50 }]),
    [],
  );
});

test("곡선은 휘어진 실제 경로로 판정한다", () => {
  // a 오른쪽 → c 오른쪽: 곡선이 오른쪽으로 크게 불룩하다(직선 x=100 위가 아니다).
  const bulge: NodeConnection = {
    id: "bulge",
    source: { nodeId: "a", side: "right" },
    target: { nodeId: "c", side: "right" },
  };
  const cut = [
    { x: 150, y: 150 },
    { x: 250, y: 250 },
  ];
  assert.deepEqual(findCutConnections(nodes, [bulge], undefined, cut), [
    "bulge",
  ]);
});

test("90도 선은 꺾인 경로로 판정한다", () => {
  // a 오른쪽 → c 위: 90도 선은 x=50 세로선으로 내려가고, 곡선은 x≈100 근처로 내려간다.
  const elbow: NodeConnection = {
    id: "elbow",
    source: { nodeId: "a", side: "right" },
    target: { nodeId: "c", side: "top" },
  };
  const cut = [
    { x: 30, y: 150 },
    { x: 70, y: 150 },
  ];
  assert.deepEqual(findCutConnections(nodes, [elbow], "orthogonal", cut), [
    "elbow",
  ]);
  assert.deepEqual(findCutConnections(nodes, [elbow], "curved", cut), []);
});

test("양 끝 노드가 없는 연결선은 건너뛴다", () => {
  const orphan: NodeConnection = {
    id: "orphan",
    source: { nodeId: "a", side: "right" },
    target: { nodeId: "missing", side: "left" },
  };
  const cut = [
    { x: 200, y: -500 },
    { x: 200, y: 500 },
  ];
  assert.deepEqual(findCutConnections(nodes, [orphan], undefined, cut), []);
});
