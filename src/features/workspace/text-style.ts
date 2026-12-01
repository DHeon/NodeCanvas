// 텍스트 노드 하나의 글 전체에 적용하는 스타일. 값은 이름으로 저장하고,
// 기본값은 저장하지 않아 이전 문서와 같은 모양을 유지한다.
export const TEXT_FONTS = [
  { key: "sans", label: "기본", className: "font-sans" },
  { key: "serif", label: "명조", className: "font-serif" },
  { key: "hand", label: "손글씨", className: "font-hand" },
  { key: "mono", label: "고정폭", className: "font-code" },
] as const;

/** 글자 크기(px) 범위. 직접 입력한 값은 이 안으로 맞춘다. */
export const MIN_TEXT_SIZE = 8;
export const MAX_TEXT_SIZE = 200;
/** 크기 목록에 보이는 값. 맨 위에는 "자동"이 붙는다. */
export const TEXT_SIZE_PRESETS = [
  10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 64, 72, 96,
] as const;
/** 이전 문서가 저장한 이름 크기. 같은 px로 읽는다. */
export const LEGACY_TEXT_SIZES = { sm: 13, md: 14, lg: 18, xl: 24 } as const;
export const LEGACY_TEXT_SIZE_KEYS = Object.keys(LEGACY_TEXT_SIZES) as [
  keyof typeof LEGACY_TEXT_SIZES,
  ...(keyof typeof LEGACY_TEXT_SIZES)[],
];

export const TEXT_ALIGNS = [
  { key: "left", label: "왼쪽 정렬", className: "text-left" },
  { key: "center", label: "가운데 정렬", className: "text-center" },
  { key: "right", label: "오른쪽 정렬", className: "text-right" },
] as const;

// 흰 노드 위 본문 대비 4.5:1 이상이 되도록 연결선 팔레트보다 한 단계 어둡다.
export const TEXT_COLORS = [
  { key: "bark", label: "기본", value: "#252c26" },
  { key: "moss", label: "이끼색", value: "#4f6234" },
  { key: "teal", label: "청록", value: "#2e6270" },
  { key: "indigo", label: "남색", value: "#44559a" },
  { key: "violet", label: "보라", value: "#6f4b8c" },
  { key: "rose", label: "장미", value: "#a23d63" },
  { key: "rust", label: "주황", value: "#9e522f" },
  { key: "ochre", label: "황토", value: "#7a5d1c" },
] as const;

type Keys<T extends readonly { key: string }[]> = T[number]["key"];
export type TextFont = Keys<typeof TEXT_FONTS>;
/** px 정수, 노드에 맞추는 "auto", 또는 이전 문서의 이름 크기. */
export type TextSize = number | "auto" | keyof typeof LEGACY_TEXT_SIZES;
export type TextAlign = Keys<typeof TEXT_ALIGNS>;
export type TextColor = Keys<typeof TEXT_COLORS>;

export type TextStyle = {
  font?: TextFont;
  size?: TextSize;
  bold?: boolean;
  align?: TextAlign;
  color?: TextColor;
};

export const DEFAULT_TEXT_STYLE = {
  font: "sans",
  size: 14,
  bold: false,
  align: "left",
  color: "bark",
} as const satisfies Required<TextStyle>;

const keysOf = <T extends readonly { key: string }[]>(items: T) =>
  items.map((item) => item.key) as [Keys<T>, ...Keys<T>[]];
export const TEXT_FONT_KEYS = keysOf(TEXT_FONTS);
export const TEXT_ALIGN_KEYS = keysOf(TEXT_ALIGNS);
export const TEXT_COLOR_KEYS = keysOf(TEXT_COLORS);

function find<T extends readonly { key: string }[]>(
  items: T,
  key: string | undefined,
  fallback: string,
): T[number] {
  return (
    items.find((item) => item.key === key) ??
    items.find((item) => item.key === fallback)!
  );
}

/** 저장된 스타일(일부만 있을 수 있음)을 화면에 쓸 클래스·색으로 바꾼다. */
export function resolveTextStyle(style: TextStyle | undefined) {
  return {
    font: find(TEXT_FONTS, style?.font, DEFAULT_TEXT_STYLE.font),
    size: resolveTextSize(style?.size),
    align: find(TEXT_ALIGNS, style?.align, DEFAULT_TEXT_STYLE.align),
    color: find(TEXT_COLORS, style?.color, DEFAULT_TEXT_STYLE.color),
    bold: style?.bold ?? DEFAULT_TEXT_STYLE.bold,
  };
}

/** 패치를 적용하고 기본값과 같은 항목은 지운다. 모두 기본이면 undefined. */
export function mergeTextStyle(
  current: TextStyle | undefined,
  patch: TextStyle,
): TextStyle | undefined {
  const next: TextStyle = { ...current, ...patch };
  for (const key of Object.keys(next) as (keyof TextStyle)[])
    if (next[key] === undefined || next[key] === DEFAULT_TEXT_STYLE[key])
      delete next[key];
  if (next.size === "md") delete next.size;
  return Object.keys(next).length ? next : undefined;
}

/** 저장된 크기를 그릴 px로. 자동이면 auto와 함께 기본 px(맞추기 전 값)를 준다. */
function resolveTextSize(size: TextSize | undefined): {
  auto: boolean;
  px: number;
} {
  if (size === "auto") return { auto: true, px: DEFAULT_TEXT_STYLE.size };
  if (typeof size === "number") return { auto: false, px: size };
  if (size) return { auto: false, px: LEGACY_TEXT_SIZES[size] };
  return { auto: false, px: DEFAULT_TEXT_STYLE.size };
}

/** 이전 이름 크기의 줄 간격은 그대로 두고, 나머지는 글자가 클수록 비율을 줄인다. */
const LEGACY_LINE_HEIGHTS: Record<number, number> = {
  13: 20,
  14: 24,
  18: 28,
  24: 32,
};
export function lineHeightFor(px: number): number {
  const legacy = LEGACY_LINE_HEIGHTS[px];
  if (legacy) return legacy;
  const ratio = px <= 14 ? 1.65 : px <= 20 ? 1.55 : px <= 32 ? 1.35 : 1.22;
  return Math.round(px * ratio);
}

/** 크기 칸에 직접 쓴 글을 읽는다. 숫자는 정수로 반올림해 범위 안으로, 읽을 수 없으면 null. */
export function parseTextSize(input: string): number | "auto" | null {
  const value = input.trim().toLowerCase();
  if (value === "자동" || value === "auto") return "auto";
  const match = /^(\d+(?:\.\d+)?)\s*(?:px)?$/.exec(value);
  if (!match) return null;
  return Math.min(
    MAX_TEXT_SIZE,
    Math.max(MIN_TEXT_SIZE, Math.round(Number(match[1]))),
  );
}

/** 칸에 들어가는(fits) 가장 큰 정수 크기를 이분 탐색으로 찾는다. 하나도 안 들어가면 최솟값. */
export function fitTextSize(
  fits: (px: number) => boolean,
  min = MIN_TEXT_SIZE,
  max = MAX_TEXT_SIZE,
): number {
  let low = min;
  let high = max;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (fits(middle)) low = middle;
    else high = middle - 1;
  }
  return low;
}
