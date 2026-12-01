"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from "./icons";
import { actualSizeButton } from "./image-viewer-scale";
import { MAX_IMAGE_CAPTION_LENGTH } from "./image-gallery";
import type { ImageReference } from "./types";

type ImageViewerProps = {
  projectId: string;
  /** 노드 제목. */
  title: string;
  images: ImageReference[];
  index: number;
  onIndexChange: (index: number) => void;
  /** 사진 제목 저장. 입력을 마칠 때(포커스가 빠지거나 Enter) 한 번 부른다. */
  onCaption: (index: number, caption: string) => void;
  onRemove: (index: number) => void;
  onClose: () => void;
};

const toolButton =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg px-3 text-sm text-white/85 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";
const stepButton =
  "absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/35 text-white/90 backdrop-blur-sm transition-colors hover:bg-black/55 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70";

/**
 * 이미지 노드의 사진을 화면 가득 보는 보기 창. 위쪽 칸에서 사진 제목을 적고,
 * 여러 장이면 ← → 로 넘긴다. 네이티브 dialog의 모달 모드로 열어
 * 포커스 가두기·Esc 닫기·배경 비활성화를 브라우저에 맡긴다.
 */
export default function ImageViewer({
  projectId,
  title: nodeTitle,
  images,
  index,
  onIndexChange,
  onCaption,
  onRemove,
  onClose,
}: ImageViewerProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [actualSize, setActualSize] = useState(false);
  // 화면에 맞춰 볼 때의 배율(그려진 폭 ÷ 원본 폭). 1이면 이미 원본 크기다.
  const [fitScale, setFitScale] = useState<number | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const image = images[index];
  const caption = image.caption ?? "";
  // 사진 제목 입력 중인 글. 사진이 바뀌거나 밖에서 제목이 바뀌면 저장된 값으로 맞춘다.
  const [draft, setDraft] = useState(caption);
  const [shown, setShown] = useState({ id: image.id, index, caption });
  if (
    shown.id !== image.id ||
    shown.index !== index ||
    shown.caption !== caption
  ) {
    setShown({ id: image.id, index, caption });
    setDraft(caption);
    if (shown.id !== image.id || shown.index !== index) {
      setActualSize(false);
      setFitScale(null);
    }
  }
  const label = nodeTitle.trim() || "이미지";
  const many = images.length > 1;
  const sizeButton = actualSizeButton(fitScale, actualSize);
  const toggleActualSize = () => {
    if (!sizeButton.disabled) setActualSize((value) => !value);
  };
  const saveCaption = () => {
    if (draft.trim() !== caption) onCaption(index, draft);
  };
  const step = (delta: number) => {
    if (!many) return;
    saveCaption();
    onIndexChange((index + delta + images.length) % images.length);
  };

  // 화면 크기가 바뀌면 맞춤 배율도 바뀌므로 그려진 크기를 계속 잰다.
  useEffect(() => {
    const element = imageRef.current;
    if (!element || actualSize) return;
    const measure = () => {
      if (element.clientWidth > 0)
        setFitScale(element.clientWidth / image.width);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [actualSize, image.id, image.width]);

  const previousFocusRef = useRef<Element | null>(null);

  // 정리 함수에서 close()를 부르지 않는다. 개발 모드의 effect 재실행(마운트→정리→마운트)에서
  // close 이벤트가 나가 바로 닫혀 버리기 때문이다. 화면에서 빠지면 dialog도 함께 사라진다.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    previousFocusRef.current = document.activeElement;
    dialog.showModal();
    dialog
      .querySelector<HTMLElement>("[data-autofocus]")
      ?.focus({ preventScroll: true });
  }, []);

  return (
    <dialog
      ref={dialogRef}
      // 그림·여백을 눌러도 포커스가 창 안에 남아 ← → 키를 계속 받는다.
      tabIndex={-1}
      aria-label={`${label} 크게 보기`}
      onClose={() => {
        saveCaption();
        const previous = previousFocusRef.current;
        if (previous instanceof HTMLElement)
          previous.focus({ preventScroll: true });
        onClose();
      }}
      // 편집기의 단축키(Delete·Ctrl+Z·붙여넣기)가 보기 창 뒤 문서를 바꾸지 않게 막는다.
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.target instanceof HTMLInputElement) return;
        if (event.key === "ArrowLeft") step(-1);
        else if (event.key === "ArrowRight") step(1);
      }}
      onPaste={(event) => event.stopPropagation()}
      className="m-0 h-dvh max-h-none w-dvw max-w-none bg-transparent p-0 text-white opacity-100 transition-opacity duration-150 ease-out outline-none backdrop:bg-bark/85 backdrop:backdrop-blur-sm motion-reduce:transition-none starting:opacity-0"
    >
      <div className="flex h-full flex-col">
        <header className="flex shrink-0 items-center gap-3 px-4 py-3 sm:px-6">
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={draft}
              maxLength={MAX_IMAGE_CAPTION_LENGTH}
              placeholder="사진 제목"
              aria-label="사진 제목"
              spellCheck={false}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={saveCaption}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  // 창 자체로 포커스를 옮겨(입력 칸 blur → 저장) 곧바로 ← → 로 넘길 수 있게 한다.
                  dialogRef.current?.focus({ preventScroll: true });
                }
              }}
              className="-mx-2 w-full max-w-md rounded-md bg-transparent px-2 py-1 text-base font-medium text-white placeholder:text-white/45 hover:bg-white/5 focus:bg-white/10 focus-visible:outline-2 focus-visible:outline-white/60"
            />
            <p className="truncate text-xs text-white/60 tabular-nums">
              {label}
              {many && ` · ${index + 1} / ${images.length}`} · {image.width} ×{" "}
              {image.height}px · {Math.ceil(image.byteLength / 1024)}KB
            </p>
          </div>
          <button
            type="button"
            onClick={toggleActualSize}
            aria-pressed={actualSize}
            // 눌러도 이유를 볼 수 있도록 disabled 대신 aria-disabled를 쓴다.
            aria-disabled={sizeButton.disabled || undefined}
            title={sizeButton.title}
            className={`${toolButton} tabular-nums aria-disabled:cursor-not-allowed aria-disabled:opacity-40 aria-disabled:hover:bg-transparent`}
          >
            {sizeButton.label}
          </button>
          <button
            type="button"
            onClick={() => onRemove(index)}
            className={toolButton}
          >
            사진 빼기
          </button>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="닫기 (Esc)"
            title="닫기 (Esc)"
            // React의 autoFocus는 DOM 속성이 아니어서 dialog가 첫 입력 칸에 포커스를 준다.
            // 닫기를 먼저 받도록 data-autofocus로 표시하고 열 때 직접 옮긴다.
            data-autofocus=""
            className={`${toolButton} w-9 px-0`}
          >
            <CloseIcon size={18} />
          </button>
        </header>
        <div className="relative flex min-h-0 flex-1">
          {many && (
            <>
              <button
                type="button"
                onClick={() => step(-1)}
                aria-label="이전 사진 (←)"
                title="이전 사진 (←)"
                className={`${stepButton} left-3 sm:left-5`}
              >
                <ChevronLeftIcon size={22} />
              </button>
              <button
                type="button"
                onClick={() => step(1)}
                aria-label="다음 사진 (→)"
                title="다음 사진 (→)"
                className={`${stepButton} right-3 sm:right-5`}
              >
                <ChevronRightIcon size={22} />
              </button>
            </>
          )}
          {/* 그림 바깥(어두운 여백)을 누르면 닫힌다. */}
          {/* 자동 여백(m-auto)으로 가운데에 둔다. 화면보다 크면 여백이 0이 되어 위·왼쪽부터 스크롤된다. */}
          <div
            className={`flex min-h-0 flex-1 overflow-auto overscroll-contain pb-6 ${many ? "px-16 sm:px-20" : "px-4 sm:px-6"}`}
            onClick={(event) => {
              if (event.target === event.currentTarget)
                dialogRef.current?.close();
            }}
          >
            <Image
              key={`${image.id}-${index}`}
              src={`/api/projects/${projectId}/images/${image.id}`}
              alt={caption || label}
              width={image.width}
              height={image.height}
              unoptimized
              draggable={false}
              ref={imageRef}
              onLoad={() => {
                const element = imageRef.current;
                if (element && !actualSize && element.clientWidth > 0)
                  setFitScale(element.clientWidth / image.width);
              }}
              onDoubleClick={toggleActualSize}
              className={
                actualSize
                  ? "m-auto block h-auto w-auto max-w-none shrink-0 cursor-zoom-out"
                  : `m-auto max-h-full w-auto max-w-full rounded-lg object-contain shadow-float ${sizeButton.disabled ? "" : "cursor-zoom-in"}`
              }
            />
          </div>
        </div>
      </div>
    </dialog>
  );
}
