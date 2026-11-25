import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import NodeFrame, {
  type NodeFrameProps,
} from "@/features/workspace/node-frame";
import type { WorkspaceNode } from "@/features/workspace/types";
import { zoomedOutLabel } from "@/features/workspace/zoomed-out-label";

const base = {
  id: "node",
  position: { x: 0, y: 0 },
  width: 320,
  height: 220,
  title: "",
};
const text = (title: string, body = ""): WorkspaceNode => ({
  ...base,
  type: "text_node",
  title,
  text: body,
});
const link = (title: string, url: string): WorkspaceNode => ({
  ...base,
  type: "link_node",
  title,
  url,
});

test("60%부터는 큰 제목을 보이지 않는다", () => {
  assert.equal(zoomedOutLabel(text("제목"), 1), null);
  assert.equal(zoomedOutLabel(text("제목"), 0.6), null);
  assert.ok(zoomedOutLabel(text("제목"), 0.59));
});

test("화면에서 14px로 읽히는 크기다", () => {
  const label = zoomedOutLabel(text("제목"), 0.4)!;
  assert.ok(Math.abs(label.fontSize * 0.4 - 14) < 1e-9);
});

test("아주 작게 축소하면 글자가 노드를 넘지 않게 제한하고 한 줄은 남긴다", () => {
  const label = zoomedOutLabel(text("제목"), 0.1)!;
  assert.ok(label.fontSize <= 320 / 6);
  const small = zoomedOutLabel({ ...text("제목"), height: 80 }, 0.1)!;
  assert.equal(small.lines, 1);
  assert.ok(small.fontSize * 1.3 <= 80);
});

test("제목이 없는 텍스트 노드는 본문의 첫 줄을 쓴다", () => {
  assert.equal(
    zoomedOutLabel(text("  ", "\n  첫 줄 \n둘째 줄"), 0.4)!.text,
    "첫 줄",
  );
  assert.equal(zoomedOutLabel(text("제목", "첫 줄"), 0.4)!.text, "제목");
  assert.equal(zoomedOutLabel(text(""), 0.4), null);
});

test("제목 없는 이미지 노드는 그림만, 제목이 있으면 띠로 보인다", () => {
  const node: WorkspaceNode = {
    ...base,
    type: "image_node",
    image: { id: "i", width: 10, height: 10, byteLength: 1 },
  };
  assert.equal(zoomedOutLabel(node, 0.4), null);
  assert.equal(zoomedOutLabel({ ...node, title: "사진" }, 0.4)!.caption, true);
  assert.equal(zoomedOutLabel(text("제목"), 0.4)!.caption, false);
});

test("링크는 제목, 사이트 이름 순서고 유튜브 화면은 가리지 않는다", () => {
  const url = "https://example.com/a";
  assert.equal(zoomedOutLabel(link("내 링크", url), 0.4)!.text, "내 링크");
  assert.match(zoomedOutLabel(link("", url), 0.4)!.text, /example\.com/);
  assert.equal(zoomedOutLabel(link("", ""), 0.4), null);
  assert.equal(
    zoomedOutLabel(link("영상", "https://youtu.be/dQw4w9WgXcQ"), 0.4)!.caption,
    true,
  );
});

test("노드 틀은 축소했을 때만 큰 제목을 그리고, 입력을 막거나 두 번 읽히지 않는다", () => {
  const noop = () => {};
  const render = (zoom: number) => {
    const props: NodeFrameProps = {
      node: text("회의 메모"),
      selected: false,
      zoom,
      showPorts: false,
      activePort: null,
      onSelect: noop,
      onDragStart: noop,
      onResizeStart: noop,
      onConnectStart: noop,
      onChange: noop,
      onEditStart: noop,
      onEditEnd: noop,
      children: null,
    };
    return renderToStaticMarkup(createElement(NodeFrame, props));
  };
  assert.doesNotMatch(render(1), /data-zoomed-out-label/);
  const tag = render(0.4).match(/<div[^>]*data-zoomed-out-label[^>]*>/)?.[0];
  assert.ok(tag);
  assert.match(tag, /aria-hidden="true"/);
  assert.match(tag, /pointer-events-none/);
});
