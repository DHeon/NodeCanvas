import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { CONNECTION_SIDES } from "./connections";
import TagPeek from "./tag-peek";
import {
  LABEL_LINE_HEIGHT,
  LABEL_PADDING,
  zoomedOutLabel,
} from "./zoomed-out-label";
import { startsTitleEdit } from "./keyboard-targets";
import type {
  TagDefinition,
  ConnectionSide,
  TextNodeContentPatch,
  WorkspaceNode,
} from "./types";

const positions = {
  top: { left: "50%", top: "0%" },
  right: { left: "100%", top: "50%" },
  bottom: { left: "50%", top: "100%" },
  left: { left: "0%", top: "50%" },
};
const labels = { top: "위쪽", right: "오른쪽", bottom: "아래쪽", left: "왼쪽" };

export type NodeFrameProps = {
  node: WorkspaceNode;
  selected: boolean;
  /** 선택 테두리를 보일지. 통째로 고른 그룹의 멤버는 그룹 영역이 대신 표시해 false. 기본은 selected. */
  showSelection?: boolean;
  zoom: number;
  showPorts: boolean;
  activePort: ConnectionSide | null;
  onConnectStart: (
    event: ReactPointerEvent<HTMLButtonElement>,
    node: WorkspaceNode,
    side: ConnectionSide,
  ) => void;
  onSelect: (nodeId: string, additive?: boolean) => void;
  onDragStart: (
    event: ReactPointerEvent<HTMLElement>,
    node: WorkspaceNode,
  ) => void;
  onResizeStart: (
    event: ReactPointerEvent<HTMLButtonElement>,
    node: WorkspaceNode,
  ) => void;
  onChange: (nodeId: string, patch: TextNodeContentPatch) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
  children: ReactNode;
  /** 루트 태그 목록에서 찾아 둔 이 노드의 태그(붙인 순서). */
  tags?: TagDefinition[];
  /** 검색 중 표시 상태. "dimmed"면 흐리게. */
  searchState?: "none" | "match" | "dimmed";
  /** 검색 목록에서 가리키고 있는 노드. */
  highlighted?: boolean;
  /** 태그 미리보기에서 태그를 누르면 그 태그 노드를 모아 본다. */
  onTagLens?: (tag: TagDefinition) => void;
  /** 할 일 노드의 체크 버튼. */
  onToggleTodo?: (nodeId: string, done: boolean) => void;
};

export default function NodeFrame({
  node,
  selected,
  showSelection = selected,
  zoom,
  showPorts,
  activePort,
  onConnectStart,
  onSelect,
  onDragStart,
  onResizeStart,
  onChange,
  onEditStart,
  onEditEnd,
  children,
  tags = [],
  searchState = "none",
  highlighted = false,
  onTagLens,
  onToggleTodo,
}: NodeFrameProps) {
  const tagNames = tags.map((tag) => tag.name).join(", ");
  const bigLabel = zoomedOutLabel(node, zoom);
  const todo = node.role?.kind === "todo" ? node.role : null;
  const label =
    node.type === "canvas_node"
      ? "캔버스"
      : node.type === "image_node"
        ? "이미지"
        : node.type === "link_node"
          ? "링크"
          : node.type === "checklist_node"
            ? "체크리스트"
            : "텍스트";
  const placeholder = node.type === "text_node" ? "제목" : label;
  const [editingTitle, setEditingTitle] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const titleBar = useRef<HTMLElement>(null);
  const titleBeforeEdit = useRef(node.title);
  useEffect(() => {
    if (editingTitle) {
      titleInput.current?.focus({ preventScroll: true });
      titleInput.current?.select();
    }
  }, [editingTitle]);
  function editTitle() {
    titleBeforeEdit.current = node.title;
    onSelect(node.id);
    setEditingTitle(true);
  }
  return (
    <article
      tabIndex={-1}
      aria-label={`${label} 노드: ${node.title.trim() || "제목 없음"}${todo ? (todo.done ? ", 할 일 완료" : ", 할 일") : ""}${tagNames ? `, 태그: ${tagNames}` : ""}${selected ? ", 선택됨" : ""}`}
      data-node-id={node.id}
      data-search-highlight={highlighted ? "" : undefined}
      data-node-type={node.type}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        if (event.shiftKey) event.preventDefault();
        if (
          !(event.target instanceof Element) ||
          !event.target.closest(
            "input, textarea, button, [contenteditable='true']",
          )
        ) {
          event.currentTarget.focus({ preventScroll: true });
        }
        onSelect(node.id, event.shiftKey);
      }}
      className={`group/node absolute flex flex-col rounded-xl border bg-white transition-[box-shadow,border-color,opacity] duration-150 outline-none motion-reduce:transition-none ${showSelection ? "border-moss-deep shadow-card-selected" : "border-rule shadow-card hover:border-sage-hover hover:shadow-card-lift"} ${searchState === "dimmed" ? "opacity-25" : ""} ${highlighted ? "search-glow ring-2 ring-moss-deep ring-offset-2 ring-offset-field" : ""}`}
      style={{
        left: node.position.x,
        top: node.position.y,
        width: node.width,
        height: node.height,
        zIndex: selected ? 1 : 0,
      }}
    >
      <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-[inherit]">
        <header
          ref={titleBar}
          data-node-title-bar=""
          tabIndex={editingTitle ? -1 : 0}
          aria-label={`${label} 노드 제목 바`}
          title="드래그해서 이동 · 더블클릭으로 제목 편집 (Enter / F2)"
          onPointerDown={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest("input")
            )
              return;
            onDragStart(event, node);
          }}
          onDoubleClick={(event) => {
            if (event.button !== 0 || event.shiftKey || editingTitle) return;
            event.stopPropagation();
            editTitle();
          }}
          onFocus={(event) => {
            if (event.target === event.currentTarget) onSelect(node.id);
          }}
          onKeyDown={(event) => {
            if (startsTitleEdit(event, editingTitle)) {
              event.preventDefault();
              event.stopPropagation();
              editTitle();
            }
          }}
          className="focus-visible:outline-inset flex h-12 shrink-0 cursor-grab touch-none items-center border-b border-rule-soft bg-card-head px-4 select-none focus-visible:outline-2 focus-visible:outline-moss-deep active:cursor-grabbing"
        >
          {todo && (
            <button
              type="button"
              data-todo-check=""
              data-keyboard-control=""
              aria-pressed={todo.done}
              aria-label={todo.done ? "할 일 완료 취소" : "할 일 완료로 표시"}
              // 빈 title로 머리의 "드래그해서 이동" 툴팁을 물려받지 않는다.
              title=""
              // 체크 버튼을 눌러도 노드를 끌거나 제목 편집으로 넘어가지 않는다.
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onClick={() => onToggleTodo?.(node.id, !todo.done)}
              className={`mr-2 grid h-[18px] w-[18px] shrink-0 cursor-pointer place-items-center rounded-full border-[1.5px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep motion-reduce:transition-none ${todo.done ? "border-moss-deep bg-moss-deep text-white" : "border-sage-hover bg-white text-transparent hover:border-moss-deep hover:text-moss-deep/40"}`}
            >
              <svg
                viewBox="0 0 16 16"
                width="11"
                height="11"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m3.5 8.5 3 3 6-7" />
              </svg>
            </button>
          )}
          {editingTitle ? (
            <input
              ref={titleInput}
              aria-label={`${label} 노드 제목`}
              spellCheck={false}
              placeholder={placeholder}
              maxLength={200}
              value={node.title}
              onFocus={() => {
                onSelect(node.id);
                onEditStart();
              }}
              onPointerDown={(event) => event.stopPropagation()}
              onBlur={() => {
                setEditingTitle(false);
                onEditEnd();
              }}
              onChange={(event) =>
                onChange(node.id, { title: event.target.value })
              }
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing || event.keyCode === 229)
                  return;
                if (event.key === "Enter" || event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  if (event.key === "Escape")
                    onChange(node.id, { title: titleBeforeEdit.current });
                  event.currentTarget.blur();
                  titleBar.current?.focus({ preventScroll: true });
                }
              }}
              className="min-w-0 flex-1 cursor-text touch-auto rounded bg-white px-1 text-sm font-medium outline-none select-text focus-visible:ring-2 focus-visible:ring-moss"
            />
          ) : (
            <span
              className={`min-w-0 flex-1 truncate text-sm font-medium ${node.title && !todo?.done ? "" : "text-lichen"} ${todo?.done ? "line-through decoration-lichen" : ""}`}
            >
              {node.title || placeholder}
            </span>
          )}
          {tags.length > 0 && <TagPeek tags={tags} onLens={onTagLens} />}
        </header>
        {children}
        {/* 축소하면 본문 대신 제목을 크게. 글을 쓰는 동안은 비켜 주고, 입력은 아래 노드가 그대로 받는다. */}
        {bigLabel && (
          <div
            aria-hidden="true"
            data-zoomed-out-label=""
            className={`pointer-events-none absolute inset-x-0 bottom-0 grid place-items-center bg-white/95 group-has-[input:focus,textarea:focus]/node:hidden ${bigLabel.caption ? "rounded-b-[inherit]" : "top-0 rounded-[inherit]"}`}
            style={{ padding: LABEL_PADDING }}
          >
            <span
              className={`line-clamp-1 max-w-full text-center font-normal tracking-tight text-balance wrap-anywhere break-keep ${todo?.done ? "text-lichen line-through" : "text-bark"}`}
              style={{
                fontSize: bigLabel.fontSize,
                lineHeight: LABEL_LINE_HEIGHT,
                WebkitLineClamp: bigLabel.lines,
              }}
            >
              {bigLabel.text}
            </span>
          </div>
        )}
        <button
          type="button"
          aria-label={`${label} 노드 크기 조절`}
          title="드래그해서 크기 조절 · 키보드는 속성 패널의 W/H"
          tabIndex={-1}
          onPointerDown={(event) => onResizeStart(event, node)}
          onFocus={() => onSelect(node.id)}
          className="absolute right-2 bottom-2 z-10 grid h-5 w-5 cursor-nwse-resize touch-none place-items-center rounded bg-white/90 text-lichen select-none hover:bg-moss-wash hover:text-moss-deep focus-visible:outline-2 focus-visible:outline-moss-deep"
        >
          <svg
            viewBox="0 0 16 16"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            aria-hidden="true"
          >
            <path d="M5 12 12 5M9 12l3-3" />
          </svg>
        </button>
      </div>
      {CONNECTION_SIDES.map((side) => (
        <button
          key={side}
          type="button"
          data-connection-side={side}
          aria-label={`${labels[side]} 연결점`}
          // 포인터 전용 손잡이라 탭 순서에서 뺀다.
          tabIndex={-1}
          title={`${labels[side]} 연결점 · 다른 노드의 점 근처로 드래그해 연결`}
          onPointerDown={(event) => onConnectStart(event, node, side)}
          className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 cursor-crosshair touch-none rounded-full border-moss-deep select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep ${showPorts ? "block" : "hidden group-focus-within/node:block group-hover/node:block"} ${activePort === side ? "bg-moss-deep" : "bg-white hover:bg-moss-wash"}`}
          style={{
            ...positions[side],
            width: 8 / zoom,
            height: 8 / zoom,
            borderWidth: 2 / zoom,
          }}
        />
      ))}
    </article>
  );
}
