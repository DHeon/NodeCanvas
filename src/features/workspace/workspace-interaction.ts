import type { ConnectionColor } from "./connection-colors";
import type { StrokeWidth } from "./drawing";
import type { ConnectionEndpoint, Point } from "./types";

// 편집기의 포인터 동작(gesture)·메뉴 상태 타입과 그 동작이 쓰는 거리·배율 상수.

export type Gesture =
  | {
      kind: "pan";
      pointerId: number;
      // 휠 클릭(1) 또는 Space + 왼쪽 버튼(0).
      button: number;
      startPointer: Point;
      startCamera: Point;
    }
  | {
      kind: "node";
      moved: boolean;
      pointerId: number;
      startPointer: Point;
      startPositions: Map<string, Point>;
      bounds: { left: number; top: number; right: number; bottom: number };
      zoom: number;
      /** 놓으면 들어갈 그룹(끄는 노드가 모두 그룹 없을 때만). */
      joinGroupId?: string | null;
    }
  | {
      kind: "resize";
      pointerId: number;
      startPointer: Point;
      nodeId: string;
      startWidth: number;
      startHeight: number;
      zoom: number;
    }
  | {
      kind: "marquee";
      pointerId: number;
      startPointer: Point;
      startCanvas: Point;
      zoom: number;
      initialSelection: string[];
      additive: boolean;
      moved: boolean;
    }
  | {
      kind: "connect";
      pointerId: number;
      startPointer: Point;
      source: ConnectionEndpoint;
      /** 다중 선택이면 함께 잇는 나머지 노드(잡은 점과 같은 변). */
      others: ConnectionEndpoint[];
    }
  | {
      // 펜: 손을 뗄 때 시작한 공간(path)에 한 번에 붙인다.
      kind: "draw";
      pointerId: number;
      startPointer: Point;
      path: string[];
      points: number[];
      color: ConnectionColor;
      width: StrokeWidth;
      zoom: number;
    }
  | {
      // 지우개: begin~commit 사이에 문지른 것 전체가 Undo 한 단계.
      kind: "erase";
      pointerId: number;
      startPointer: Point;
      path: string[];
      last: Point;
      zoom: number;
      limitHit: boolean;
    }
  | {
      // 칼: Ctrl을 누른 채 빈 곳을 그어 지나간 연결선을 한 번에 끊는다.
      kind: "cut";
      pointerId: number;
      startPointer: Point;
      points: Point[];
      hits: Set<string>;
    };

/** Ctrl을 누르고 있을 때의 칼 모양 포인터. 칼끝(왼쪽 아래)이 클릭 지점이다. */
export const KNIFE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M2 22 12.5 8.5 15.5 11.5Z' fill='#fff' stroke='#30382d' stroke-width='1.4' stroke-linejoin='round'/><path d='M13 8 18 3 21 6 16 11Z' fill='#30382d' stroke='#30382d' stroke-width='1.4' stroke-linejoin='round'/></svg>",
)}") 2 22, crosshair`;

// 화면 기준 거리. 캔버스 단위로는 zoom으로 나눈다.
export const DRAW_MIN_DISTANCE = 1.5;
export const ERASER_RADIUS = 10;

export type SelectionRect = Point & { width: number; height: number };

export const NUDGE_STEP = 8;
export const NUDGE_STEP_LARGE = 40;
// 연결점을 눌렀다 떼기만 한 것과 빈 곳으로 끌어 놓은 것을 가르는 화면 거리.
export const CONNECT_MENU_MIN_DRAG = 8;

/** 우클릭 메뉴 상태. field는 글자 메뉴에서 연 칸과 그때의 선택 범위. */
export type ContextMenuState = {
  left: number;
  top: number;
  point: Point;
  kind: "nodes" | "paste" | "text";
  field?: {
    element: HTMLInputElement | HTMLTextAreaElement;
    start: number;
    end: number;
  };
};

/** 복사·잘라내기·붙여넣기 이벤트에서 쓰는 부분(문서 이벤트와 테스트 흉내 모두). */
export type ClipboardInput = {
  target: EventTarget | null;
  clipboardData: DataTransfer | null;
  preventDefault: () => void;
};

/** 연결선을 빈 곳에 놓았을 때 뜨는 노드 종류 메뉴. */
export type ConnectMenuState = {
  /** 뷰포트 기준 위치. */
  left: number;
  top: number;
  /** 놓은 자리(캔버스 좌표). 새 노드의 연결점이 여기에 온다. */
  point: Point;
  source: ConnectionEndpoint;
  others: ConnectionEndpoint[];
};

export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 2;

/** 캔버스 위 포인터 모양. 지금 하는 동작이 앞선다(끌기 → Space → 칼 → 잇기·펜 → 지우개). */
export function canvasCursor(state: {
  panning: boolean;
  spaceHeld: boolean;
  /** 칼로 긋는 중이거나, 선택 도구에서 Ctrl을 누르고 있다. */
  knife: boolean;
  connecting: boolean;
  tool: "select" | "pen" | "eraser";
}) {
  if (state.panning) return "grabbing";
  if (state.spaceHeld) return "grab";
  if (state.knife) return KNIFE_CURSOR;
  if (state.connecting || state.tool === "pen") return "crosshair";
  if (state.tool === "eraser") return "none";
  return "default";
}
