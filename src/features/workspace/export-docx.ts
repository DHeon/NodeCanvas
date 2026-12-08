import { strToU8, zipSync, type Zippable } from "fflate";
import {
  isEmptyItem,
  isLooseTodo,
  todoLabel,
  itemHeading,
  linkText,
  paragraphs,
  type OutlineItem,
  type OutlineSection,
} from "./export-outline";

/**
 * 제출용 Word 문서(.docx). 프로젝트 제목이 문서 제목, 하위 캔버스는 장·절(제목 수준),
 * 노드는 읽는 순서의 본문이다. 외부 프로그램 없이 OOXML을 직접 쓴다.
 */
export type DocxImage = { bytes: Uint8Array; width: number; height: number };

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";
const REL = "http://schemas.openxmlformats.org/package/2006/relationships";

/** A4(11906×16838 twip), 여백 1440 twip(2.54cm). 본문 폭을 EMU로(1 twip = 635 EMU). */
const PAGE = { width: 11906, height: 16838, margin: 1440 };
const TEXT_WIDTH_EMU = (PAGE.width - PAGE.margin * 2) * 635;
const MAX_IMAGE_HEIGHT_EMU = 8 * 914400;
const PX_EMU = 9525;
const MAX_HEADING = 6;
const FONT = "Malgun Gothic";

/** XML에 쓸 수 없는 제어 문자를 빼고 특수 문자를 바꾼다. */
function xml(value: string) {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const run = (text: string, props = "") =>
  `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ""}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
const paragraph = (content: string, style?: string, props = "") =>
  `<w:p>${style || props ? `<w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ""}${props}</w:pPr>` : ""}${content}</w:p>`;
/** 여러 줄은 한 문단 안에서 줄바꿈으로 잇는다. */
const lines = (values: string[], props = "") =>
  values
    .map(
      (value, index) => (index ? "<w:r><w:br/></w:r>" : "") + run(value, props),
    )
    .join("");

export function buildDocx(
  outline: OutlineSection,
  images: Map<string, DocxImage>,
): Uint8Array {
  const rels: string[] = [
    `<Relationship Id="rIdStyles" Type="${R}/styles" Target="styles.xml"/>`,
  ];
  const media = new Map<string, { rel: string; image: DocxImage }>();
  const files: Zippable = {};
  let drawingId = 0;
  let linkCount = 0;

  function picture(id: string) {
    const image = images.get(id);
    if (!image || image.width <= 0 || image.height <= 0) return null;
    let entry = media.get(id);
    if (!entry) {
      const index = media.size + 1;
      entry = { rel: `rIdImg${index}`, image };
      media.set(id, entry);
      files[`word/media/image-${index}.png`] = [image.bytes, { level: 0 }];
      rels.push(
        `<Relationship Id="${entry.rel}" Type="${R}/image" Target="media/image-${index}.png"/>`,
      );
    }
    let cx = image.width * PX_EMU;
    let cy = image.height * PX_EMU;
    const fit = Math.min(1, TEXT_WIDTH_EMU / cx, MAX_IMAGE_HEIGHT_EMU / cy);
    cx = Math.round(cx * fit);
    cy = Math.round(cy * fit);
    const n = ++drawingId;
    return paragraph(
      `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="그림 ${n}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="image-${n}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${entry.rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`,
      undefined,
      `<w:jc w:val="center"/>`,
    );
  }

  function hyperlink(url: string, label: string) {
    const rel = `rIdLink${++linkCount}`;
    rels.push(
      `<Relationship Id="${rel}" Type="${R}/hyperlink" Target="${xml(url)}" TargetMode="External"/>`,
    );
    return paragraph(
      `<w:hyperlink r:id="${rel}">${run(label, `<w:rStyle w:val="Hyperlink"/>`)}</w:hyperlink>`,
    );
  }

  function heading(text: string, level: number) {
    return paragraph(run(text), `Heading${Math.min(level, MAX_HEADING)}`);
  }

  function item(entry: OutlineItem, level: number): string[] {
    if (isEmptyItem(entry)) return [];
    const out: string[] = [];
    const mark = entry.todo ? (entry.todo.done ? "☑ " : "☐ ") : "";
    const title = itemHeading(entry);
    if (isLooseTodo(entry)) out.push(paragraph(run(mark + todoLabel(entry))));
    else if (title) out.push(heading(mark + title, level));
    else if (entry.todo) out.push(paragraph(run(`${mark}할 일`, "<w:b/>")));
    if (entry.date)
      out.push(
        paragraph(
          run(
            `날짜: ${entry.date}`,
            `<w:color w:val="5F6B58"/><w:sz w:val="20"/>`,
          ),
        ),
      );
    switch (entry.type) {
      case "text_node":
        for (const block of paragraphs(entry.text))
          out.push(paragraph(lines(block)));
        break;
      case "image_node":
        for (const image of entry.images) {
          const pic = picture(image.id);
          if (!pic) continue;
          out.push(pic);
          if (image.caption)
            out.push(
              paragraph(
                run(image.caption, `<w:i/><w:sz w:val="18"/>`),
                undefined,
                `<w:jc w:val="center"/>`,
              ),
            );
        }
        break;
      case "link_node":
        if (entry.url) out.push(hyperlink(entry.url, linkText(entry)));
        break;
      case "checklist_node":
        for (const check of entry.checklist)
          out.push(
            paragraph(
              run(`${check.done ? "☑" : "☐"} ${check.text}`),
              undefined,
              `<w:ind w:left="360"/>`,
            ),
          );
        break;
      case "canvas_node":
        if (entry.section) out.push(...section(entry.section, level + 1));
        break;
    }
    return out;
  }

  function section(value: OutlineSection, level: number): string[] {
    return value.items.flatMap((entry) => item(entry, level));
  }

  const body = [
    paragraph(run(outline.title), "Title"),
    ...section(outline, 1),
  ].join("");

  files["[Content_Types].xml"] = text(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`,
  );
  files["_rels/.rels"] = text(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  files["docProps/core.xml"] = text(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(outline.title)}</dc:title></cp:coreProperties>`,
  );
  files["word/document.xml"] = text(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}"><w:body>${body}<w:sectPr><w:pgSz w:w="${PAGE.width}" w:h="${PAGE.height}"/><w:pgMar w:top="${PAGE.margin}" w:right="${PAGE.margin}" w:bottom="${PAGE.margin}" w:left="${PAGE.margin}" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  );
  files["word/styles.xml"] = text(styles());
  files["word/_rels/document.xml.rels"] = text(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${REL}">${rels.join("")}</Relationships>`,
  );
  return zipSync(files);
}

const text = (value: string): [Uint8Array, { level: 6 }] => [
  strToU8(value),
  { level: 6 },
];

/** 본문·제목 스타일. 크기는 반 포인트 단위(22 = 11pt). */
function styles() {
  const fonts = `<w:rFonts w:ascii="${FONT}" w:hAnsi="${FONT}" w:eastAsia="${FONT}" w:cs="${FONT}"/>`;
  const headingSizes = [32, 28, 26, 24, 22, 22];
  const headings = headingSizes
    .map(
      (size, index) =>
        `<w:style w:type="paragraph" w:styleId="Heading${index + 1}"><w:name w:val="heading ${index + 1}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${index === 0 ? 360 : 240}" w:after="120"/><w:outlineLvl w:val="${index}"/></w:pPr><w:rPr><w:b/><w:color w:val="${index === 0 ? "30382D" : "46513D"}"/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`,
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr>${fonts}<w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="ko-KR" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="300" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="240"/></w:pPr><w:rPr><w:b/><w:color w:val="252C26"/><w:sz w:val="44"/><w:szCs w:val="44"/></w:rPr></w:style>${headings}<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="3F7D8C"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
}
