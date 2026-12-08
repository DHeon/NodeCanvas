import { buildChecklist } from "./checklist";
import { connectionColor } from "./connection-colors";
import { getConnectionPoint, getStyledConnectionPath } from "./connections";
import { strokePath } from "./drawing";
import { canvasBlob } from "./export-images";
import {
  contentBounds,
  exportScale,
  textFitsBox,
  wrapText,
} from "./export-png-layout";
import { visibleGroups } from "./groups";
import {
  GALLERY_GAP,
  GALLERY_PADDING,
  galleryLayout,
  nodeImages,
} from "./image-gallery";
import { linkHostLabel, parseYouTube } from "./link-embed";
import { formatNodeDate } from "./node-date";
import {
  fitTextSize,
  lineHeightFor,
  resolveTextStyle,
  type TextFont,
} from "./text-style";
import type { TagDefinition, WorkspaceDocument, WorkspaceNode } from "./types";
import { canvasNodeTitle, nodeTypeLabel } from "./workspace-tree";

/**
 * 지금 캔버스 하나를 PNG로 그린다. 화면의 노드 모양을 캔버스 2D로 다시 그린다
 * (DOM을 찍으면 유튜브·외부 미리보기 그림 때문에 캔버스를 읽을 수 없게 된다).
 * 캔버스 노드는 카드 모습 그대로, 안쪽은 그리지 않는다.
 */

const C = {
  field: "#f0f2e9",
  paper: "#f8f9f4",
  white: "#ffffff",
  head: "#fdfefb",
  rule: "#d9ded1",
  ruleSoft: "#e9ece2",
  bark: "#252c26",
  barkSoft: "#46513d",
  lichen: "#697164",
  moss: "#97a87b",
  mossDeep: "#7a8f52",
  mossWash: "#ecf1df",
  mist: "#eef0e8",
  mistDeep: "#e6e9de",
  sageDot: "#c5ccb6",
  sageHover: "#a1ad8c",
};
const HEADER = 48;
const GRID_STEP = 24;
type Fonts = Record<TextFont, string>;

/** 화면에 쓰는 글꼴 이름(next/font가 붙인 이름 포함)을 그대로 읽어 온다. */
async function resolveFonts(): Promise<Fonts> {
  await document.fonts.ready;
  const classes = {
    sans: "font-sans",
    serif: "font-serif",
    hand: "font-hand",
    mono: "font-code",
  } as const;
  const probe = document.createElement("span");
  probe.style.position = "absolute";
  probe.style.visibility = "hidden";
  document.body.append(probe);
  const fonts = {} as Fonts;
  for (const [key, className] of Object.entries(classes) as [
    TextFont,
    string,
  ][]) {
    probe.className = className;
    fonts[key] = getComputedStyle(probe).fontFamily || "sans-serif";
  }
  probe.remove();
  return fonts;
}

export async function renderCanvasPng(input: {
  document: WorkspaceDocument;
  tags: TagDefinition[];
  bitmaps: Map<string, ImageBitmap>;
}): Promise<Blob | null> {
  const { document: canvasDoc } = input;
  const bounds = contentBounds(canvasDoc);
  if (!bounds) return null;
  const fonts = await resolveFonts();
  const scale = exportScale(bounds);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bounds.width * scale));
  canvas.height = Math.max(1, Math.round(bounds.height * scale));
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  ctx.translate(-bounds.x, -bounds.y);
  ctx.textBaseline = "middle";

  // 바탕과 점 배경
  ctx.fillStyle = C.field;
  ctx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
  if (!canvasDoc.canvas.infinite) {
    ctx.save();
    ctx.shadowColor = "rgba(37,44,38,0.08)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 2;
    ctx.fillRect(0, 0, canvasDoc.canvas.width, canvasDoc.canvas.height);
    ctx.restore();
  }
  if (canvasDoc.canvas.grid !== false) {
    ctx.fillStyle = C.sageDot;
    const startX = Math.floor(bounds.x / GRID_STEP) * GRID_STEP;
    const startY = Math.floor(bounds.y / GRID_STEP) * GRID_STEP;
    for (let y = startY; y < bounds.y + bounds.height; y += GRID_STEP)
      for (let x = startX; x < bounds.x + bounds.width; x += GRID_STEP) {
        ctx.beginPath();
        ctx.arc(x, y, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
  }

  // 화면과 같은 순서: 펜 그림 → 그룹 → 연결선 → 노드
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const stroke of canvasDoc.drawing?.strokes ?? []) {
    ctx.strokeStyle = connectionColor(stroke.color).value;
    ctx.lineWidth = stroke.width;
    ctx.stroke(new Path2D(strokePath(stroke.points)));
  }

  for (const { group, bounds: area } of visibleGroups(canvasDoc)) {
    roundRect(ctx, area.x, area.y, area.width, area.height, 16);
    ctx.fillStyle = "rgba(151,168,123,0.1)";
    ctx.fill();
    ctx.strokeStyle = "rgba(151,168,123,0.4)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = `500 13px ${fonts.sans}`;
    const label = fit(ctx, group.title, Math.max(80, area.width - 28) - 24);
    const tabWidth = ctx.measureText(label).width + 24;
    const tabX = area.x + 14;
    const tabY = area.y - 29;
    ctx.beginPath();
    ctx.roundRect(tabX, tabY, tabWidth, 30, [8, 8, 0, 0]);
    ctx.fillStyle = C.mossWash;
    ctx.fill();
    ctx.strokeStyle = "rgba(151,168,123,0.4)";
    ctx.stroke();
    ctx.fillStyle = C.barkSoft;
    ctx.fillText(label, tabX + 12, tabY + 15);
  }

  const byId = new Map(canvasDoc.nodes.map((node) => [node.id, node]));
  for (const connection of canvasDoc.connections) {
    const source = byId.get(connection.source.nodeId);
    const target = byId.get(connection.target.nodeId);
    if (!source || !target) continue;
    ctx.strokeStyle = connectionColor(connection.color).value;
    ctx.lineWidth = 2;
    ctx.stroke(
      new Path2D(
        getStyledConnectionPath(
          canvasDoc.canvas.lineStyle,
          getConnectionPoint(source, connection.source.side),
          getConnectionPoint(target, connection.target.side),
          connection.source.side,
          connection.target.side,
        ),
      ),
    );
  }

  const tagsById = new Map(input.tags.map((tag) => [tag.id, tag]));
  for (const node of canvasDoc.nodes)
    drawNode(ctx, node, canvasDoc, fonts, input.bitmaps, tagsById);

  return canvasBlob(canvas);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

type Box = { x: number; y: number; width: number; height: number };

/** 칸을 빈틈없이 채우도록 가운데를 잘라 그린다(object-fit: cover). */
function drawCover(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  cell: Box,
) {
  const scale = Math.max(
    cell.width / bitmap.width,
    cell.height / bitmap.height,
  );
  const sw = cell.width / scale;
  const sh = cell.height / scale;
  ctx.drawImage(
    bitmap,
    (bitmap.width - sw) / 2,
    (bitmap.height - sh) / 2,
    sw,
    sh,
    cell.x,
    cell.y,
    cell.width,
    cell.height,
  );
}

/** 사진 왼쪽 아래의 흰 알약 제목. 화면의 image-node-view와 같은 모양. */
function drawCaption(
  ctx: CanvasRenderingContext2D,
  fonts: Fonts,
  text: string,
  area: Box,
) {
  const inset = 8;
  const height = 24;
  ctx.save();
  ctx.font = `500 12px ${fonts.sans}`;
  ctx.textBaseline = "middle";
  const label = fit(ctx, text, Math.max(0, area.width - inset * 2 - 20));
  const width = ctx.measureText(label).width + 20;
  const top = area.y + area.height - inset - height;
  roundRect(ctx, area.x + inset, top, width, height, height / 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
  ctx.fill();
  ctx.fillStyle = C.bark;
  ctx.fillText(label, area.x + inset + 10, top + height / 2);
  ctx.restore();
}

/** 폭을 넘으면 말줄임표로 자른다. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let value = text;
  while (value && ctx.measureText(`${value}…`).width > maxWidth)
    value = value.slice(0, -1);
  return `${value}…`;
}

/** 줄을 나눠 그리고, 넘치는 마지막 줄은 말줄임표로 끝낸다. */
function drawLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  box: { x: number; y: number; width: number; height: number },
  lineHeight: number,
  align: CanvasTextAlign = "left",
  maxLines = Infinity,
) {
  const all = wrapText(
    text,
    box.width,
    (value) => ctx.measureText(value).width,
  );
  const count = Math.min(
    maxLines,
    Math.floor(box.height / lineHeight),
    all.length,
  );
  const x =
    align === "center"
      ? box.x + box.width / 2
      : align === "right"
        ? box.x + box.width
        : box.x;
  ctx.textAlign = align;
  for (let i = 0; i < count; i++) {
    const last = i === count - 1 && count < all.length;
    ctx.fillText(
      last ? fit(ctx, `${all[i]}…`, box.width) : all[i],
      x,
      box.y + lineHeight * i + lineHeight / 2,
    );
  }
  ctx.textAlign = "left";
  return count * lineHeight;
}

function drawCheck(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + size * 0.22, y + size * 0.53);
  ctx.lineTo(x + size * 0.41, y + size * 0.72);
  ctx.lineTo(x + size * 0.78, y + size * 0.3);
  ctx.stroke();
}

function drawNode(
  ctx: CanvasRenderingContext2D,
  node: WorkspaceNode,
  canvasDoc: WorkspaceDocument,
  fonts: Fonts,
  bitmaps: Map<string, ImageBitmap>,
  tags: Map<string, TagDefinition>,
) {
  const { x, y } = node.position;
  const { width, height } = node;
  // 카드와 그림자
  ctx.save();
  ctx.shadowColor = "rgba(37,44,38,0.08)";
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  roundRect(ctx, x, y, width, height, 12);
  ctx.fillStyle = C.white;
  ctx.fill();
  ctx.restore();

  ctx.save();
  roundRect(ctx, x, y, width, height, 12);
  ctx.clip();

  // 제목 바
  ctx.fillStyle = C.head;
  ctx.fillRect(x, y, width, HEADER);
  ctx.fillStyle = C.ruleSoft;
  ctx.fillRect(x, y + HEADER - 1, width, 1);
  const todo = node.role?.kind === "todo" ? node.role : null;
  let titleX = x + 16;
  if (todo) {
    ctx.beginPath();
    ctx.arc(x + 25, y + HEADER / 2, 8.25, 0, Math.PI * 2);
    ctx.lineWidth = 1.5;
    if (todo.done) {
      ctx.fillStyle = C.mossDeep;
      ctx.fill();
      ctx.strokeStyle = C.white;
      ctx.lineWidth = 2;
      drawCheck(ctx, x + 19, y + HEADER / 2 - 6, 12);
    } else {
      ctx.strokeStyle = C.sageHover;
      ctx.stroke();
    }
    titleX += 26;
  }
  const nodeTags = (node.tags ?? []).flatMap((id) => tags.get(id) ?? []);
  let tagsWidth = 0;
  if (nodeTags.length) {
    const shown = nodeTags.slice(0, 3);
    const extra = nodeTags.length - shown.length;
    ctx.font = `12px ${fonts.sans}`;
    const extraLabel = extra > 0 ? `+${extra}` : "";
    tagsWidth =
      shown.length * 12 +
      (extraLabel ? ctx.measureText(extraLabel).width + 4 : 0) +
      8;
    let dotX = x + width - 16 - tagsWidth + 8;
    for (const tag of shown) {
      ctx.beginPath();
      ctx.arc(dotX + 4, y + HEADER / 2, 4, 0, Math.PI * 2);
      ctx.fillStyle = connectionColor(tag.color).value;
      ctx.fill();
      dotX += 12;
    }
    if (extraLabel) {
      ctx.fillStyle = C.lichen;
      ctx.fillText(extraLabel, dotX + 2, y + HEADER / 2);
    }
  }
  // 날짜는 화면처럼 태그 점 왼쪽에 작게 쓴다.
  let dateWidth = 0;
  if (node.date) {
    const dateLabel = formatNodeDate(node.date);
    ctx.font = `12px ${fonts.sans}`;
    dateWidth = ctx.measureText(dateLabel).width + 8;
    ctx.fillStyle = C.lichen;
    ctx.fillText(
      dateLabel,
      x + width - 16 - tagsWidth - dateWidth + 8,
      y + HEADER / 2,
    );
  }
  const placeholder =
    node.type === "text_node" ? "제목" : nodeTypeLabel[node.type];
  const title =
    node.type === "canvas_node" ? canvasNodeTitle(node) : node.title.trim();
  ctx.font = `500 14px ${fonts.sans}`;
  ctx.fillStyle = title && !todo?.done ? C.bark : C.lichen;
  const titleText = fit(
    ctx,
    title || placeholder,
    x + width - 16 - tagsWidth - dateWidth - titleX,
  );
  ctx.fillText(titleText, titleX, y + HEADER / 2);
  if (todo?.done) {
    const lineWidth = ctx.measureText(titleText).width;
    ctx.fillRect(titleX, y + HEADER / 2, lineWidth, 1);
  }

  // 본문
  const body = { x, y: y + HEADER, width, height: height - HEADER };
  ctx.beginPath();
  ctx.rect(body.x, body.y, body.width, body.height);
  ctx.clip();
  switch (node.type) {
    case "text_node": {
      const style = resolveTextStyle(node.textStyle);
      const box = {
        x: x + 16,
        y: body.y + 16,
        width: width - 32,
        height: body.height - 32,
      };
      const fontAt = (px: number) =>
        `${style.bold ? 600 : 400} ${px}px ${fonts[style.font.key]}`;
      // 자동 크기는 화면처럼 본문 칸에 넘치지 않는 가장 큰 크기로 맞춘다.
      const size =
        style.size.auto && node.text.trim()
          ? fitTextSize((px) => {
              ctx.font = fontAt(px);
              return textFitsBox(
                node.text,
                box,
                lineHeightFor(px),
                (value) => ctx.measureText(value).width,
              );
            })
          : style.size.px;
      ctx.font = fontAt(size);
      ctx.fillStyle = node.text ? style.color.value : C.lichen;
      drawLines(
        ctx,
        node.text || "내용을 입력하세요",
        box,
        lineHeightFor(size),
        style.align.key,
      );
      break;
    }
    case "image_node": {
      ctx.fillStyle = C.paper;
      ctx.fillRect(body.x, body.y, body.width, body.height);
      const images = nodeImages(node);
      const bitmap = node.image && bitmaps.get(node.image.id);
      if (images.length > 1) {
        const area = {
          x: x + GALLERY_PADDING,
          y: body.y + GALLERY_PADDING,
          width: width - GALLERY_PADDING * 2,
          height: body.height - GALLERY_PADDING * 2,
        };
        const { cells } = galleryLayout(
          images.length,
          area.width,
          area.height,
          GALLERY_GAP,
        );
        images.forEach((image, index) => {
          const cell = {
            ...cells[index],
            x: area.x + cells[index].x,
            y: area.y + cells[index].y,
          };
          ctx.save();
          roundRect(ctx, cell.x, cell.y, cell.width, cell.height, 6);
          ctx.clip();
          const picture = bitmaps.get(image.id);
          if (picture) drawCover(ctx, picture, cell);
          else {
            ctx.fillStyle = C.mist;
            ctx.fillRect(cell.x, cell.y, cell.width, cell.height);
          }
          ctx.restore();
          if (image.caption) drawCaption(ctx, fonts, image.caption, cell);
        });
      } else if (bitmap) {
        const room = { w: width - 16, h: body.height - 16 };
        const ratio = Math.min(room.w / bitmap.width, room.h / bitmap.height);
        const w = bitmap.width * ratio;
        const h = bitmap.height * ratio;
        const left = x + (width - w) / 2;
        const top = body.y + (body.height - h) / 2;
        ctx.drawImage(bitmap, left, top, w, h);
        if (node.image?.caption)
          drawCaption(ctx, fonts, node.image.caption, {
            x: left,
            y: top,
            width: w,
            height: h,
          });
      } else {
        const cx = x + width / 2;
        const cy = body.y + body.height / 2;
        roundRect(ctx, cx - 28, cy - 28, 56, 56, 12);
        ctx.fillStyle = C.white;
        ctx.fill();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = C.rule;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = C.lichen;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx - 8, cy);
        ctx.lineTo(cx + 8, cy);
        ctx.moveTo(cx, cy - 8);
        ctx.lineTo(cx, cy + 8);
        ctx.stroke();
      }
      break;
    }
    case "link_node": {
      if (!node.url) {
        ctx.fillStyle = C.paper;
        ctx.fillRect(body.x, body.y, body.width, body.height);
        roundRect(
          ctx,
          x + 16,
          body.y + body.height / 2 - 18,
          width - 32,
          36,
          8,
        );
        ctx.fillStyle = C.white;
        ctx.fill();
        ctx.strokeStyle = C.rule;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.font = `14px ${fonts.sans}`;
        ctx.fillStyle = C.lichen;
        ctx.fillText("https://", x + 26, body.y + body.height / 2);
      } else if (parseYouTube(node.url)) {
        ctx.fillStyle = C.bark;
        ctx.fillRect(body.x, body.y, body.width, body.height);
        const cx = x + width / 2;
        const cy = body.y + body.height / 2;
        roundRect(ctx, cx - 24, cy - 17, 48, 34, 9);
        ctx.fillStyle = "#e62117";
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(cx - 6, cy - 8);
        ctx.lineTo(cx + 9, cy);
        ctx.lineTo(cx - 6, cy + 8);
        ctx.closePath();
        ctx.fillStyle = C.white;
        ctx.fill();
      } else {
        const preview = node.preview;
        const inner = { x: x + 16, width: width - 32 };
        let top = body.y + 16;
        ctx.font = `12px ${fonts.sans}`;
        ctx.fillStyle = C.lichen;
        ctx.fillText(
          fit(ctx, preview?.siteName || linkHostLabel(node.url), inner.width),
          inner.x,
          top + 8,
        );
        top += 22;
        ctx.font = `500 14px ${fonts.sans}`;
        ctx.fillStyle = C.bark;
        top +=
          drawLines(
            ctx,
            preview?.title || node.url,
            { ...inner, y: top, height: 48 },
            24,
            "left",
            2,
          ) + 4;
        if (preview?.description) {
          ctx.font = `12px ${fonts.sans}`;
          ctx.fillStyle = C.barkSoft;
          drawLines(
            ctx,
            preview.description,
            { ...inner, y: top, height: 60 },
            20,
            "left",
            3,
          );
        }
      }
      break;
    }
    case "canvas_node": {
      const count = node.document.nodes.length;
      const cy = body.y + body.height / 2;
      ctx.font = `12px ${fonts.sans}`;
      ctx.fillStyle = C.lichen;
      ctx.fillText(count > 0 ? `노드 ${count}개` : "비어 있음", x + 12, cy);
      ctx.font = `500 12px ${fonts.sans}`;
      const label = "열기 ↗";
      const pill = ctx.measureText(label).width + 24;
      roundRect(ctx, x + width - 12 - pill, cy - 16, pill, 32, 8);
      ctx.fillStyle = C.mist;
      ctx.fill();
      ctx.fillStyle = C.barkSoft;
      ctx.fillText(label, x + width - 12 - pill + 12, cy);
      break;
    }
    case "checklist_node": {
      const view = buildChecklist(canvasDoc, node.id);
      const inner = { x: x + 16, width: width - 32 };
      let top = body.y + 14;
      ctx.font = `12px ${fonts.sans}`;
      ctx.fillStyle = C.lichen;
      if (view.total === 0) {
        drawLines(
          ctx,
          "항목을 추가하거나 할 일 노드를 연결해 보세요.",
          { ...inner, y: top, height: body.height - 28 },
          20,
        );
        break;
      }
      ctx.fillText(`${view.done} / ${view.total} 완료`, inner.x, top + 8);
      ctx.textAlign = "right";
      ctx.fillText(
        `${Math.round((view.done / view.total) * 100)}%`,
        inner.x + inner.width,
        top + 8,
      );
      ctx.textAlign = "left";
      top += 22;
      roundRect(ctx, inner.x, top, inner.width, 6, 3);
      ctx.fillStyle = C.mistDeep;
      ctx.fill();
      if (view.done) {
        roundRect(
          ctx,
          inner.x,
          top,
          (inner.width * view.done) / view.total,
          6,
          3,
        );
        ctx.fillStyle = C.mossDeep;
        ctx.fill();
      }
      top += 18;
      ctx.font = `14px ${fonts.sans}`;
      for (const entry of view.entries) {
        if (top + 28 > body.y + body.height) break;
        const done = entry.kind === "node" ? entry.done : entry.item.done;
        const label =
          entry.kind === "node"
            ? entry.node.title.trim() ||
              `제목 없는 ${nodeTypeLabel[entry.node.type]} 노드`
            : entry.item.text;
        const cy = top + 14;
        roundRect(ctx, inner.x, cy - 7, 14, 14, 3);
        if (done) {
          ctx.fillStyle = C.mossDeep;
          ctx.fill();
          ctx.strokeStyle = C.white;
          ctx.lineWidth = 1.8;
          drawCheck(ctx, inner.x, cy - 7, 14);
        } else {
          ctx.strokeStyle = C.sageHover;
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }
        ctx.fillStyle = done ? C.lichen : C.bark;
        const text = fit(ctx, label, inner.width - 22);
        ctx.fillText(text, inner.x + 22, cy);
        if (done)
          ctx.fillRect(inner.x + 22, cy, ctx.measureText(text).width, 1);
        top += 28;
      }
      break;
    }
  }
  ctx.restore();

  // 테두리는 맨 위에
  roundRect(ctx, x + 0.5, y + 0.5, width - 1, height - 1, 12);
  ctx.strokeStyle = C.rule;
  ctx.lineWidth = 1;
  ctx.stroke();
}
