import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { createWorkspace } from "../src/features/workspace/create-workspace";
import {
  fitTextSize,
  lineHeightFor,
  mergeTextStyle,
  parseTextSize,
  resolveTextStyle,
  TEXT_SIZE_PRESETS,
} from "../src/features/workspace/text-style";
import type { TextNode } from "../src/features/workspace/types";
import { workspaceDocumentSchema } from "../src/features/workspace/workspace-schema";

function textNode(extra: Partial<TextNode> = {}): TextNode {
  return {
    id: randomUUID(),
    type: "text_node",
    position: { x: 10, y: 10 },
    width: 320,
    height: 220,
    title: "",
    text: "메모",
    ...extra,
  };
}

test("텍스트 스타일은 저장·조회로 왕복하고, 스타일 없는 이전 노드도 열린다", () => {
  const document = createWorkspace();
  document.nodes = [
    textNode(),
    textNode({
      textStyle: {
        font: "serif",
        size: "xl",
        bold: true,
        align: "center",
        color: "rose",
      },
    }),
  ];
  assert.deepEqual(workspaceDocumentSchema.parse(document), document);
});

test("모르는 글꼴·색·추가 항목은 거절한다", () => {
  for (const textStyle of [
    { font: "comic" },
    { color: "#ff0000" },
    { size: "huge" },
    { italic: true },
  ]) {
    const document = createWorkspace();
    document.nodes = [textNode({ textStyle: textStyle as never })];
    assert.equal(
      workspaceDocumentSchema.safeParse(document).success,
      false,
      JSON.stringify(textStyle),
    );
  }
});

test("기본값은 저장하지 않고, 모두 기본이면 스타일 자체를 지운다", () => {
  assert.deepEqual(mergeTextStyle(undefined, { font: "hand" }), {
    font: "hand",
  });
  assert.deepEqual(
    mergeTextStyle({ font: "hand", bold: true }, { bold: false }),
    { font: "hand" },
  );
  assert.equal(mergeTextStyle({ font: "hand" }, { font: "sans" }), undefined);
});

test("저장된 값이 없거나 일부만 있으면 나머지는 기본 모양으로 그린다", () => {
  const plain = resolveTextStyle(undefined);
  assert.equal(plain.font.key, "sans");
  assert.deepEqual(plain.size, { auto: false, px: 14 });
  assert.equal(plain.color.value, "#252c26");
  assert.equal(plain.bold, false);
  const partial = resolveTextStyle({ size: "lg" });
  assert.equal(partial.size.px, 18);
  assert.equal(partial.align.key, "left");
});

test("이전 문서의 이름 크기는 같은 px로 읽고 줄 간격도 그대로다", () => {
  const px = (size: "sm" | "md" | "lg" | "xl") =>
    resolveTextStyle({ size }).size.px;
  assert.deepEqual([px("sm"), px("md"), px("lg"), px("xl")], [13, 14, 18, 24]);
  assert.deepEqual([13, 14, 18, 24].map(lineHeightFor), [20, 24, 28, 32]);
  // 큰 글자는 줄 간격 비율이 작아진다.
  assert.ok(lineHeightFor(96) <= 96 * 1.3);
  assert.ok(lineHeightFor(10) >= 10 * 1.5);
});

test("숫자 크기와 자동은 저장·조회로 왕복하고 범위 밖·소수·모르는 값은 거절한다", () => {
  for (const size of [8, 30, 200, "auto", "lg"]) {
    const document = createWorkspace();
    document.nodes = [textNode({ textStyle: { size: size as never } })];
    assert.equal(
      workspaceDocumentSchema.safeParse(document).success,
      true,
      String(size),
    );
  }
  for (const size of [7, 201, 15.5, "huge", "16"]) {
    const document = createWorkspace();
    document.nodes = [textNode({ textStyle: { size: size as never } })];
    assert.equal(
      workspaceDocumentSchema.safeParse(document).success,
      false,
      String(size),
    );
  }
  assert.deepEqual(resolveTextStyle({ size: 30 }).size, {
    auto: false,
    px: 30,
  });
  assert.equal(resolveTextStyle({ size: "auto" }).size.auto, true);
});

test("기본 크기(14·보통)는 저장하지 않는다", () => {
  assert.equal(mergeTextStyle({ size: 20 }, { size: 14 }), undefined);
  assert.equal(mergeTextStyle({ size: 20 }, { size: "md" }), undefined);
  assert.deepEqual(mergeTextStyle(undefined, { size: 16 }), { size: 16 });
  assert.deepEqual(mergeTextStyle(undefined, { size: "auto" }), {
    size: "auto",
  });
});

test("직접 입력한 크기를 읽는다: 숫자·px·자동, 범위 밖은 끝값, 읽을 수 없으면 null", () => {
  assert.equal(parseTextSize("16"), 16);
  assert.equal(parseTextSize(" 20px "), 20);
  assert.equal(parseTextSize("16.6"), 17);
  assert.equal(parseTextSize("3"), 8);
  assert.equal(parseTextSize("500"), 200);
  assert.equal(parseTextSize("자동"), "auto");
  assert.equal(parseTextSize("auto"), "auto");
  assert.equal(parseTextSize(""), null);
  assert.equal(parseTextSize("abc"), null);
  assert.equal(parseTextSize("-5"), null);
});

test("목록 크기는 커지는 순서이고 범위 안이다", () => {
  assert.ok(TEXT_SIZE_PRESETS.includes(14));
  for (let i = 1; i < TEXT_SIZE_PRESETS.length; i++)
    assert.ok(TEXT_SIZE_PRESETS[i] > TEXT_SIZE_PRESETS[i - 1]);
  assert.ok(TEXT_SIZE_PRESETS[0] >= 8 && TEXT_SIZE_PRESETS.at(-1)! <= 200);
});

test("자동 크기는 칸에 들어가는 가장 큰 정수 크기를 찾는다", () => {
  assert.equal(
    fitTextSize((px) => px <= 37),
    37,
  );
  assert.equal(
    fitTextSize(() => false),
    8,
  );
  assert.equal(
    fitTextSize(() => true),
    200,
  );
  let calls = 0;
  fitTextSize((px) => {
    calls++;
    return px <= 100;
  });
  assert.ok(calls <= 9);
});
