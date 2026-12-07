"use client";

import Link from "next/link";
import Image from "next/image";
import { ArrowLeftIcon, MinusIcon, PlusIcon, SearchIcon } from "./icons";
import ShortcutHelp from "./shortcut-help";

const iconButtonClassName =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rule bg-white text-bark-soft hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep active:bg-mist-deep disabled:cursor-not-allowed disabled:opacity-40";
const zoomButtonClassName =
  "inline-flex h-8 w-8 items-center justify-center text-bark-soft first:rounded-l-lg last:rounded-r-lg hover:bg-mist focus-visible:outline-2 focus-visible:outline-moss-deep";
const quietButtonClassName =
  "shrink-0 rounded-lg border border-rule bg-white px-3 py-1.5 text-sm hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep active:bg-mist-deep";

type WorkspaceHeaderProps = {
  /** 타임랩스 재생 중에는 누를 수 없게 한다. */
  inert: boolean;
  /** 지금 열린 공간의 이름(하위 캔버스면 그 노드 제목). */
  title: string;
  hasUnsavedChanges: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  selectedNodeCount: number;
  connectionSelected: boolean;
  onDelete: () => void;
  zoom: number;
  onZoom: (factor: number) => void;
  onFit: () => void;
  saveStatus: string;
  saveError: string;
  hasConflict: boolean;
  isSaving: boolean;
  isUploading: boolean;
  onSave: () => void;
  searchOpen: boolean;
  onSearch: () => void;
};

/** 편집기 맨 위 줄: 목록으로, 제목, 실행 취소·삭제, 확대·축소, 저장, 검색, 단축키. */
export default function WorkspaceHeader({
  inert,
  title,
  hasUnsavedChanges,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  selectedNodeCount,
  connectionSelected,
  onDelete,
  zoom,
  onZoom,
  onFit,
  saveStatus,
  saveError,
  hasConflict,
  isSaving,
  isUploading,
  onSave,
  searchOpen,
  onSearch,
}: WorkspaceHeaderProps) {
  const selectionCount = selectedNodeCount + (connectionSelected ? 1 : 0);
  const selectionDescription = connectionSelected
    ? "선택한 연결선 삭제 (X / Delete)"
    : `선택한 노드 ${selectedNodeCount}개 삭제 (X / Delete)`;

  return (
    <header
      inert={inert}
      className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-rule bg-white px-4 py-2"
    >
      <Link
        href="/dashboard"
        onNavigate={(event) => {
          if (
            hasUnsavedChanges &&
            !window.confirm(
              "저장하지 않은 변경 사항이 있습니다. 프로젝트 목록으로 이동할까요?",
            )
          ) {
            event.preventDefault();
            return;
          }
        }}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md text-sm text-lichen hover:text-bark focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-moss-deep"
      >
        <ArrowLeftIcon />
        프로젝트 목록
      </Link>

      <h1 className="min-w-0 flex-1 truncate text-sm font-medium" title={title}>
        {title}
      </h1>

      <div role="group" aria-label="편집 기록" className="flex gap-1">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="실행 취소 (Ctrl+Z)"
          aria-label="실행 취소"
          aria-keyshortcuts="Control+Z Meta+Z"
          className={iconButtonClassName}
        >
          <ToolbarIcon src="/icons/undo.png" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="다시 실행 (Ctrl+Shift+Z / Ctrl+Y)"
          aria-label="다시 실행"
          aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
          className={iconButtonClassName}
        >
          <ToolbarIcon src="/icons/redo.png" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={selectionCount === 0}
          aria-label={
            selectionCount > 0 ? `선택 삭제 (${selectionCount}개)` : "선택 삭제"
          }
          title={
            selectionCount > 0 ? selectionDescription : "선택 삭제 (X / Delete)"
          }
          aria-keyshortcuts="X Delete Backspace"
          className={iconButtonClassName}
        >
          <ToolbarIcon src="/icons/trash.png" />
        </button>
      </div>

      <div
        role="group"
        aria-label="확대·축소"
        className="flex items-center rounded-lg border border-rule bg-white"
      >
        <button
          type="button"
          onClick={() => onZoom(0.8)}
          aria-label="축소"
          title="축소 (−)"
          aria-keyshortcuts="Minus"
          className={zoomButtonClassName}
        >
          <MinusIcon />
        </button>
        <button
          type="button"
          onClick={onFit}
          title="화면 맞춤 (0)"
          aria-keyshortcuts="0"
          className="h-8 min-w-14 px-1 text-xs text-bark-soft tabular-nums hover:bg-mist focus-visible:outline-2 focus-visible:outline-moss-deep"
        >
          <span className="sr-only">화면 맞춤, 현재 </span>
          {Math.round(zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() => onZoom(1.25)}
          aria-label="확대"
          title="확대 (+)"
          aria-keyshortcuts="Plus"
          className={zoomButtonClassName}
        >
          <PlusIcon />
        </button>
      </div>

      <div className="flex items-center gap-2">
        <span
          role="status"
          className={`hidden text-xs tabular-nums sm:inline ${saveError || hasConflict ? "text-red-600" : "text-lichen"}`}
        >
          {saveStatus}
        </span>
        <button
          type="button"
          onClick={onSave}
          disabled={
            isSaving || isUploading || hasConflict || !hasUnsavedChanges
          }
          aria-busy={isSaving}
          title="지금 저장 (Ctrl+S) · 편집을 멈추면 자동으로 저장돼요"
          aria-keyshortcuts="Control+S Meta+S"
          className={`${quietButtonClassName} ${isSaving ? "cursor-wait" : "disabled:cursor-not-allowed"} disabled:text-lichen`}
        >
          저장
        </button>
        <button
          type="button"
          onClick={onSearch}
          aria-label="검색 (Ctrl+F)"
          title="노드 검색 (Ctrl+F)"
          aria-keyshortcuts="Control+F Meta+F"
          aria-pressed={searchOpen}
          className={iconButtonClassName}
        >
          <SearchIcon />
        </button>
        <ShortcutHelp buttonClassName={iconButtonClassName} />
      </div>
      {saveError && !hasConflict && (
        <p role="alert" className="w-full text-xs text-red-600">
          {saveError}
        </p>
      )}
    </header>
  );
}

function ToolbarIcon({ src }: { src: string }) {
  return (
    <Image
      src={src}
      alt=""
      aria-hidden="true"
      width={24}
      height={24}
      unoptimized
      draggable={false}
      className="pointer-events-none h-5 w-5 object-contain opacity-80 select-none"
    />
  );
}
