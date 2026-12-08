import { useEffect, useId, useRef, useState } from "react";
import type {
  NodeConnection,
  NodeDate,
  NodeTransformPatch,
  TagDefinition,
  TextNodeContentPatch,
  WorkspaceNode,
} from "./types";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  PlusIcon,
  SearchIcon,
} from "./icons";
import { addDays, isValidDay, todayDay } from "./node-date";
import { nodeDisplayName } from "./workspace-tree";
import { MAX_NODE_IMAGES, nodeImages } from "./image-gallery";
import TagInput from "./tag-input";
import { canHaveRole } from "./roles";
import TextStyleSection from "./text-style-section";
import { normalizeLinkUrl, parseYouTube } from "./link-embed";

function LinkSection({
  node,
  loading,
  onSetUrl,
}: {
  node: Extract<WorkspaceNode, { type: "link_node" }>;
  loading: boolean;
  onSetUrl: (nodeId: string, url: string) => void;
}) {
  const [draft, setDraft] = useState(node.url);
  const [invalid, setInvalid] = useState(false);
  const kind = !node.url
    ? "주소를 넣으면 노드 안에 보여줘요."
    : parseYouTube(node.url)
      ? "유튜브 영상 · 노드 안에서 바로 재생돼요."
      : node.preview?.embeddable
        ? "웹페이지 · 노드 안에 페이지를 띄웠어요."
        : node.preview
          ? "이 사이트는 다른 페이지 안에 띄우는 걸 막아둬서 미리보기 카드로 보여줘요."
          : "링크를 확인하는 중이에요.";
  function apply() {
    const url = normalizeLinkUrl(draft);
    if (!url) {
      setInvalid(true);
      return;
    }
    setDraft(url);
    if (url !== node.url) onSetUrl(node.id, url);
  }
  return (
    <section className={sectionClass}>
      <h3 className={headingClass}>링크</h3>
      <label className="block space-y-1.5 text-xs text-lichen">
        <span>주소</span>
        <input
          type="url"
          inputMode="url"
          spellCheck={false}
          value={draft}
          placeholder="https://"
          aria-invalid={invalid || undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setInvalid(false);
          }}
          onBlur={() => {
            if (draft.trim() && draft !== node.url) apply();
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              apply();
            }
          }}
          className={`${inputClass} aria-invalid:border-red-600`}
        />
      </label>
      {invalid && (
        <p className="text-xs text-red-600">http·https 웹 주소를 넣어주세요.</p>
      )}
      <p className={hintClass}>{kind}</p>
      {node.url && (
        <div className="flex flex-wrap gap-2">
          <a
            href={node.url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg border border-rule bg-white px-3 py-1.5 text-xs text-bark hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep"
          >
            새 탭에서 열기
          </a>
          <button
            type="button"
            disabled={loading}
            onClick={() => onSetUrl(node.id, node.url)}
            className="rounded-lg border border-rule bg-white px-3 py-1.5 text-xs text-bark hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep disabled:opacity-50"
          >
            {loading ? "확인 중…" : "다시 불러오기"}
          </button>
        </div>
      )}
    </section>
  );
}
import type { TextStyle } from "./text-style";
import {
  CONNECTION_COLORS,
  connectionColor,
  type ConnectionColor,
} from "./connection-colors";

function ConnectionColorPicker({
  connection,
  onChange,
}: {
  connection: NodeConnection;
  onChange: (connectionId: string, color: ConnectionColor) => void;
}) {
  const current = connectionColor(connection.color);
  return (
    <fieldset>
      <legend className="mb-2 text-xs text-lichen">색 · {current.label}</legend>
      <div className="flex flex-wrap gap-2">
        {CONNECTION_COLORS.map((color) => (
          <label
            key={color.key}
            title={color.label}
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-moss-deep"
          >
            <input
              type="radio"
              name={`connection-color-${connection.id}`}
              value={color.key}
              checked={current.key === color.key}
              onChange={() => onChange(connection.id, color.key)}
              aria-label={color.label}
              className="sr-only"
            />
            <span
              aria-hidden="true"
              className={`h-6 w-6 rounded-full ${current.key === color.key ? "ring-2 ring-bark ring-offset-2 ring-offset-paper" : ""}`}
              style={{ backgroundColor: color.value }}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

type TraitKey = "todo" | "date";
const TRAIT_LABELS: Record<TraitKey, string> = { todo: "할 일", date: "날짜" };
// 검색할 때 이름 말고도 걸리는 말들.
const TRAIT_KEYWORDS: Record<TraitKey, string[]> = {
  todo: ["할일", "todo", "체크", "완료"],
  date: ["날짜", "date", "기간", "일정"],
};

function matchesTrait(trait: TraitKey, query: string) {
  const q = query.replace(/\s+/g, "").toLowerCase();
  if (!q) return true;
  return [TRAIT_LABELS[trait], ...TRAIT_KEYWORDS[trait]].some((word) =>
    word.replace(/\s+/g, "").toLowerCase().includes(q),
  );
}

/**
 * 특성: 노드에 여러 개 넣을 수 있는 성질(할 일, 날짜). 넣은 특성마다 칸이 생기고 ×로 뺀다.
 * 여러 노드를 골랐으면 고른 노드 모두에 넣고 뺀다. 체크리스트는 할 일이 될 수 없다.
 */
function TraitsField({
  nodes,
  onRoleChange,
  onTodoDone,
  onDateChange,
}: {
  nodes: WorkspaceNode[];
  onRoleChange: (nodeIds: string[], role: "todo" | null) => void;
  onTodoDone: (nodeId: string, done: boolean) => void;
  onDateChange: (nodeIds: string[], date: NodeDate | null) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!menuOpen) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target))
        setMenuOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    search.current?.focus({ preventScroll: true });
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [menuOpen]);

  function openMenu() {
    setQuery("");
    setActive(0);
    setMenuOpen(true);
  }

  function closeMenu() {
    setMenuOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  if (nodes.length === 0) return null;
  const ids = nodes.map((node) => node.id);
  const todoCandidates = nodes.filter(canHaveRole);
  const todoNodes = todoCandidates.filter((node) => node.role?.kind === "todo");
  const datedNodes = nodes.filter((node) => node.date);
  const single = nodes.length === 1 ? nodes[0] : null;
  // 고른 노드의 날짜가 모두 같을 때만 칸에 보여 준다(다르면 비워 두고, 고르면 모두 그 날짜로).
  const first = nodes[0].date;
  const sharedDate = nodes.every(
    (node) =>
      node.date?.start === first?.start && node.date?.end === first?.end,
  )
    ? first
    : undefined;

  const addable: TraitKey[] = [];
  if (todoCandidates.length > todoNodes.length) addable.push("todo");
  if (datedNodes.length < nodes.length) addable.push("date");
  const results = addable.filter((trait) => matchesTrait(trait, query));
  const activeIndex = Math.min(active, Math.max(results.length - 1, 0));

  function add(trait: TraitKey) {
    closeMenu();
    if (trait === "todo")
      onRoleChange(
        todoCandidates.map((node) => node.id),
        "todo",
      );
    else
      onDateChange(
        nodes.filter((node) => !node.date).map((node) => node.id),
        { start: todayDay() },
      );
  }

  const partial = (count: number, total: number) =>
    count < total && (
      <span className="font-normal text-lichen">
        {" "}
        · {total}개 중 {count}개
      </span>
    );
  const removeButton = (label: string, onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${label} 특성 빼기`}
      title="특성 빼기"
      className="grid h-6 w-6 place-items-center rounded-md text-lichen hover:bg-red-50 hover:text-red-600 focus-visible:outline-2 focus-visible:outline-red-600"
    >
      <CloseIcon size={14} />
    </button>
  );

  return (
    <section className={sectionClass}>
      <h3 className={headingClass}>특성</h3>

      {todoNodes.length > 0 && (
        <div className="space-y-2 rounded-lg border border-rule bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-medium text-bark">
              할 일{partial(todoNodes.length, todoCandidates.length)}
            </h4>
            {removeButton("할 일", () =>
              onRoleChange(
                todoNodes.map((node) => node.id),
                null,
              ),
            )}
          </div>
          {single?.role?.kind === "todo" && (
            <label className="flex items-center gap-2 text-sm text-bark-soft">
              <input
                type="checkbox"
                className="h-4 w-4 accent-moss-deep"
                checked={single.role.done}
                onChange={(event) =>
                  onTodoDone(single.id, event.target.checked)
                }
              />
              완료
            </label>
          )}
        </div>
      )}

      {datedNodes.length > 0 && (
        <div className="space-y-2 rounded-lg border border-rule bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-medium text-bark">
              날짜{partial(datedNodes.length, nodes.length)}
            </h4>
            {removeButton("날짜", () =>
              onDateChange(
                datedNodes.map((node) => node.id),
                null,
              ),
            )}
          </div>
          {sharedDate && (
            <div
              role="radiogroup"
              aria-label="날짜 방식"
              className="grid grid-cols-2 gap-0.5 rounded-lg bg-mist p-0.5"
            >
              {(
                [
                  ["하루", false],
                  ["기간", true],
                ] as const
              ).map(([label, range]) => {
                const selected = Boolean(sharedDate.end) === range;
                return (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      if (selected) return;
                      onDateChange(
                        ids,
                        range
                          ? {
                              start: sharedDate.start,
                              end: addDays(sharedDate.start, 1),
                            }
                          : { start: sharedDate.start },
                      );
                    }}
                    className={`rounded-md py-1 text-xs focus-visible:outline-2 focus-visible:outline-moss-deep ${
                      selected
                        ? "bg-white font-medium text-bark shadow-sm"
                        : "text-bark-soft hover:text-bark"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
          <div className="space-y-2">
            <input
              type="date"
              aria-label="시작 날짜"
              value={sharedDate?.start ?? ""}
              onChange={(event) => {
                const start = event.target.value;
                if (!isValidDay(start)) return;
                onDateChange(ids, { start, end: sharedDate?.end });
              }}
              className={inputClass}
            />
            {sharedDate?.end && (
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="text-lichen">
                  ~
                </span>
                <input
                  type="date"
                  aria-label="끝 날짜"
                  min={sharedDate.start}
                  value={sharedDate.end}
                  onChange={(event) => {
                    const end = event.target.value;
                    if (!isValidDay(end)) return;
                    onDateChange(ids, { start: sharedDate.start, end });
                  }}
                  className={inputClass}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {addable.length > 0 && (
        <div
          ref={menu}
          className="relative"
          onKeyDown={(event) => {
            if (event.key === "Escape" && menuOpen) {
              event.preventDefault();
              event.stopPropagation();
              closeMenu();
            }
          }}
        >
          <button
            ref={trigger}
            type="button"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            aria-controls={listId}
            onClick={() => (menuOpen ? setMenuOpen(false) : openMenu())}
            className={`flex w-full items-center gap-1.5 border border-dashed px-3 py-2 text-sm hover:bg-mist hover:text-bark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep ${
              menuOpen
                ? "rounded-t-lg border-moss bg-mist text-bark"
                : "rounded-lg border-rule text-bark-soft hover:border-moss"
            }`}
          >
            <PlusIcon size={14} />
            특성 추가
          </button>
          {menuOpen && (
            <div className="absolute inset-x-0 top-full z-10 overflow-hidden rounded-b-lg border border-t-0 border-moss bg-white shadow-card">
              <label className="flex items-center gap-2 border-b border-rule px-3 py-2 text-lichen">
                <SearchIcon size={14} />
                <input
                  ref={search}
                  type="text"
                  role="combobox"
                  aria-label="특성 검색"
                  aria-expanded
                  aria-controls={listId}
                  aria-autocomplete="list"
                  aria-activedescendant={
                    results.length > 0
                      ? `${listId}-${results[activeIndex]}`
                      : undefined
                  }
                  placeholder="검색…"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActive(0);
                  }}
                  onKeyDown={(event) => {
                    if (event.nativeEvent.isComposing) return;
                    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                      event.preventDefault();
                      if (results.length === 0) return;
                      const step = event.key === "ArrowDown" ? 1 : -1;
                      setActive(
                        (activeIndex + step + results.length) % results.length,
                      );
                    } else if (event.key === "Enter") {
                      event.preventDefault();
                      const trait = results[activeIndex];
                      if (trait) add(trait);
                    }
                  }}
                  className="min-w-0 flex-1 bg-transparent text-sm text-bark outline-none placeholder:text-lichen"
                />
              </label>
              <ul id={listId} role="listbox" aria-label="특성" className="p-1">
                {results.map((trait, index) => (
                  <li
                    key={trait}
                    id={`${listId}-${trait}`}
                    role="option"
                    aria-selected={index === activeIndex}
                    onPointerEnter={() => setActive(index)}
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => add(trait)}
                    className={`cursor-pointer rounded-md px-3 py-2 text-sm ${
                      index === activeIndex
                        ? "bg-moss-wash text-bark"
                        : "text-bark-soft"
                    }`}
                  >
                    {TRAIT_LABELS[trait]}
                  </li>
                ))}
                {results.length === 0 && (
                  <li className="px-3 py-2 text-sm text-lichen">
                    맞는 특성이 없어요
                  </li>
                )}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

const inputClass =
  "w-full min-w-0 rounded-lg border border-rule bg-white px-2.5 py-2 text-sm text-bark tabular-nums outline-none focus:border-moss-deep focus:ring-2 focus:ring-moss/30";
const sectionClass = "space-y-3 border-t border-rule-soft pt-5";
const headingClass = "text-xs font-semibold text-bark-soft";
const hintClass = "text-xs leading-5 break-keep text-lichen";

function NumberField({
  label,
  value,
  onCommit,
  onEditStart,
  onEditEnd,
  onReturnToCanvas,
}: {
  label: string;
  value: number;
  onCommit: (value: number) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
  onReturnToCanvas: () => void;
}) {
  const [draft, setDraft] = useState(String(Math.round(value * 100) / 100));
  const cancelled = useRef(false);
  const dirty = useRef(false);
  return (
    <label className="flex min-w-0 items-center gap-2 text-xs text-lichen">
      <span className="w-4 shrink-0">{label}</span>
      <input
        aria-label={`노드 ${label}`}
        type="number"
        step="1"
        value={draft}
        className={inputClass}
        onFocus={() => {
          cancelled.current = false;
          dirty.current = false;
          onEditStart();
        }}
        onChange={(event) => {
          dirty.current = true;
          setDraft(event.target.value);
        }}
        onBlur={() => {
          const next = Number(draft);
          if (
            dirty.current &&
            !cancelled.current &&
            draft.trim() &&
            Number.isFinite(next)
          )
            onCommit(next);
          setDraft(String(Math.round(value * 100) / 100));
          onEditEnd();
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || event.keyCode === 229) return;
          if (event.key === "Enter" || event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            cancelled.current = event.key === "Escape";
            event.currentTarget.blur();
            onReturnToCanvas();
          }
        }}
      />
    </label>
  );
}

type PropertiesProps = {
  infinite: boolean;
  open: boolean;
  node: WorkspaceNode | undefined;
  selectionCount: number;
  uploading: boolean;
  onToggle: () => void;
  onChange: (nodeId: string, patch: TextNodeContentPatch) => void;
  onTransform: (nodeId: string, patch: NodeTransformPatch) => void;
  onEditStart: () => void;
  onEditEnd: () => void;
  onChooseImage: (nodeId: string) => void;
  onOpenImage: (nodeId: string) => void;
  onRemoveImage: (nodeId: string) => void;
  onTextStyle: (nodeId: string, patch: TextStyle) => void;
  onSetLinkUrl: (nodeId: string, url: string) => void;
  linkLoading: boolean;
  onDelete: () => void;
  canvasNodes: WorkspaceNode[];
  selectedConnection: NodeConnection | undefined;
  onConnectionColor: (connectionId: string, color: ConnectionColor) => void;
  onReturnToCanvas: () => void;
  /** 프로젝트 태그 목록과 지금 선택한 노드들(여러 개일 수 있음). */
  tags: TagDefinition[];
  /** 태그 ID → 그 태그를 단 노드 수. */
  tagUsage: ReadonlyMap<string, number>;
  /** 이번 편집에서 붙인 태그 이름(최근 것부터). */
  recentTags: readonly string[];
  selectedNodes: WorkspaceNode[];
  onTagAdd: (nodeIds: string[], name: string) => void;
  onTagRemove: (nodeIds: string[], tagId: string) => void;
  onTagRecolor: (tagId: string, color: ConnectionColor) => void;
  onRoleChange: (nodeIds: string[], role: "todo" | null) => void;
  onTodoDone: (nodeId: string, done: boolean) => void;
  onDateChange: (nodeIds: string[], date: NodeDate | null) => void;
};

/** 선택 노드들의 태그 합집합. 일부에만 있으면 partial. */
function appliedTags(nodes: WorkspaceNode[], tags: TagDefinition[]) {
  const byId = new Map(tags.map((tag) => [tag.id, tag]));
  const order: string[] = [];
  const counts = new Map<string, number>();
  for (const node of nodes)
    for (const id of node.tags ?? []) {
      if (!counts.has(id)) order.push(id);
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  return order.flatMap((id) => {
    const tag = byId.get(id);
    return tag ? [{ tag, partial: counts.get(id)! < nodes.length }] : [];
  });
}

export default function WorkspaceProperties({
  infinite,
  open,
  node,
  selectionCount,
  uploading,
  onToggle,
  onChange,
  onTransform,
  onEditStart,
  onEditEnd,
  onChooseImage,
  onOpenImage,
  onRemoveImage,
  onTextStyle,
  onSetLinkUrl,
  linkLoading,
  onDelete,
  canvasNodes,
  selectedConnection,
  onConnectionColor,
  onReturnToCanvas,
  tags,
  tagUsage,
  recentTags,
  selectedNodes,
  onTagAdd,
  onTagRemove,
  onTagRecolor,
  onRoleChange,
  onTodoDone,
  onDateChange,
}: PropertiesProps) {
  const selectedIds = selectedNodes.map((item) => item.id);
  const tagEditor = selectedNodes.length > 0 && (
    <TagInput
      allTags={tags}
      usage={tagUsage}
      recent={recentTags}
      applied={appliedTags(selectedNodes, tags)}
      onAdd={(name) => onTagAdd(selectedIds, name)}
      onFill={(tagId) => {
        const tag = tags.find((item) => item.id === tagId);
        if (tag) onTagAdd(selectedIds, tag.name);
      }}
      onRemove={(tagId) => onTagRemove(selectedIds, tagId)}
      onRecolor={onTagRecolor}
    />
  );
  const connectionEnds = selectedConnection
    ? [selectedConnection.source, selectedConnection.target].map((end) =>
        canvasNodes.find((item) => item.id === end.nodeId),
      )
    : [];
  return (
    <div className="relative z-30 flex shrink-0">
      <button
        type="button"
        onClick={onToggle}
        aria-label={open ? "속성 패널 닫기" : "속성 패널 열기"}
        aria-expanded={open}
        aria-controls="workspace-properties"
        title={open ? "속성 패널 닫기" : "속성 패널 열기"}
        className="absolute top-4 right-full grid h-10 w-7 place-items-center rounded-l-lg border border-r-0 border-rule bg-white text-lichen shadow-card hover:bg-mist hover:text-bark focus-visible:outline-2 focus-visible:outline-moss-deep"
      >
        {open ? <ChevronRightIcon /> : <ChevronLeftIcon />}
      </button>
      {open && (
        <aside
          id="workspace-properties"
          aria-label="노드 속성"
          className="flex w-72 max-w-[45vw] flex-col border-l border-rule bg-paper"
        >
          <header className="border-b border-rule-soft px-5 py-4">
            <h2 className="text-sm font-medium text-bark">
              {node
                ? node.type === "text_node"
                  ? "텍스트 노드"
                  : node.type === "canvas_node"
                    ? "캔버스 노드"
                    : node.type === "link_node"
                      ? "링크 노드"
                      : node.type === "checklist_node"
                        ? "체크리스트 노드"
                        : "이미지 노드"
                : selectedConnection
                  ? "연결선"
                  : "노드 설정"}
            </h2>
          </header>
          <div className="min-h-0 flex-1 [scrollbar-width:thin] [scrollbar-color:var(--color-rule)_transparent] space-y-6 overflow-y-auto overscroll-contain p-5">
            {!node && selectedConnection ? (
              <>
                <section className="space-y-2">
                  <h3 className={headingClass}>잇는 노드</h3>
                  <p className="text-sm leading-6 break-keep text-bark">
                    {connectionEnds
                      .map((end) => (end ? nodeDisplayName(end) : "없는 노드"))
                      .join(" ↔ ")}
                  </p>
                </section>
                <section className={sectionClass}>
                  <h3 className={headingClass}>선 색</h3>
                  <ConnectionColorPicker
                    connection={selectedConnection}
                    onChange={onConnectionColor}
                  />
                  <p className={hintClass}>
                    선 모양(곡선·각진 선)은 메뉴의 보기에서 캔버스마다 정해요.
                  </p>
                </section>
              </>
            ) : !node ? (
              <>
                <p className="text-sm leading-6 break-keep text-lichen">
                  {selectionCount > 1
                    ? `노드 ${selectionCount}개를 선택했어요. 방향키로 함께 옮기거나 Ctrl+D로 복제할 수 있어요. 제목·크기를 바꾸려면 하나만 선택하세요.`
                    : "노드를 선택하면 제목·위치·태그를 여기서 바꿀 수 있어요."}
                </p>
                {selectionCount > 1 && tagEditor && (
                  <section className={sectionClass}>
                    <h3 className={headingClass}>공통 태그</h3>
                    {tagEditor}
                    <p className={hintClass}>
                      흐린 태그는 일부 노드에만 붙어 있어요. 누르면 나머지에도
                      붙어요.
                    </p>
                  </section>
                )}
                {selectionCount > 1 && (
                  <TraitsField
                    nodes={selectedNodes}
                    onRoleChange={onRoleChange}
                    onTodoDone={onTodoDone}
                    onDateChange={onDateChange}
                  />
                )}
              </>
            ) : (
              <>
                <section className="space-y-3">
                  <h3 className={headingClass}>기본 정보</h3>
                  <label className="block space-y-2 text-xs text-lichen">
                    <span>제목</span>
                    <input
                      aria-label="노드 제목"
                      spellCheck={false}
                      maxLength={200}
                      value={node.title}
                      className={inputClass}
                      onFocus={onEditStart}
                      onBlur={onEditEnd}
                      onChange={(event) =>
                        onChange(node.id, { title: event.target.value })
                      }
                      onKeyDown={(event) => {
                        if (
                          event.key === "Enter" &&
                          !event.nativeEvent.isComposing &&
                          event.keyCode !== 229
                        ) {
                          event.preventDefault();
                          event.currentTarget.blur();
                          onReturnToCanvas();
                        }
                      }}
                    />
                  </label>
                </section>
                <section className={sectionClass}>
                  <h3 className={headingClass}>태그</h3>
                  {tagEditor}
                </section>
                <TraitsField
                  nodes={[node]}
                  onRoleChange={onRoleChange}
                  onTodoDone={onTodoDone}
                  onDateChange={onDateChange}
                />
                <section className={sectionClass}>
                  <h3 className={headingClass}>위치 · 크기</h3>
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        ["X", node.position.x, "x"],
                        ["Y", node.position.y, "y"],
                        ["W", node.width, "width"],
                        ["H", node.height, "height"],
                      ] as const
                    ).map(([label, value, field]) => (
                      <NumberField
                        key={`${node.id}:${field}:${value}`}
                        label={label}
                        value={value}
                        onEditStart={onEditStart}
                        onEditEnd={onEditEnd}
                        onReturnToCanvas={onReturnToCanvas}
                        onCommit={(next) =>
                          onTransform(node.id, { [field]: next })
                        }
                      />
                    ))}
                  </div>
                  <p className={hintClass}>
                    Enter로 적용, Esc로 취소.{" "}
                    {infinite
                      ? "무한 캔버스는 음수 좌표도 쓸 수 있어요."
                      : "캔버스 범위 안으로 맞춰져요."}
                  </p>
                </section>
                {node.type === "text_node" ? (
                  <>
                    <TextStyleSection
                      nodeId={node.id}
                      style={node.textStyle}
                      onChange={onTextStyle}
                      sectionClass={sectionClass}
                      headingClass={headingClass}
                    />
                    <section className={sectionClass}>
                      <h3 className={headingClass}>본문</h3>
                      <textarea
                        aria-label="텍스트 본문"
                        spellCheck={false}
                        value={node.text}
                        maxLength={50000}
                        rows={7}
                        className={`${inputClass} resize-y`}
                        onFocus={onEditStart}
                        onBlur={onEditEnd}
                        onChange={(event) =>
                          onChange(node.id, { text: event.target.value })
                        }
                      />
                    </section>
                  </>
                ) : node.type === "link_node" ? (
                  <LinkSection
                    key={`${node.id}:${node.url}`}
                    node={node}
                    loading={linkLoading}
                    onSetUrl={onSetLinkUrl}
                  />
                ) : node.type === "image_node" ? (
                  <section className={sectionClass}>
                    <h3 className={headingClass}>이미지</h3>
                    <button
                      type="button"
                      disabled={
                        uploading || nodeImages(node).length >= MAX_NODE_IMAGES
                      }
                      onClick={() => onChooseImage(node.id)}
                      className={`${inputClass} text-left hover:bg-mist disabled:opacity-50`}
                    >
                      {uploading
                        ? "업로드 중…"
                        : node.image
                          ? "사진 추가"
                          : "이미지 선택"}
                    </button>
                    {node.image && (
                      <>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => onOpenImage(node.id)}
                          className={`${inputClass} text-left hover:bg-mist disabled:opacity-50`}
                        >
                          크게 보기
                        </button>
                        <p className="text-xs leading-5 text-lichen tabular-nums">
                          {node.moreImages
                            ? `사진 ${nodeImages(node).length}장 / 최대 ${MAX_NODE_IMAGES}장`
                            : `${node.image.width} × ${node.image.height}px · ${Math.ceil(node.image.byteLength / 1024)}KB`}
                        </p>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => onRemoveImage(node.id)}
                          className="rounded-sm text-xs text-lichen underline underline-offset-4 hover:text-bark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep disabled:opacity-50"
                        >
                          {node.moreImages ? "사진 모두 제거" : "이미지 제거"}
                        </button>
                      </>
                    )}
                    <p className={hintClass}>
                      PNG·JPEG·WebP·GIF, 최대 10MB. 여러 장을 고르거나 끌어다
                      놓으면 격자로 모여요.
                    </p>
                  </section>
                ) : node.type === "checklist_node" ? (
                  <p className="border-t border-rule-soft pt-5 text-xs leading-5 break-keep text-lichen">
                    항목은 노드 안에서 추가하고 체크해요. 할 일 역할을 가진
                    노드를 연결하면 목록에 함께 들어가요.
                  </p>
                ) : (
                  <p className="border-t border-rule-soft pt-5 text-xs leading-5 break-keep text-lichen">
                    노드의 열기 버튼으로 하위 작업 공간에 들어가요. Alt+↑로 다시
                    올라올 수 있어요.
                  </p>
                )}
              </>
            )}
          </div>
          <footer className="shrink-0 border-t border-rule-soft p-4">
            <button
              type="button"
              disabled={selectionCount === 0 && !selectedConnection}
              onClick={onDelete}
              className="w-full rounded-lg border border-red-200 bg-red-50 py-2 text-sm text-red-600 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-40"
            >
              {selectionCount > 1
                ? `노드 ${selectionCount}개 삭제`
                : !node && selectedConnection
                  ? "연결선 삭제"
                  : "노드 삭제"}
            </button>
          </footer>
        </aside>
      )}
    </div>
  );
}
