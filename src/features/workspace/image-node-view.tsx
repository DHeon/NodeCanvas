import Image from "next/image";
import { ExpandIcon, PlusIcon } from "./icons";
import NodeFrame, { type NodeFrameProps } from "./node-frame";
import {
  GALLERY_GAP,
  GALLERY_PADDING,
  galleryLayout,
  nodeImages,
} from "./image-gallery";
import { NODE_HEADER_HEIGHT } from "./node-transform";
import type { ImageNode, ImageReference } from "./types";
import type { ImageUploadState } from "./use-image-uploads";

type ImageNodeViewProps = Omit<NodeFrameProps, "node" | "children"> & {
  node: ImageNode;
  projectId: string;
  upload: ImageUploadState | undefined;
  onChooseImage: (nodeId: string) => void;
  onOpenImage: (nodeId: string, index?: number) => void;
};

/** 사진 왼쪽 아래의 흰 알약 제목. PNG 내보내기(export-png)도 같은 모양으로 그린다. */
function CaptionPill({ text }: { text: string }) {
  return (
    <span className="pointer-events-none absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-white/95 px-2.5 py-1 text-xs leading-4 font-medium text-bark shadow-card">
      {text}
    </span>
  );
}

function Photo({
  projectId,
  image,
  alt,
  cover,
}: {
  projectId: string;
  image: ImageReference;
  alt: string;
  cover: boolean;
}) {
  return (
    <Image
      src={`/api/projects/${projectId}/images/${image.id}`}
      alt={alt}
      width={image.width}
      height={image.height}
      unoptimized
      draggable={false}
      className={`pointer-events-none h-full min-h-0 w-full select-none ${cover ? "object-cover" : "object-contain"}`}
    />
  );
}

export default function ImageNodeView({
  node,
  projectId,
  upload,
  onChooseImage,
  onOpenImage,
  ...frame
}: ImageNodeViewProps) {
  const images = nodeImages(node);
  const uploading = upload?.uploading ?? false;
  const error = upload?.error ?? "";
  const title = node.title.trim() || "이미지";
  const gallery = images.length > 1;
  // 격자 칸 수는 실제 본문 크기(노드 좌표)로 고른다. 화면과 PNG 내보내기가 같은 계산을 쓴다.
  const layout = gallery
    ? galleryLayout(
        images.length,
        node.width - GALLERY_PADDING * 2,
        node.height - NODE_HEADER_HEIGHT - GALLERY_PADDING * 2,
        GALLERY_GAP,
      )
    : null;

  return (
    <NodeFrame {...frame} node={node}>
      <div
        className={`relative flex min-h-0 flex-1 items-center justify-center bg-paper select-none ${gallery ? "" : "p-2"} ${images.length ? "cursor-zoom-in" : ""}`}
        style={gallery ? { padding: GALLERY_PADDING } : undefined}
        title={images.length ? "더블클릭해서 크게 보기" : undefined}
        onDoubleClick={(event) => {
          if (!images.length || uploading) return;
          event.stopPropagation();
          // 더블클릭이 남긴 글자 선택을 지워 보기 창에 선택 표시가 번지지 않게 한다.
          window.getSelection()?.removeAllRanges();
          const cell =
            event.target instanceof Element
              ? event.target.closest<HTMLElement>("[data-photo-index]")
              : null;
          onOpenImage(node.id, Number(cell?.dataset.photoIndex ?? 0));
        }}
      >
        {images.length > 0 && !uploading && (
          <button
            type="button"
            onClick={() => onOpenImage(node.id)}
            aria-label={`${title} 크게 보기`}
            title="크게 보기"
            className="absolute top-2 right-2 z-10 hidden h-7 w-7 place-items-center rounded-md bg-white/90 text-bark-soft shadow-card group-focus-within/node:grid group-hover/node:grid hover:bg-white hover:text-bark focus-visible:grid focus-visible:outline-2 focus-visible:outline-moss-deep"
          >
            <ExpandIcon size={14} />
          </button>
        )}
        {layout ? (
          <div
            className="grid h-full w-full"
            style={{
              gap: GALLERY_GAP,
              gridTemplateColumns: `repeat(${layout.columns}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${layout.rows}, minmax(0, 1fr))`,
            }}
          >
            {images.map((image, index) => (
              <div
                key={`${image.id}-${index}`}
                data-photo-index={index}
                className="relative min-h-0 min-w-0 overflow-hidden rounded-md bg-mist"
              >
                <Photo
                  projectId={projectId}
                  image={image}
                  alt={image.caption || `${title} ${index + 1}`}
                  cover
                />
                {image.caption && <CaptionPill text={image.caption} />}
              </div>
            ))}
          </div>
        ) : images[0] ? (
          <div className="relative flex h-full min-h-0 w-full items-center justify-center">
            <Photo
              key={images[0].id}
              projectId={projectId}
              image={images[0]}
              alt={images[0].caption || title}
              cover={false}
            />
            {images[0].caption && <CaptionPill text={images[0].caption} />}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => onChooseImage(node.id)}
            disabled={uploading}
            aria-label="이미지 선택"
            title="이미지 선택 · 여러 장 · 끌어다 놓기 · Ctrl+V"
            className="grid h-14 w-14 place-items-center rounded-xl border border-dashed border-rule bg-white text-lichen hover:border-moss-deep hover:bg-moss-wash hover:text-moss-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep disabled:opacity-50"
          >
            <PlusIcon size={22} />
          </button>
        )}
        {uploading && (
          <div
            role="status"
            className="absolute inset-0 grid place-items-center bg-paper/85 text-sm text-bark-soft tabular-nums"
          >
            {upload && upload.total > 1
              ? `사진 올리는 중… ${upload.done}/${upload.total}`
              : "이미지 업로드 중…"}
          </div>
        )}
      </div>
      {error && (
        <p
          role="alert"
          className="shrink-0 bg-red-50 px-3 py-2 text-xs text-red-600"
        >
          {error}
        </p>
      )}
    </NodeFrame>
  );
}
