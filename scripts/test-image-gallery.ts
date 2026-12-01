import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { createWorkspace } from "../src/features/workspace/create-workspace";
import { workspaceDocumentSchema } from "../src/features/workspace/workspace-schema";
import {
  addNodeImages,
  galleryLayout,
  gallerySize,
  MAX_NODE_IMAGES,
  nodeImages,
  removeNodeImageAt,
  setNodeImageCaption,
} from "../src/features/workspace/image-gallery";
import {
  fitNodeSize,
  replaceNodeImage,
} from "../src/features/workspace/node-transform";
import {
  referencedImageIds,
  replaceImages,
} from "../src/features/workspace/project-archive";
import { buildOutline } from "../src/features/workspace/export-outline";
import type {
  ImageNode,
  ImageReference,
  WorkspaceDocument,
} from "../src/features/workspace/types";

const ref = (width = 600, height = 400): ImageReference => ({
  id: randomUUID(),
  width,
  height,
  byteLength: 5000,
});

function fixture(): { document: WorkspaceDocument; id: string } {
  const document = createWorkspace();
  document.canvas.infinite = true;
  const node: ImageNode = {
    id: randomUUID(),
    type: "image_node",
    title: "여행",
    position: { x: 0, y: 0 },
    width: 360,
    height: 280,
    image: null,
  };
  document.nodes = [node];
  return { document, id: node.id };
}
const imageNode = (document: WorkspaceDocument) =>
  document.nodes[0] as ImageNode;

test("사진 목록은 첫 사진(image)과 나머지(moreImages)를 이어 읽는다", () => {
  const { document, id } = fixture();
  assert.deepEqual(nodeImages(imageNode(document)), []);
  const [a, b, c] = [ref(), ref(), ref()];
  const next = addNodeImages(document, id, [a, b, c]);
  const node = imageNode(next);
  assert.deepEqual(node.image, a);
  assert.deepEqual(node.moreImages, [b, c]);
  assert.deepEqual(nodeImages(node), [a, b, c]);
});

test("사진이 있는 노드에 넣으면 뒤에 붙고 최대 개수에서 멈춘다", () => {
  const { document, id } = fixture();
  const first = ref();
  const one = addNodeImages(document, id, [first]);
  const more = Array.from({ length: MAX_NODE_IMAGES + 5 }, () => ref());
  const full = nodeImages(imageNode(addNodeImages(one, id, more)));
  assert.equal(full.length, MAX_NODE_IMAGES);
  assert.deepEqual(full[0], first);
  assert.deepEqual(full[1], more[0]);
});

test("사진 한 장이면 예전처럼 비율에 맞춘 크기, 여러 장이 되면 격자 크기로 넓힌다", () => {
  const { document, id } = fixture();
  const one = imageNode(addNodeImages(document, id, [ref(600, 300)]));
  assert.equal(one.moreImages, undefined);
  assert.ok(Math.abs((one.height - 48) * 2 - one.width) < 1);
  const many = imageNode(
    addNodeImages(document, id, [ref(), ref(), ref(), ref()]),
  );
  const size = gallerySize(4);
  assert.equal(many.width, size.width);
  assert.equal(many.height, size.height);
});

test("여러 장인 노드는 비율에 묶이지 않고 자유롭게 크기를 바꾼다", () => {
  const { document, id } = fixture();
  const node = imageNode(addNodeImages(document, id, [ref(), ref()]));
  const size = fitNodeSize(node, document.canvas, 500, 500);
  assert.deepEqual(size, { width: 500, height: 500 });
});

test("사진 하나를 빼면 다음 사진이 자리를 잇고, 마지막 사진을 빼면 빈 노드가 된다", () => {
  const { document, id } = fixture();
  const [a, b] = [ref(), ref()];
  let next = addNodeImages(document, id, [a, b]);
  next = removeNodeImageAt(next, id, 0);
  assert.deepEqual(nodeImages(imageNode(next)), [b]);
  assert.equal(imageNode(next).moreImages, undefined);
  next = removeNodeImageAt(next, id, 0);
  assert.equal(imageNode(next).image, null);
  assert.equal(removeNodeImageAt(next, id, 0), next);
});

test("사진 제목은 앞뒤 공백 없이 저장하고, 비우면 지운다", () => {
  const { document, id } = fixture();
  let next = addNodeImages(document, id, [ref(), ref()]);
  next = setNodeImageCaption(next, id, 1, "  교토  ");
  assert.equal(nodeImages(imageNode(next))[1].caption, "교토");
  assert.equal(setNodeImageCaption(next, id, 1, "교토"), next);
  next = setNodeImageCaption(next, id, 1, " ");
  assert.equal("caption" in nodeImages(imageNode(next))[1], false);
});

test("전체 제거는 나머지 사진까지 비운다", () => {
  const { document, id } = fixture();
  const next = replaceNodeImage(
    addNodeImages(document, id, [ref(), ref()]),
    id,
    null,
  );
  assert.equal(imageNode(next).image, null);
  assert.equal(imageNode(next).moreImages, undefined);
});

test("여러 장과 사진 제목은 저장 형식을 통과하고, 첫 사진 없는 나머지는 거절한다", () => {
  const { document, id } = fixture();
  let next = addNodeImages(document, id, [ref(), ref()]);
  next = setNodeImageCaption(next, id, 0, "오사카");
  assert.deepEqual(
    workspaceDocumentSchema.parse(JSON.parse(JSON.stringify(next))),
    next,
  );
  const orphan = structuredClone(next);
  imageNode(orphan).image = null;
  assert.equal(workspaceDocumentSchema.safeParse(orphan).success, false);
  const long = setNodeImageCaption(next, id, 0, "가".repeat(200));
  assert.ok(nodeImages(imageNode(long))[0].caption!.length <= 60);
});

test("격자는 칸이 가장 크게 나오는 열 수를 고르고 영역을 빈틈없이 나눈다", () => {
  const wide = galleryLayout(4, 400, 100, 0);
  assert.equal(wide.columns, 4);
  const square = galleryLayout(4, 200, 200, 0);
  assert.equal(square.columns, 2);
  assert.deepEqual(square.cells[3], {
    x: 100,
    y: 100,
    width: 100,
    height: 100,
  });
  const gapped = galleryLayout(3, 310, 100, 5);
  assert.equal(gapped.columns, 3);
  assert.deepEqual(gapped.cells[1], { x: 105, y: 0, width: 100, height: 100 });
  assert.deepEqual(galleryLayout(0, 100, 100, 4).cells, []);
});

test("저장 검사·묶어 내보내기·문서 내보내기가 모든 사진을 함께 다룬다", () => {
  const { document, id } = fixture();
  const [a, b] = [ref(), ref()];
  let next = addNodeImages(document, id, [a, b]);
  next = setNodeImageCaption(next, id, 1, "나라");
  assert.deepEqual(referencedImageIds(next).sort(), [a.id, b.id].sort());

  const fresh = { ...ref(), id: randomUUID() };
  const replaced = replaceImages(next, new Map([[b.id, fresh]]));
  assert.equal(replaced.missing, 1);
  assert.deepEqual(nodeImages(imageNode(replaced.document)), [
    { ...fresh, caption: "나라" },
  ]);

  const outline = buildOutline(next, "여행");
  assert.deepEqual(
    outline.items[0].images.map((image) => image.id),
    [a.id, b.id],
  );
});
