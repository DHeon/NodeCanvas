import { useLayoutEffect, useRef, useState } from "react";
import NodeFrame, { type NodeFrameProps } from "./node-frame";
import type { TextNode } from "./types";
import { fitTextSize, lineHeightFor, resolveTextStyle } from "./text-style";

type TextNodeViewProps = Omit<NodeFrameProps, "node" | "children"> & {
  node: TextNode;
};

/**
 * 본문 칸(textarea)에 글이 넘치지 않는 가장 큰 크기. 글자 크기를 바꿔 가며 실제로 재 본다.
 * 자동 크기에서는 낱말을 자르지 않으므로(overflow-wrap: normal) 칸보다 긴 낱말은 가로로 넘쳐
 * "안 들어감"이 되고, 줄은 띄어쓰기에서만 바뀐다.
 */
function measureAutoSize(area: HTMLTextAreaElement): number {
  const { fontSize, lineHeight } = area.style;
  const fits = (px: number) => {
    area.style.fontSize = `${px}px`;
    area.style.lineHeight = `${lineHeightFor(px)}px`;
    return (
      area.scrollHeight <= area.clientHeight + 0.5 &&
      area.scrollWidth <= area.clientWidth + 0.5
    );
  };
  const px = fitTextSize(fits);
  area.style.fontSize = fontSize;
  area.style.lineHeight = lineHeight;
  return px;
}

export default function TextNodeView({ node, ...frame }: TextNodeViewProps) {
  const style = resolveTextStyle(node.textStyle);
  const area = useRef<HTMLTextAreaElement>(null);
  const [autoPx, setAutoPx] = useState<number | null>(null);
  const auto = style.size.auto && node.text.trim() !== "";

  // 자동 크기: 글·노드 크기·글꼴·굵기가 바뀌면 다시 맞춘다. 웹 글꼴이 늦게 오면 그때 한 번 더.
  useLayoutEffect(() => {
    const element = area.current;
    if (!auto || !element) return;
    const measure = () => setAutoPx(measureAutoSize(element));
    measure();
    let alive = true;
    document.fonts?.ready.then(() => {
      if (alive) measure();
    });
    return () => {
      alive = false;
    };
  }, [auto, node.text, node.width, node.height, style.font.key, style.bold]);

  const px = auto ? (autoPx ?? style.size.px) : style.size.px;
  return (
    <NodeFrame {...frame} node={node}>
      <textarea
        ref={area}
        aria-label="텍스트 노드 내용"
        spellCheck={false}
        placeholder="내용을 입력하세요"
        maxLength={50000}
        value={node.text}
        data-auto-size={auto ? "" : undefined}
        onFocus={() => {
          frame.onSelect(node.id);
          frame.onEditStart();
        }}
        onBlur={frame.onEditEnd}
        onChange={(event) =>
          frame.onChange(node.id, { text: event.target.value })
        }
        style={{
          color: style.color.value,
          ...(auto ? { overflowWrap: "normal" as const } : {}),
          fontSize: px,
          lineHeight: `${lineHeightFor(px)}px`,
        }}
        className={`min-h-0 w-full flex-1 resize-none overflow-y-auto overscroll-contain p-4 break-keep outline-none placeholder:text-lichen focus-visible:ring-2 focus-visible:ring-moss focus-visible:ring-inset ${style.font.className} ${style.align.className} ${style.bold ? "font-semibold" : ""} ${auto ? "overflow-hidden" : ""}`}
      />
    </NodeFrame>
  );
}
