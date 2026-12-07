import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createWorkspace } from "../src/features/workspace/create-workspace";
import {
  IMAGE_GRACE_MS,
  hideMissingImages,
  planImageSweep,
} from "../src/features/workspace/image-cleanup";
import type { TimelapseFrame } from "../src/features/workspace/timelapse";
import type {
  CanvasNode,
  ImageNode,
  ImageReference,
  WorkspaceDocument,
} from "../src/features/workspace/types";

const NOW = new Date("2026-12-07T12:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const DAY = 24 * 60 * 60 * 1000;

const ref = (): ImageReference => ({
  id: randomUUID(),
  width: 600,
  height: 400,
  byteLength: 1000,
});
const imageNode = (...images: ImageReference[]): ImageNode => ({
  id: randomUUID(),
  type: "image_node",
  position: { x: 0, y: 0 },
  width: 300,
  height: 200,
  title: "사진",
  image: images[0] ?? null,
  ...(images.length > 1 ? { moreImages: images.slice(1) } : {}),
});
const doc = (...nodes: WorkspaceDocument["nodes"]): WorkspaceDocument => ({
  ...createWorkspace(),
  nodes,
});
const frame = (
  document: WorkspaceDocument,
  estimated = false,
): TimelapseFrame => ({
  document,
  entered: [],
  changed: [],
  strokes: [],
  estimated,
});

test("문서에 있는 사진은 남기고, 빠졌던 사진이 돌아오면 지울 날짜를 지운다", () => {
  const plan = planImageSweep(
    [
      { id: "a", detachedAt: null },
      { id: "b", detachedAt: ago(10 * DAY) },
    ],
    new Set(["a", "b"]),
    NOW,
  );
  assert.deepEqual(plan, { reattach: ["b"], detach: [], remove: [] });
});

test("문서에서 처음 빠진 사진은 지금 시각을 적고 바로 지우지 않는다", () => {
  const plan = planImageSweep([{ id: "a", detachedAt: null }], new Set(), NOW);
  assert.deepEqual(plan, { reattach: [], detach: ["a"], remove: [] });
});

test("빠진 지 7일이 안 된 사진은 그대로, 7일이 지난 사진만 지운다", () => {
  assert.equal(IMAGE_GRACE_MS, 7 * DAY);
  const plan = planImageSweep(
    [
      { id: "fresh", detachedAt: ago(7 * DAY - 1000) },
      { id: "old", detachedAt: ago(7 * DAY + 1000) },
    ],
    new Set(),
    NOW,
  );
  assert.deepEqual(plan, { reattach: [], detach: [], remove: ["old"] });
});

test("타임랩스: 지운 사진은 건너뛰고 남은 사진만 보여 준다", () => {
  const live = ref();
  const gone = ref();
  const node = imageNode(gone, live);
  const { frames } = hideMissingImages(
    { frames: [frame(doc(node))], estimatedCount: 0 },
    new Set([live.id]),
  );
  const shown = frames[0].document.nodes[0] as ImageNode;
  assert.equal(shown.image?.id, live.id);
  assert.equal(shown.moreImages, undefined);
});

test("타임랩스: 사진이 모두 지워진 노드와 그 연결선은 숨기고 빈 사진 노드는 둔다", () => {
  const gone = imageNode(ref());
  const empty = imageNode();
  const document: WorkspaceDocument = {
    ...doc(gone, empty),
    connections: [
      {
        id: randomUUID(),
        source: { nodeId: gone.id, side: "right" },
        target: { nodeId: empty.id, side: "left" },
      },
    ],
  };
  const { frames } = hideMissingImages(
    { frames: [frame(doc()), frame(document)], estimatedCount: 0 },
    new Set(),
  );
  const last = frames.at(-1)!.document;
  assert.deepEqual(
    last.nodes.map((node) => node.id),
    [empty.id],
  );
  assert.deepEqual(last.connections, []);
});

test("타임랩스: 지운 사진만 나타나던 장면은 건너뛰고 추정 장면 수도 맞춘다", () => {
  const gone = imageNode(ref());
  const keep = imageNode();
  const { frames, estimatedCount } = hideMissingImages(
    {
      frames: [
        frame(doc(), true),
        frame(doc(gone), true),
        frame(doc(gone, keep), false),
      ],
      estimatedCount: 2,
    },
    new Set(),
  );
  assert.equal(frames.length, 2);
  assert.equal(estimatedCount, 1);
  assert.deepEqual(
    frames[1].document.nodes.map((node) => node.id),
    [keep.id],
  );
});

test("타임랩스: 하위 캔버스 안의 지운 사진도 숨긴다", () => {
  const gone = imageNode(ref());
  const sub: CanvasNode = {
    id: randomUUID(),
    type: "canvas_node",
    position: { x: 0, y: 0 },
    width: 300,
    height: 200,
    title: "하위",
    document: doc(gone),
  };
  const { frames } = hideMissingImages(
    { frames: [frame(doc(sub))], estimatedCount: 0 },
    new Set(),
  );
  const shown = frames[0].document.nodes[0] as CanvasNode;
  assert.deepEqual(shown.document.nodes, []);
});
