"use client";

import { useRef } from "react";
import { buildDocx, type DocxImage } from "./export-docx";
import { bitmapToPng, downloadBlob, fetchImageBitmaps } from "./export-images";
import { buildMarkdownZip } from "./export-markdown";
import { buildOutline, safeFileName } from "./export-outline";
import { renderCanvasPng } from "./export-png";
import { nodeImages } from "./image-gallery";
import {
  archiveFileName,
  buildArchive,
  referencedImageIds,
} from "./project-archive";
import type { CanvasNode, WorkspaceDocument } from "./types";
import type { ExportKind } from "./workspace-menu";
import { canvasNodeTitle } from "./workspace-tree";

type WorkspaceExportOptions = {
  projectId: string;
  projectTitle: string;
  /** 프로젝트 전체(저장 전 편집 포함). */
  document: WorkspaceDocument;
  /** 지금 열린 캔버스. PNG는 이것만 그린다. */
  canvas: WorkspaceDocument;
  /** 지금 열린 하위 캔버스 노드. 맨 위 캔버스면 undefined. */
  currentCanvas: CanvasNode | undefined;
  onNotice: (message: string) => void;
};

const imageFailure =
  "이미지를 받아오지 못해 내보내지 않았어요. 잠시 후 다시 해 주세요.";

/** 파일 메뉴의 내보내기와 충돌 때의 JSON 내려받기. */
export function useWorkspaceExport({
  projectId,
  projectTitle,
  document: rootDocument,
  canvas,
  currentCanvas,
  onNotice,
}: WorkspaceExportOptions) {
  const exportingRef = useRef(false);

  /** 저장이 충돌했을 때 지금 화면의 문서를 JSON으로 내려받는다. */
  function exportDocument() {
    const blob = new Blob([JSON.stringify(rootDocument, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `${projectTitle.replace(/[\\/:*?"<>|]+/g, "_") || "nono"}.nono.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  /** 프로젝트 전체(저장 전 편집·이미지 포함)를 .nono 파일로 내려받는다. */
  async function exportArchive() {
    const document = rootDocument;
    const images = new Map<string, Uint8Array>();
    try {
      for (const id of referencedImageIds(document)) {
        const response = await fetch(`/api/projects/${projectId}/images/${id}`);
        if (!response.ok) throw new Error(String(response.status));
        images.set(id, new Uint8Array(await response.arrayBuffer()));
      }
    } catch {
      // 이미지가 빠진 백업을 조용히 만들지 않는다.
      onNotice(imageFailure);
      return;
    }
    const bytes = buildArchive({
      title: projectTitle,
      document,
      images,
      exportedAt: new Date().toISOString(),
    });
    const url = URL.createObjectURL(
      new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/zip" }),
    );
    const link = window.document.createElement("a");
    link.href = url;
    link.download = archiveFileName(projectTitle);
    link.click();
    URL.revokeObjectURL(url);
  }

  /** 파일 메뉴의 내보내기. .nono는 백업, 나머지는 보여 주거나 옮기는 용도. */
  async function exportAs(kind: ExportKind) {
    if (kind === "nono") return exportArchive();
    if (exportingRef.current) return;
    exportingRef.current = true;
    try {
      if (kind === "png") await exportPng();
      else await exportReadable(kind);
    } finally {
      exportingRef.current = false;
    }
  }

  /** 지금 열린 캔버스 하나를 PNG로. 하위 캔버스는 카드 모습 그대로. */
  async function exportPng() {
    const canvasDoc = canvas;
    const ids = [
      ...new Set(
        canvasDoc.nodes.flatMap((node) =>
          node.type === "image_node"
            ? nodeImages(node).map((image) => image.id)
            : [],
        ),
      ),
    ];
    let bitmaps: Map<string, ImageBitmap>;
    try {
      bitmaps = await fetchImageBitmaps(projectId, ids);
    } catch {
      onNotice(imageFailure);
      return;
    }
    let blob: Blob | null;
    try {
      blob = await renderCanvasPng({
        document: canvasDoc,
        tags: rootDocument.tags ?? [],
        bitmaps,
      });
    } catch {
      onNotice("PNG를 만들지 못했어요. 다시 해 주세요.");
      return;
    } finally {
      for (const bitmap of bitmaps.values()) bitmap.close();
    }
    if (!blob) {
      onNotice("이 캔버스에는 내보낼 내용이 없어요.");
      return;
    }
    const name = currentCanvas
      ? `${projectTitle.trim() || "nono"} - ${canvasNodeTitle(currentCanvas)}`
      : projectTitle;
    downloadBlob(blob, `${safeFileName(name, "nono")}.png`);
  }

  /** 프로젝트 전체를 노션용 Markdown zip 또는 제출용 docx로. */
  async function exportReadable(kind: "markdown" | "docx") {
    const document = rootDocument;
    const pngs = new Map<string, DocxImage>();
    try {
      const bitmaps = await fetchImageBitmaps(
        projectId,
        referencedImageIds(document),
      );
      for (const [id, bitmap] of bitmaps) {
        pngs.set(id, {
          bytes: await bitmapToPng(bitmap),
          width: bitmap.width,
          height: bitmap.height,
        });
        bitmap.close();
      }
    } catch {
      onNotice(imageFailure);
      return;
    }
    const outline = buildOutline(document, projectTitle);
    const name = safeFileName(projectTitle, "nono");
    if (kind === "markdown") {
      const bytes = buildMarkdownZip(
        outline,
        new Map([...pngs].map(([id, image]) => [id, image.bytes])),
      );
      downloadBlob(
        new Blob([bytes as Uint8Array<ArrayBuffer>], {
          type: "application/zip",
        }),
        `${name}.zip`,
      );
    } else {
      const bytes = buildDocx(outline, pngs);
      downloadBlob(
        new Blob([bytes as Uint8Array<ArrayBuffer>], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
        `${name}.docx`,
      );
    }
  }

  return { exportAs, exportDocument };
}
