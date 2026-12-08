import type { ComponentType, CSSProperties } from "react";
import { connectionColor } from "./connection-colors";
import { CanvasIcon, ChecklistIcon, LinkIcon } from "./icons";
import { formatNodeDate } from "./node-date";
import type { TagDefinition, WorkspaceNode } from "./types";
import { LABEL_LINE_HEIGHT, type ZoomedOutLabel } from "./zoomed-out-label";

/** 색 막대를 나눠 칠할 태그 수. 더 많으면 앞의 것만 칠한다(확대하면 노드 머리에 모두 보인다). */
const MAX_STRIPE_PARTS = 4;

const TYPE_ICONS: Partial<
  Record<
    WorkspaceNode["type"],
    ComponentType<{ size?: number; className?: string }>
  >
> = {
  canvas_node: CanvasIcon,
  link_node: LinkIcon,
  checklist_node: ChecklistIcon,
};

type Props = {
  node: WorkspaceNode;
  label: ZoomedOutLabel;
  tags: TagDefinition[];
};

/**
 * 축소한 화면에서 노드 본문 대신 보이는 요약: 제목, 할 일 동그라미·종류 아이콘, 날짜, 태그 색.
 * 태그 색은 왼쪽 안쪽의 막대(태그마다 나눠 칠함)로 보여 멀리서도 묶음이 보인다.
 * 화면용 그림이라 읽기 도구에는 숨기고(노드 aria-label이 같은 내용을 읽는다), 입력도 받지 않는다.
 */
export default function ZoomedOutOverlay({ node, label, tags }: Props) {
  const todo = node.role?.kind === "todo" ? node.role : null;
  const TypeIcon =
    node.type === "link_node" && label.caption
      ? undefined
      : TYPE_ICONS[node.type];
  const { padding, stripe, fontSize } = label;
  const glyph = fontSize * 0.82;
  const dateText =
    node.date && label.readable ? formatNodeDate(node.date) : null;
  // 카드에서는 날짜가 제목 아래 한 줄을 쓰므로 제목 줄 수를 하나 줄인다.
  const titleLines =
    dateText && !label.caption && label.text
      ? Math.max(1, label.lines - 1)
      : label.lines;
  const date = dateText && (
    <span
      data-zoomed-date=""
      className="shrink-0 text-lichen tabular-nums"
      style={{ fontSize: fontSize * 0.8, lineHeight: LABEL_LINE_HEIGHT }}
    >
      {dateText}
    </span>
  );

  const stripeParts = tags.slice(0, MAX_STRIPE_PARTS);
  /** 태그마다 나눠 칠한 세로 막대. 카드에서는 왼쪽 안쪽 전체 높이, 띠에서는 글자 높이만큼. */
  const stripeBar = (style: CSSProperties) =>
    stripeParts.length > 0 && (
      <span
        className="flex shrink-0 flex-col"
        style={{ width: stripe, gap: stripe * 0.5, ...style }}
      >
        {stripeParts.map((tag) => (
          <span
            key={tag.id}
            data-zoomed-stripe-part=""
            className="min-h-0 flex-1 rounded-full"
            style={{ backgroundColor: connectionColor(tag.color).value }}
          />
        ))}
      </span>
    );

  // 제목이 비어도 할 일 동그라미는 보인다(빈 상자로 남지 않게).
  const title = label.readable && (label.text || todo) && (
    <span
      className={`line-clamp-1 min-w-0 text-center font-normal tracking-tight text-balance wrap-anywhere break-keep ${todo?.done ? "text-lichen line-through decoration-lichen" : "text-bark"}`}
      style={{
        fontSize,
        lineHeight: LABEL_LINE_HEIGHT,
        WebkitLineClamp: titleLines,
      }}
    >
      {todo && (
        <span
          data-zoomed-todo={todo.done ? "done" : "open"}
          className={`mr-[0.3em] inline-grid -translate-y-[0.08em] place-items-center rounded-full align-middle ${todo.done ? "bg-moss-deep text-white" : "border-sage-hover"}`}
          style={{
            width: glyph,
            height: glyph,
            borderWidth: todo.done ? 0 : glyph * 0.11,
          }}
        >
          {todo.done && (
            <svg
              viewBox="0 0 16 16"
              width={glyph * 0.62}
              height={glyph * 0.62}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m3.5 8.5 3 3 6-7" />
            </svg>
          )}
        </span>
      )}
      {TypeIcon && !todo && (
        <span
          data-zoomed-type={node.type}
          className="mr-[0.3em] inline-block -translate-y-[0.08em] align-middle text-lichen"
        >
          <TypeIcon size={glyph} className="block" />
        </span>
      )}
      {label.text}
    </span>
  );

  if (label.caption)
    return (
      <div
        aria-hidden="true"
        data-zoomed-out-label=""
        className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center rounded-b-[inherit] bg-white/95 group-has-[input:focus,textarea:focus]/node:hidden"
        style={{
          gap: padding * 0.7,
          padding: `${padding * 0.7}px ${padding}px`,
        }}
      >
        {stripeBar({ alignSelf: "stretch" })}
        {title}
        {date}
      </div>
    );

  const side = stripeParts.length
    ? padding * 0.55 + stripe + padding * 0.75
    : padding;
  return (
    <div
      aria-hidden="true"
      data-zoomed-out-label=""
      className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-[inherit] bg-white group-has-[input:focus,textarea:focus]/node:hidden"
      style={{
        // 막대가 있으면 양쪽 여백을 같게 넓혀 제목이 카드 한가운데에 오게 한다.
        padding,
        paddingLeft: side,
        paddingRight: side,
        gap: padding * 0.6,
      }}
    >
      {stripeBar({
        position: "absolute",
        left: padding * 0.55,
        top: padding,
        bottom: padding,
      })}
      {title}
      {date}
    </div>
  );
}
