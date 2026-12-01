import assert from "node:assert/strict";
import test from "node:test";
import { strFromU8, unzipSync } from "fflate";
import {
  buildOutline,
  readingOrder,
} from "../src/features/workspace/export-outline";
import { buildMarkdownZip } from "../src/features/workspace/export-markdown";
import { buildDocx } from "../src/features/workspace/export-docx";
import {
  contentBounds,
  exportScale,
  textFitsBox,
  wrapText,
} from "../src/features/workspace/export-png-layout";
import type {
  WorkspaceDocument,
  WorkspaceNode,
} from "../src/features/workspace/types";

let seq = 0;
const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
const at = (x: number, y: number, extra: object = {}) => ({
  id: id(),
  position: { x, y },
  width: 300,
  height: 200,
  title: "",
  ...extra,
});
const text = (x: number, y: number, title: string, body = "") =>
  ({ ...at(x, y), type: "text_node", title, text: body }) as WorkspaceNode;
const doc = (nodes: WorkspaceNode[], extra: Partial<WorkspaceDocument> = {}) =>
  ({
    canvas: { width: 1600, height: 900, infinite: true },
    nodes,
    connections: [],
    ...extra,
  }) as WorkspaceDocument;
const png = new Uint8Array([137, 80, 78, 71]);

// ---- 읽는 순서 ----

test("위→아래, 같은 줄은 왼쪽→오른쪽으로 읽는다(조금 어긋나도 같은 줄)", () => {
  const a = text(400, 10, "오른쪽 위");
  const b = text(0, 40, "왼쪽 위");
  const c = text(0, 400, "아래");
  assert.deepEqual(
    readingOrder([c, a, b]).map((node) => node.title),
    ["왼쪽 위", "오른쪽 위", "아래"],
  );
});

// ---- 정리(outline) ----

test("하위 캔버스는 섹션이 되고, 할 일·태그·그룹·연결이 함께 정리된다", () => {
  const inner = text(0, 0, "안쪽 노드");
  const done = {
    ...text(0, 0, "할 일"),
    role: { kind: "todo", done: true },
    tags: ["t1"],
    groupId: "g1",
  } as WorkspaceNode;
  const other = text(500, 0, "옆 노드");
  const canvas = {
    ...at(0, 400),
    type: "canvas_node",
    title: "",
    document: doc([inner]),
  } as WorkspaceNode;
  const root = doc([done, other, canvas], {
    tags: [{ id: "t1", name: "중요", color: "moss" }],
    groups: [{ id: "g1", title: "준비" }],
    connections: [
      {
        id: id(),
        source: { nodeId: done.id, side: "right" },
        target: { nodeId: other.id, side: "left" },
      },
    ],
  });
  const outline = buildOutline(root, "프로젝트");
  assert.equal(outline.title, "프로젝트");
  const [first, second, third] = outline.items;
  assert.deepEqual(first.todo, { done: true, inChecklist: false });
  assert.deepEqual(first.tags, ["중요"]);
  assert.equal(first.group, "준비");
  assert.deepEqual(first.connected, ["옆 노드"]);
  assert.deepEqual(second.connected, ["할 일"]);
  assert.equal(third.section?.title, "하위 작업 공간");
  assert.equal(third.section?.items[0].title, "안쪽 노드");
});

test("체크리스트는 이어진 할 일과 직접 쓴 항목을 순서대로 담는다", () => {
  const todo = {
    ...text(0, 0, "자료 조사"),
    role: { kind: "todo", done: false },
  } as WorkspaceNode;
  const list = {
    ...at(400, 0),
    type: "checklist_node",
    title: "체크리스트",
    items: [{ id: id(), text: "발표 연습", done: true }],
  } as WorkspaceNode;
  const outline = buildOutline(
    doc([todo, list], {
      connections: [
        {
          id: id(),
          source: { nodeId: list.id, side: "left" },
          target: { nodeId: todo.id, side: "right" },
        },
      ],
    }),
    "p",
  );
  assert.deepEqual(outline.items[1].checklist, [
    { text: "자료 조사", done: false },
    { text: "발표 연습", done: true },
  ]);
});

// ---- Markdown zip (노션) ----

function unzipText(bytes: Uint8Array) {
  const files = unzipSync(bytes);
  return Object.fromEntries(
    Object.entries(files).map(([name, data]) => [
      name,
      name.endsWith(".md") ? strFromU8(data) : data,
    ]),
  ) as Record<string, string | Uint8Array>;
}

test("캔버스마다 페이지, 하위 캔버스는 하위 폴더의 페이지와 링크, 이미지는 페이지 폴더에", () => {
  const image = {
    ...at(0, 0),
    type: "image_node",
    title: "사진",
    image: { id: "img-1", width: 10, height: 10, byteLength: 1 },
  } as WorkspaceNode;
  const sub = {
    ...at(0, 400),
    type: "canvas_node",
    title: "조사 / 자료",
    document: doc([{ ...image, id: id() }]),
  } as WorkspaceNode;
  const outline = buildOutline(
    doc([text(0, -300, "메모", "첫 줄\n둘째 줄\n\n새 문단"), image, sub]),
    "내 프로젝트",
  );
  const files = unzipText(buildMarkdownZip(outline, new Map([["img-1", png]])));
  const names = Object.keys(files).sort();
  assert.deepEqual(names, [
    "내 프로젝트.md",
    "내 프로젝트/image-1.png",
    "내 프로젝트/조사 _ 자료.md",
    "내 프로젝트/조사 _ 자료/image-1.png",
  ]);
  const root = files["내 프로젝트.md"] as string;
  assert.match(root, /^# 내 프로젝트\n/);
  assert.match(root, /## 메모\n\n첫 줄 {2}\n둘째 줄\n\n새 문단/);
  assert.match(root, /!\[사진\]\(%EB%82%B4%20.*\/image-1\.png\)/);
  assert.match(
    root,
    /\[조사 \/ 자료\]\(%EB%82%B4%20%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8\/%EC%A1%B0%EC%82%AC%20_%20%EC%9E%90%EB%A3%8C\.md\)/,
  );
  assert.match(
    files["내 프로젝트/조사 _ 자료.md"] as string,
    /^# 조사 \/ 자료\n/,
  );
});

test("할 일·체크리스트·링크·메타 정보는 마크다운 문법으로", () => {
  const todo = {
    ...text(0, 0, "할 일"),
    role: { kind: "todo", done: false },
    tags: ["t1"],
  } as WorkspaceNode;
  const list = {
    ...at(0, 300),
    type: "checklist_node",
    title: "준비물",
    items: [{ id: id(), text: "노트북", done: true }],
  } as WorkspaceNode;
  const link = {
    ...at(0, 600),
    type: "link_node",
    url: "https://example.com/a b",
  } as WorkspaceNode;
  const md = unzipText(
    buildMarkdownZip(
      buildOutline(
        doc([todo, list, link], {
          tags: [{ id: "t1", name: "중요", color: "moss" }],
        }),
        "p",
      ),
      new Map(),
    ),
  )["p.md"] as string;
  assert.match(md, /- \[ \] 할 일\n\n태그: #중요/);
  assert.match(md, /## 준비물\n\n- \[x\] 노트북/);
  assert.match(
    md,
    /## example\.com\n\n\[https:\/\/example\.com\/a b\]\(https:\/\/example\.com\/a%20b\)/,
  );
});

test("체크리스트에 연결되지 않은 할 일은 소제목 대신 한 줄 체크 항목으로", () => {
  const loose = {
    ...text(0, 0, "임대 계약", "보증금 확인"),
    role: { kind: "todo", done: true },
  } as WorkspaceNode;
  const linked = {
    ...text(0, 300, "메뉴 정하기"),
    role: { kind: "todo", done: false },
  } as WorkspaceNode;
  const list = {
    ...at(400, 300),
    type: "checklist_node",
    title: "준비",
    items: [],
  } as WorkspaceNode;
  const outline = buildOutline(
    doc([loose, linked, list], {
      connections: [
        {
          id: id(),
          source: { nodeId: list.id, side: "left" },
          target: { nodeId: linked.id, side: "right" },
        },
      ],
    }),
    "p",
  );
  const md = unzipText(buildMarkdownZip(outline, new Map()))["p.md"] as string;
  assert.match(md, /\n- \[x\] 임대 계약\n\n보증금 확인\n/);
  assert.doesNotMatch(md, /## ☑ 임대 계약/);
  assert.match(md, /## ☐ 메뉴 정하기/);
  const body = strFromU8(
    unzipSync(buildDocx(outline, new Map()))["word/document.xml"],
  );
  assert.match(body, /<w:p><w:r><w:t xml:space="preserve">☑ 임대 계약</);
  assert.match(
    body,
    /Heading1"\/><\/w:pPr><w:r><w:t xml:space="preserve">☐ 메뉴 정하기</,
  );
});

test("제목 없는 링크는 링크 이름을 소제목으로 써서 앞 노드와 섞이지 않는다", () => {
  const link = {
    ...at(0, 0),
    type: "link_node",
    url: "https://example.com/x",
    preview: { embeddable: false, title: "보고서" },
  } as WorkspaceNode;
  const outline = buildOutline(doc([link]), "p");
  const md = unzipText(buildMarkdownZip(outline, new Map()))["p.md"] as string;
  assert.match(
    md,
    /## 보고서\n\n\[https:\/\/example\.com\/x\]\(https:\/\/example\.com\/x\)/,
  );
  const body = strFromU8(
    unzipSync(buildDocx(outline, new Map()))["word/document.xml"],
  );
  assert.match(
    body,
    /Heading1"\/><\/w:pPr><w:r><w:t xml:space="preserve">보고서</,
  );
});

test("같은 폴더의 같은 이름 페이지는 번호를 붙여 겹치지 않는다", () => {
  const sub = () =>
    ({
      ...at(0, 0),
      type: "canvas_node",
      title: "자료",
      document: doc([]),
    }) as WorkspaceNode;
  const files = unzipText(
    buildMarkdownZip(buildOutline(doc([sub(), sub()]), "p"), new Map()),
  );
  assert.ok(files["p/자료.md"]);
  assert.ok(files["p/자료 (2).md"]);
});

// ---- docx (제출용) ----

test("docx는 워드가 여는 기본 파트를 갖고, 제목·장절·본문·체크·이미지를 담는다", () => {
  const image = {
    ...at(0, 0),
    type: "image_node",
    title: "",
    image: { id: "img-1", width: 1600, height: 800, byteLength: 1 },
  } as WorkspaceNode;
  const sub = {
    ...at(0, 900),
    type: "canvas_node",
    title: "2장 <조사>",
    document: doc([text(0, 0, "세부 & 내용", "본문")]),
  } as WorkspaceNode;
  const todo = {
    ...text(0, 300, "할 일"),
    role: { kind: "todo", done: true },
  } as WorkspaceNode;
  const bytes = buildDocx(
    buildOutline(doc([image, todo, sub]), "보고서"),
    new Map([["img-1", { bytes: png, width: 1600, height: 800 }]]),
  );
  const files = unzipSync(bytes);
  for (const part of [
    "[Content_Types].xml",
    "_rels/.rels",
    "word/document.xml",
    "word/styles.xml",
    "word/_rels/document.xml.rels",
    "word/media/image-1.png",
  ])
    assert.ok(files[part], part);
  const body = strFromU8(files["word/document.xml"]);
  assert.match(
    body,
    /<w:pStyle w:val="Title"\/><\/w:pPr><w:r><w:t xml:space="preserve">보고서</,
  );
  assert.match(body, /<w:p><w:r><w:t xml:space="preserve">☑ 할 일</);
  assert.match(body, /Heading1"\/>[\s\S]*2장 &lt;조사&gt;/);
  assert.match(body, /Heading2"\/>[\s\S]*세부 &amp; 내용/);
  // 본문 폭(A4, 여백 2.54cm)에 맞춰 줄인다.
  const cx = Number(/<wp:extent cx="(\d+)"/.exec(body)?.[1]);
  assert.ok(cx > 0 && cx <= 5731510);
  assert.match(
    strFromU8(files["word/_rels/document.xml.rels"]),
    /Target="media\/image-1\.png"/,
  );
});

test("링크는 외부 하이퍼링크 관계로, 제어 문자는 빼고 쓴다", () => {
  const link = {
    ...at(0, 0),
    type: "link_node",
    title: "참고\u0007",
    url: "https://example.com/?a=1&b=2",
  } as WorkspaceNode;
  const files = unzipSync(buildDocx(buildOutline(doc([link]), "p"), new Map()));
  const body = strFromU8(files["word/document.xml"]);
  assert.doesNotMatch(body, /\u0007/);
  assert.match(body, /<w:hyperlink r:id="rIdLink1"/);
  assert.match(
    strFromU8(files["word/_rels/document.xml.rels"]),
    /Target="https:\/\/example\.com\/\?a=1&amp;b=2" TargetMode="External"/,
  );
});

// ---- PNG 배치 ----

test("PNG 범위는 노드·펜 그림·그룹을 모두 감싸고 여백을 둔다", () => {
  const node = text(100, 100, "a");
  const bounds = contentBounds(
    doc([node], {
      groups: [],
      drawing: {
        strokes: [
          { id: id(), color: "moss", width: 4, points: [-50, 0, 0, 900] },
        ],
      },
    }),
  )!;
  // 펜 굵기(4)의 절반만큼 바깥도 담는다.
  assert.deepEqual(bounds, {
    x: -52 - 48,
    y: -2 - 48,
    width: 452 + 96,
    height: 904 + 96,
  });
  assert.equal(contentBounds(doc([])), null);
});

test("유한 캔버스는 캔버스 전체를 담는다", () => {
  const bounds = contentBounds({
    ...doc([text(10, 10, "a")]),
    canvas: { width: 800, height: 600, infinite: false },
  })!;
  assert.deepEqual(bounds, { x: -48, y: -48, width: 896, height: 696 });
});

test("배율은 기본 2배, 아주 큰 캔버스는 한도에 맞게 줄인다", () => {
  assert.equal(exportScale({ x: 0, y: 0, width: 1000, height: 800 }), 2);
  const big = exportScale({ x: 0, y: 0, width: 20000, height: 1000 });
  assert.ok(big * 20000 <= 8192);
  const area = exportScale({ x: 0, y: 0, width: 8000, height: 8000 });
  assert.ok(area * 8000 * area * 8000 <= 40_000_000);
});

test("글은 폭에 맞게 낱말 단위로 줄바꿈하고, 긴 낱말은 글자 단위로 자른다", () => {
  const measure = (value: string) => value.length * 10;
  assert.deepEqual(wrapText("가나 다라 마바", 50, measure), [
    "가나 다라",
    "마바",
  ]);
  assert.deepEqual(wrapText("가나다라마바사", 30, measure), [
    "가나다",
    "라마바",
    "사",
  ]);
  assert.deepEqual(wrapText("한 줄\n\n둘", 100, measure), ["한 줄", "", "둘"]);
});

test("자동 크기 판정: 낱말이 폭을 넘으면(글자 단위로 잘려야 하면) 들어가지 않은 것이다", () => {
  // 글자 하나가 크기(px)만큼 넓다고 본다.
  const fits = (text: string, px: number, width: number, height: number) =>
    textFitsBox(
      text,
      { width, height },
      px * 1.5,
      (value) => value.length * px,
    );
  // "안녕하세요" 다섯 글자: 20px이면 100px 폭에 딱 맞고 21px이면 넘친다.
  assert.equal(fits("안녕하세요", 20, 100, 500), true);
  assert.equal(fits("안녕하세요", 21, 100, 500), false);
  // 낱말 사이에서는 줄을 바꿔도 되고, 줄 수 × 줄 높이가 높이를 넘으면 안 된다.
  assert.equal(fits("가나 다라 마바", 20, 100, 90), true);
  assert.equal(fits("가나 다라 마바", 20, 100, 50), false);
});
