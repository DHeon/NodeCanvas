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

test("글자가 노드를 넘지 않게 제한하고 한 줄은 남긴다", () => {
  const label = zoomedOutLabel(text("제목"), 0.2)!;
  assert.ok(label.fontSize <= 320 / 6);
  const small = zoomedOutLabel({ ...text("제목"), height: 80 }, 0.2)!;
  assert.equal(small.lines, 1);
  assert.ok(small.fontSize * 1.3 <= 80);
});

test("화면에서 9px보다 작아질 만큼 작은 노드는 글자를 줄이지 않고 숨긴다", () => {
  assert.equal(zoomedOutLabel(text("제목"), 0.4)!.showText, true);
  const far = zoomedOutLabel(text("제목"), 0.1)!;
  assert.equal(far.showText, false);
  assert.equal(far.text, "제목");
  const tiny = zoomedOutLabel({ ...text("제목"), width: 60, height: 40 }, 0.4)!;
  assert.equal(tiny.showText, false);
});

test("여백·색 막대는 화면 기준 크기지만 노드보다 커지지 않는다", () => {
  const label = zoomedOutLabel(text("제목"), 0.5)!;
  assert.ok(Math.abs(label.padding * 0.5 - 10) < 1e-9);
  assert.ok(Math.abs(label.stripe * 0.5 - 4) < 1e-9);
  const far = zoomedOutLabel(text("제목"), 0.05)!;
  assert.ok(far.padding <= 320 * 0.08);
  assert.ok(far.stripe <= 320 * 0.03);
});

test("제목이 없는 텍스트 노드는 본문의 첫 줄을 쓴다", () => {
  assert.equal(
    zoomedOutLabel(text("  ", "\n  첫 줄 \n둘째 줄"), 0.4)!.text,
    "첫 줄",
  );
  assert.equal(zoomedOutLabel(text("제목", "첫 줄"), 0.4)!.text, "제목");
  const empty = zoomedOutLabel(text(""), 0.4)!;
  assert.equal(empty.text, "");
  assert.equal(empty.showText, false);
});

test("제목 없는 이미지 노드는 그림만, 제목이 있으면 띠로 보인다", () => {
  const node: WorkspaceNode = {
    ...base,
    type: "image_node",
    image: { id: "i", width: 10, height: 10, byteLength: 1 },
  };
  assert.equal(zoomedOutLabel(node, 0.4)!.showText, false);
  assert.equal(zoomedOutLabel({ ...node, title: "사진" }, 0.4)!.caption, true);
  assert.equal(zoomedOutLabel(text("제목"), 0.4)!.caption, false);
});

test("링크는 제목, 사이트 이름 순서고 유튜브 화면은 가리지 않는다", () => {
  const url = "https://example.com/a";
  assert.equal(zoomedOutLabel(link("내 링크", url), 0.4)!.text, "내 링크");
  assert.match(zoomedOutLabel(link("", url), 0.4)!.text, /example\.com/);
  assert.equal(zoomedOutLabel(link("", ""), 0.4)!.showText, false);
  assert.equal(
    zoomedOutLabel(link("영상", "https://youtu.be/dQw4w9WgXcQ"), 0.4)!.caption,
    true,
  );
});

test("노드 틀은 축소했을 때만 큰 제목을 그리고, 입력을 막거나 두 번 읽히지 않는다", () => {
  const noop = () => {};
  const render = (zoom: number, extra: Partial<NodeFrameProps> = {}) => {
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
      ...extra,
    };
    return renderToStaticMarkup(createElement(NodeFrame, props));
  };
  assert.doesNotMatch(render(1), /data-zoomed-out-label/);
  const tag = render(0.4).match(/<div[^>]*data-zoomed-out-label[^>]*>/)?.[0];
  assert.ok(tag);
  assert.match(tag, /aria-hidden="true"/);
  assert.match(tag, /pointer-events-none/);
});

const tagDefs = [
  { id: "t1", name: "아이디어", color: "teal" as const },
  { id: "t2", name: "급함", color: "rose" as const },
];

/** 축소한 노드 틀을 그려 큰 제목 덮개 부분만 돌려준다(없으면 빈 문자열). */
function overlayOf(
  node: WorkspaceNode,
  zoom = 0.4,
  tags: NodeFrameProps["tags"] = [],
) {
  const noop = () => {};
  const props: NodeFrameProps = {
    node,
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
    tags,
  };
  const html = renderToStaticMarkup(createElement(NodeFrame, props));
  const at = html.indexOf("data-zoomed-out-label");
  return at < 0 ? "" : html.slice(at);
}

test("축소하면 태그 색은 나눠 칠한 막대로만 보이고 점은 그리지 않는다", () => {
  const overlay = overlayOf(text("회의 메모"), 0.4, tagDefs);
  assert.equal(overlay.match(/data-zoomed-stripe-part/g)?.length, 2);
  assert.doesNotMatch(overlay, /data-zoomed-tag-dot/);
  assert.match(overlay, /회의 메모/);
});

test("그림 아래 띠에도 태그 색 막대가 짧게 붙는다", () => {
  const image: WorkspaceNode = {
    ...base,
    type: "image_node",
    title: "사진",
    image: { id: "i", width: 10, height: 10, byteLength: 1 },
  };
  const overlay = overlayOf(image, 0.4, tagDefs);
  assert.equal(overlay.match(/data-zoomed-stripe-part/g)?.length, 2);
  assert.doesNotMatch(overlay, /data-zoomed-tag-dot/);
});

test("축소 화면에도 할 일 동그라미와 노드 종류 아이콘이 남는다", () => {
  assert.match(
    overlayOf({ ...text("발표"), role: { kind: "todo", done: true } }),
    /data-zoomed-todo="done"/,
  );
  assert.match(
    overlayOf(link("문서", "https://a.com")),
    /data-zoomed-type="link_node"/,
  );
  assert.doesNotMatch(overlayOf(text("메모")), /data-zoomed-type/);
  // 보일 것이 없는 노드(제목·태그·할 일 없음)는 덮지 않는다.
  assert.equal(overlayOf(text("")), "");
  // 너무 작아 글자를 숨겨도 태그 색은 남긴다.
  const far = overlayOf(text("회의 메모"), 0.1, tagDefs);
  assert.doesNotMatch(far, /회의 메모/);
  assert.match(far, /data-zoomed-stripe-part/);
});

test("한 줄만 들어갈 때 9px 이상으로 두 줄이 되면 글자를 줄여 두 줄을 쓴다", () => {
  const label = zoomedOutLabel(
    { ...text("졸업 프로젝트 주제"), height: 120 },
    0.3,
  )!;
  assert.equal(label.lines, 2);
  assert.ok(label.fontSize * 0.3 >= 9);
  assert.ok(label.fontSize * 0.3 < 14);
  assert.equal(label.showText, true);
  // 이미 두 줄 이상 들어가면 화면 14px 그대로다.
  const near = zoomedOutLabel(text("제목"), 0.4)!;
  assert.ok(near.lines >= 2);
  assert.ok(Math.abs(near.fontSize * 0.4 - 14) < 1e-9);
});

test("축소 제목은 카드 가로·세로 가운데에 놓인다(색 막대가 있어도 좌우 여백이 같다)", () => {
  const overlay = overlayOf(text("회의 메모"), 0.4, tagDefs);
  const box = overlay.slice(0, overlay.indexOf(">"));
  assert.match(box, /items-center/);
  assert.match(box, /justify-center/);
  const left = /padding-left:([\d.]+)px/.exec(box)?.[1];
  const right = /padding-right:([\d.]+)px/.exec(box)?.[1];
  assert.ok(left && left === right);
  assert.match(overlay, /text-center/);
});

const thisYear = new Date().getFullYear();

test("제목 없는 할 일 노드도 축소하면 할 일 동그라미가 보인다", () => {
  const overlay = overlayOf({
    ...text(""),
    role: { kind: "todo", done: false },
  });
  assert.match(overlay, /data-zoomed-todo="open"/);
});

test("축소 화면에 날짜가 제목 아래 따로 보인다", () => {
  const overlay = overlayOf({
    ...text("출발"),
    date: { start: `${thisYear}-03-02`, end: `${thisYear}-03-04` },
  });
  assert.match(overlay, /출발/);
  assert.match(overlay, /data-zoomed-date[^>]*>3\/2~3\/4</);
  assert.doesNotMatch(overlayOf(text("출발")), /data-zoomed-date/);
});

test("제목이 없어도 날짜만 있으면 축소 화면에 날짜가 보이고, 너무 작으면 숨긴다", () => {
  const dated = { ...text(""), date: { start: `${thisYear}-03-02` } };
  assert.match(overlayOf(dated), /data-zoomed-date[^>]*>3\/2</);
  assert.doesNotMatch(overlayOf(dated, 0.1), /data-zoomed-date/);
});

test("그림 아래 띠에도 날짜가 붙는다", () => {
  const image: WorkspaceNode = {
    ...base,
    type: "image_node",
    title: "사진",
    image: { id: "i", width: 10, height: 10, byteLength: 1 },
    date: { start: `${thisYear}-03-02` },
  };
  assert.match(overlayOf(image), /data-zoomed-date[^>]*>3\/2</);
});
