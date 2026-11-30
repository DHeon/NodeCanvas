import type { ComponentType } from "react";
import { connectionColor } from "./connection-colors";
import { CanvasIcon, ChecklistIcon, LinkIcon } from "./icons";
import { MAX_TAG_DOTS } from "./tag-peek";
import type { TagDefinition, WorkspaceNode } from "./types";
import { LABEL_LINE_HEIGHT, type ZoomedOutLabel } from "./zoomed-out-label";

/** 색 막대를 나눠 칠할 태그 수. 더 많으면 앞의 것만 칠한다(점 줄에 +N으로 남는다). */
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
 * 축소한 화면에서 노드 본문 대신 보이는 요약: 제목, 할 일 동그라미·종류 아이콘, 태그 색.
 * 태그 색은 왼쪽 안쪽의 막대(태그마다 나눠 칠함)와 제목 아래 점으로 보여 멀리서도 묶음이 보인다.
 * 화면용 그림이라 읽기 도구에는 숨기고(노드 aria-label이 같은 내용을 읽는다), 입력도 받지 않는다.
 */
export default function ZoomedOutOverlay({ node, label, tags }: Props) {
  const todo = node.role?.kind === "todo" ? node.role : null;
  const TypeIcon =
    node.type === "link_node" && label.caption
      ? undefined
      : TYPE_ICONS[node.type];
  const { padding, stripe, dot, fontSize } = label;
  const glyph = fontSize * 0.82;

  const dots = tags.length > 0 && (
    <span
      className="flex shrink-0 items-center"
      style={{ gap: dot * 0.5, height: dot }}
    >
      {tags.slice(0, MAX_TAG_DOTS).map((tag) => (
        <span
          key={tag.id}
          data-zoomed-tag-dot=""
          className="shrink-0 rounded-full"
          style={{
            width: dot,
            height: dot,
            backgroundColor: connectionColor(tag.color).value,
          }}
        />
      ))}
      {tags.length > MAX_TAG_DOTS && (
        <span
          className="text-lichen tabular-nums"
          style={{ fontSize: dot * 1.4, lineHeight: 1 }}
        >
          +{tags.length - MAX_TAG_DOTS}
        </span>
      )}
    </span>
  );

  const title = label.showText && (
    <span
      className={`line-clamp-1 min-w-0 text-left font-normal tracking-tight text-pretty wrap-anywhere break-keep ${todo?.done ? "text-lichen line-through decoration-lichen" : "text-bark"}`}
      style={{
        fontSize,
        lineHeight: LABEL_LINE_HEIGHT,
        WebkitLineClamp: label.lines,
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
        className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center rounded-b-[inherit] bg-white/95 group-has-[input:focus,textarea:focus]/node:hidden"
        style={{
          gap: padding * 0.7,
          padding: `${padding * 0.7}px ${padding}px`,
        }}
      >
        {dots}
        {title}
      </div>
    );

  const stripeParts = tags.slice(0, MAX_STRIPE_PARTS);
  return (
    <div
      aria-hidden="true"
      data-zoomed-out-label=""
      className="pointer-events-none absolute inset-0 flex flex-col justify-between rounded-[inherit] bg-white group-has-[input:focus,textarea:focus]/node:hidden"
      style={{
        padding,
        paddingLeft: stripeParts.length
          ? padding * 0.55 + stripe + padding * 0.75
          : padding,
        gap: padding * 0.6,
      }}
    >
      {stripeParts.length > 0 && (
        <span
          className="absolute flex flex-col"
          style={{
            left: padding * 0.55,
            top: padding,
            bottom: padding,
            width: stripe,
            gap: stripe * 0.5,
          }}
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
      )}
      {title || <span />}
      {dots}
    </div>
  );
}
