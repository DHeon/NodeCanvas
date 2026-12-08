import { strToU8, zipSync, type Zippable } from "fflate";
import {
  isEmptyItem,
  isLooseTodo,
  todoLabel,
  itemHeading,
  linkText,
  paragraphs,
  safeFileName,
  type OutlineItem,
  type OutlineSection,
} from "./export-outline";

/**
 * 노션 가져오기용 Markdown zip. 캔버스마다 페이지(.md) 하나, 하위 캔버스와 그 페이지의
 * 이미지는 페이지 이름과 같은 폴더에 둔다(노션이 내보내는 구조와 같다).
 */
export function buildMarkdownZip(
  outline: OutlineSection,
  images: Map<string, Uint8Array>,
): Uint8Array {
  const files: Zippable = {};
  writePage(outline, "", uniqueName(new Set(), outline.title), images, files);
  return zipSync(files);
}

function uniqueName(taken: Set<string>, title: string) {
  const base = safeFileName(title);
  let name = base;
  for (let index = 2; taken.has(name.toLowerCase()); index++)
    name = `${base} (${index})`;
  taken.add(name.toLowerCase());
  return name;
}

/** 경로의 각 부분을 주소 형식으로. 마크다운 링크 안에서 공백·괄호가 깨지지 않는다. */
const href = (path: string) =>
  path.split("/").map(encodeURIComponent).join("/");

function writePage(
  section: OutlineSection,
  dir: string,
  name: string,
  images: Map<string, Uint8Array>,
  files: Zippable,
) {
  const folder = `${dir}${name}/`;
  // 이 페이지 폴더 안의 하위 페이지·이미지 이름(대소문자만 다른 이름도 겹친다고 본다).
  const taken = new Set<string>();
  const imageFiles = new Map<string, string>();
  const blocks: string[] = [`# ${inline(section.title)}`];

  for (const item of section.items) {
    if (isEmptyItem(item)) continue;
    const heading = itemHeading(item);
    if (isLooseTodo(item))
      blocks.push(
        `- [${item.todo!.done ? "x" : " "}] ${inline(todoLabel(item))}`,
      );
    else if (heading) blocks.push(`## ${todoMark(item)}${inline(heading)}`);
    else if (item.todo) blocks.push(`## ${todoMark(item)}할 일`);

    switch (item.type) {
      case "text_node":
        for (const lines of paragraphs(item.text))
          blocks.push(lines.join("  \n"));
        break;
      case "image_node":
        // 사진 제목이 있으면 대체 글로 쓴다(pandoc은 이를 그림 설명으로 바꾼다).
        for (const image of item.images) {
          const bytes = images.get(image.id);
          if (!bytes) continue;
          let file = imageFiles.get(image.id);
          if (!file) {
            file = `${uniqueName(taken, `image-${imageFiles.size + 1}`)}.png`;
            imageFiles.set(image.id, file);
            files[`${folder}${file}`] = [bytes, { level: 0 }];
          }
          blocks.push(
            `![${inline(image.caption || item.title)}](${href(`${name}/${file}`)})`,
          );
        }
        break;
      case "link_node":
        if (item.url)
          blocks.push(
            `[${inline(linkText(item))}](${encodeURI(decodeSafe(item.url))})`,
          );
        break;
      case "checklist_node":
        if (item.checklist.length)
          blocks.push(
            item.checklist
              .map(
                (entry) =>
                  `- [${entry.done ? "x" : " "}] ${inline(entry.text)}`,
              )
              .join("\n"),
          );
        break;
      case "canvas_node": {
        if (!item.section) break;
        const child = uniqueName(taken, item.section.title);
        writePage(item.section, folder, child, images, files);
        blocks.push(
          `[${inline(item.section.title)}](${href(`${name}/${child}.md`)})`,
        );
        break;
      }
    }
    const meta = metaLine(item);
    if (meta) blocks.push(meta);
  }

  files[`${dir}${name}.md`] = [
    strToU8(`${blocks.join("\n\n")}\n`),
    { level: 6 },
  ];
}

function todoMark(item: OutlineItem) {
  return item.todo ? (item.todo.done ? "☑ " : "☐ ") : "";
}

function metaLine(item: OutlineItem) {
  const parts: string[] = [];
  if (item.date) parts.push(`날짜: ${item.date}`);
  if (item.tags.length)
    parts.push(
      `태그: ${item.tags.map((tag) => `#${tag.replace(/\s+/g, "_")}`).join(" ")}`,
    );
  if (item.group) parts.push(`그룹: ${inline(item.group)}`);
  // 체크리스트는 이어진 할 일을 목록으로 이미 보여 준다.
  if (item.connected.length && item.type !== "checklist_node")
    parts.push(`연결: ${item.connected.map(inline).join(", ")}`);
  return parts.join(" · ");
}

/** 한 줄 글(제목·이름)에서 줄바꿈을 없애고, 링크·이미지 문법을 깨는 괄호를 이스케이프. */
function inline(value: string) {
  return value
    .replace(/\s*\n\s*/g, " ")
    .replace(/([\\[\]])/g, "\\$1")
    .trim();
}

/** 이미 인코딩된 주소를 두 번 인코딩하지 않게 한 번 푼다. */
function decodeSafe(url: string) {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}
