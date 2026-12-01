"use client";

import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { v4 as uuidv4 } from "uuid";
import type {
  DragEvent as ReactDragEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import TextNodeView from "./text-node-view";
import ImageNodeView from "./image-node-view";
import CanvasNodeView from "./canvas-node-view";
import {
  ArrowLeftIcon,
  FitIcon,
  MinusIcon,
  PlusIcon,
  SearchIcon,
} from "./icons";
import {
  countNestedMatches,
  hasSearchTerms,
  searchWorkspace,
  type SearchResult,
  type SearchScope,
} from "./search";
import SearchPanel from "./search-panel";
import {
  archiveFileName,
  buildArchive,
  referencedImageIds,
} from "./project-archive";
import {
  clearImportNotice,
  peekImportNotice,
} from "@/features/projects/import-project-button";
import { roleForConnectedNode, setRole, setTodoDone } from "./roles";
import {
  copiesNodes,
  hasSelectedText,
  spaceBelongsToControl,
  wheelStaysInRegion,
} from "./keyboard-targets";
import {
  addChecklistItem,
  buildChecklist,
  editChecklistItem,
  removeChecklistItem,
} from "./checklist";
import ChecklistNodeView from "./checklist-node-view";
import GroupLayer from "./group-layer";
import {
  canJoinByDrag,
  groupAtPoint,
  groupNodes,
  joinGroup,
  renameGroup,
  ungroupNodes,
} from "./groups";
import {
  makeClip,
  pasteClip,
  PASTE_ERROR_NOTICES,
  selectedGroupIds,
  textClip,
  type NodeClip,
} from "./node-clipboard";
import NodeContextMenu, { type ContextMenuEntry } from "./node-context-menu";
import ConnectNodeMenu from "./connect-node-menu";
import ConflictPanel from "./conflict-panel";
import ImageViewer from "./image-viewer";
import LinkNodeView from "./link-node-view";
import useLinkPreviews from "./use-link-previews";
import { normalizeLinkUrl } from "./link-embed";
import { mergeTextStyle, type TextStyle } from "./text-style";
import {
  attachTag,
  countTagUsage,
  createOrFindTag,
  deleteTag,
  detachTag,
  MAX_NODE_TAGS,
  recolorTag,
  renameTag,
} from "./tags";
import ShortcutHelp from "./shortcut-help";
import { useAutosave } from "./use-autosave";
import { countNodes, duplicateNodes } from "./node-clone";
import {
  DEFAULT_CONNECTION_COLOR,
  type ConnectionColor,
} from "./connection-colors";
import WorkspaceProperties from "./workspace-properties";
import useImageUploads from "./use-image-uploads";
import { fitNodeSize, replaceNodeImage, transformNode } from "./node-transform";
import {
  addNodeImages,
  MAX_NODE_IMAGES,
  nodeImages,
  removeNodeImageAt,
  setNodeImageCaption,
} from "./image-gallery";
import WorkspaceToolbar, { type WorkspaceTool } from "./workspace-toolbar";
import DrawingLayer from "./drawing-layer";
import { buildTimelapseFrames, type Patch } from "./timelapse";
import TimelapsePlayer, { type TimelapseState } from "./timelapse-player";
import DrawOptions from "./draw-options";
import {
  readPenSettings,
  writePenSettings,
  type PenSettings,
} from "./pen-settings";
import {
  appendPoint,
  appendStroke,
  countNodesDrawingPoints,
  exceedsDrawingLimits,
  countDocumentDrawingPoints,
  DRAWING_LIMIT_NOTICE,
  eraseStrokes,
  MAX_DRAWING_POINTS,
  MAX_STROKES_PER_CANVAS,
  simplifyPoints,
  type DrawingStroke,
  type StrokeWidth,
} from "./drawing";
import WorkspaceMenu, { type ExportKind } from "./workspace-menu";
import { buildDocx, type DocxImage } from "./export-docx";
import { bitmapToPng, downloadBlob, fetchImageBitmaps } from "./export-images";
import { buildMarkdownZip } from "./export-markdown";
import { buildOutline, safeFileName } from "./export-outline";
import { renderCanvasPng } from "./export-png";
import { applyCanvasSettings, getFitCamera } from "./canvas-settings";
import ConnectionLayer from "./connection-layer";
import { createWorkspace, expandLegacyCanvas } from "./create-workspace";
import {
  canvasNodeTitle,
  MAX_CANVAS_DEPTH,
  MAX_WORKSPACE_NODES,
  resolveWorkspacePath,
  updateWorkspaceAtPath,
  walkWorkspaceNodes,
} from "./workspace-tree";
import {
  findConnectionTarget,
  getConnectionPoint,
  MAX_CONNECTIONS,
  appendConnectedNode,
  connectSourcesToTarget,
  facingSide,
  positionForPort,
} from "./connections";
import { findCutConnections } from "./connection-cut";
import {
  createWorkspaceHistory,
  workspaceHistoryReducer,
} from "./workspace-history";
import {
  loadWorkspaceDocument,
  saveWorkspaceDocument,
  WorkspaceSaveError,
} from "./workspace-save-client";

import type {
  Camera,
  TagDefinition,
  ConnectionEndpoint,
  ConnectionDraft,
  ConnectionSide,
  Point,
  WorkspaceNode,
  ImageNode,
  ImageReference,
  NodeTransformPatch,
  TextNodeContentPatch,
  WorkspaceDocument,
} from "./types";

type WorkspaceProps = {
  projectId: string;
  projectTitle: string;
  initialDocument: WorkspaceDocument;
  initialVersion: number;
};

type Gesture =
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
const KNIFE_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24'><path d='M2 22 12.5 8.5 15.5 11.5Z' fill='#fff' stroke='#30382d' stroke-width='1.4' stroke-linejoin='round'/><path d='M13 8 18 3 21 6 16 11Z' fill='#30382d' stroke='#30382d' stroke-width='1.4' stroke-linejoin='round'/></svg>",
)}") 2 22, crosshair`;

// 화면 기준 거리. 캔버스 단위로는 zoom으로 나눈다.
const DRAW_MIN_DISTANCE = 1.5;
const ERASER_RADIUS = 10;

type SelectionRect = Point & { width: number; height: number };

function inheritViewSettings(
  document: WorkspaceDocument,
  parent: WorkspaceDocument["canvas"],
): WorkspaceDocument {
  const canvas = { ...document.canvas };
  if (parent.lineStyle) canvas.lineStyle = parent.lineStyle;
  if (parent.grid !== undefined) canvas.grid = parent.grid;
  return { ...document, canvas };
}

function writeCanvasPath(path: readonly string[], mode: "push" | "replace") {
  const params = new URLSearchParams(window.location.search);
  if (path.length) params.set("canvas", path.join("."));
  else params.delete("canvas");
  const query = params.toString();
  const url = query ? `?${query}` : window.location.pathname;
  if (mode === "push") window.history.pushState(null, "", url);
  else window.history.replaceState(null, "", url);
}

const NUDGE_STEP = 8;
const NUDGE_STEP_LARGE = 40;
// 연결점을 눌렀다 떼기만 한 것과 빈 곳으로 끌어 놓은 것을 가르는 화면 거리.
const CONNECT_MENU_MIN_DRAG = 8;

/** 연결선을 빈 곳에 놓았을 때 뜨는 노드 종류 메뉴. */
/** 우클릭 메뉴 상태. field는 글자 메뉴에서 연 칸과 그때의 선택 범위. */
type ContextMenuState = {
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
type ClipboardInput = {
  target: EventTarget | null;
  clipboardData: DataTransfer | null;
  preventDefault: () => void;
};

type ConnectMenuState = {
  /** 뷰포트 기준 위치. */
  left: number;
  top: number;
  /** 놓은 자리(캔버스 좌표). 새 노드의 연결점이 여기에 온다. */
  point: Point;
  source: ConnectionEndpoint;
  others: ConnectionEndpoint[];
};
const ZOOM_MIN = 0.1;
const ZOOM_MAX = 2;
const timeFormat = new Intl.DateTimeFormat("ko", {
  hour: "2-digit",
  minute: "2-digit",
});
const iconButtonClassName =
  "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rule bg-white text-bark-soft hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep active:bg-mist-deep disabled:cursor-not-allowed disabled:opacity-40";
const zoomButtonClassName =
  "inline-flex h-8 w-8 items-center justify-center text-bark-soft first:rounded-l-lg last:rounded-r-lg hover:bg-mist focus-visible:outline-2 focus-visible:outline-moss-deep";
const quietButtonClassName =
  "shrink-0 rounded-lg border border-rule bg-white px-3 py-1.5 text-sm hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep active:bg-mist-deep";
// 캔버스 점 격자 색: 세이지 바탕(field) 위에서 보일 만큼만.
const GRID_DOT_COLOR = "var(--color-sage-dot)";
/** 화면에서 점 사이가 이보다 좁아지면 점 간격을 한 단계 넓힌다(px). */
const GRID_MIN_SPACING = 18;

export default function Workspace({
  projectId,
  projectTitle,
  initialDocument,
  initialVersion,
}: WorkspaceProps) {
  const [history, dispatchHistory] = useReducer(
    workspaceHistoryReducer,
    initialDocument,
    (document) => createWorkspaceHistory(expandLegacyCanvas(document)),
  );
  const rootDocument = history.present;
  // 현재 하위 캔버스 경로는 URL(?canvas=a.b)에 둔다. 브라우저 뒤로 가기가 한 단계 위로
  // 올라가고, 새로고침·링크 공유에도 같은 공간이 열린다.
  const searchParams = useSearchParams();
  const canvasParam = searchParams.get("canvas") ?? "";
  const canvasPath = useMemo(
    () => (canvasParam ? canvasParam.split(".") : []),
    [canvasParam],
  );
  const { document: workspace, trail } = resolveWorkspacePath(
    rootDocument,
    canvasPath,
  );
  const activeDepth = trail.length;
  const canvasKey = canvasPath.slice(0, activeDepth).join("/");
  const currentCanvas = trail.at(-1);
  // Undo나 잘못된 주소로 경로의 캔버스가 없으면 남아 있는 가장 가까운 상위 공간으로 주소를 고친다.
  useEffect(() => {
    if (canvasPath.length !== activeDepth)
      writeCanvasPath(canvasPath.slice(0, activeDepth), "replace");
  }, [canvasPath, activeDepth]);

  const workspaceRef = useRef(workspace);
  const rootDocumentRef = useRef(rootDocument);
  useLayoutEffect(() => {
    workspaceRef.current = workspace;
    rootDocumentRef.current = rootDocument;
  }, [workspace, rootDocument]);
  const setWorkspace = useCallback(
    (update: (document: WorkspaceDocument) => WorkspaceDocument) => {
      dispatchHistory({
        type: "change",
        update: (root) =>
          updateWorkspaceAtPath(root, canvasPath.slice(0, activeDepth), update),
      });
    },
    [canvasPath, activeDepth],
  );

  const [camera, setCamera] = useState<Camera>({
    x: 32,
    y: 32,
    zoom: 0.5,
  });
  const latestCameraRef = useRef(camera);
  const previousCanvasKeyRef = useRef<string | null>(null);
  const canvasCamerasRef = useRef(new Map<string, Camera>());
  useLayoutEffect(() => {
    latestCameraRef.current = camera;
  }, [camera]);

  const viewportRef = useRef<HTMLDivElement>(null); // DOM관련 크기 측정, 이벤트 연결할 때
  const focusAfterRenderRef = useRef<string | null>(null);
  useEffect(() => {
    const nodeId = focusAfterRenderRef.current;
    if (!nodeId) return;
    focusAfterRenderRef.current = null;
    viewportRef.current
      ?.querySelector<HTMLTextAreaElement>(
        `[data-node-id="${nodeId}"] textarea`,
      )
      ?.focus({ preventScroll: true });
  });
  const gestureRef = useRef<Gesture | null>(null); //드래그 시작 시 위치와 어떤거 이동할지
  const [tool, setTool] = useState<WorkspaceTool>("select");
  const [pen, setPen] = useState(readPenSettings);
  const [drawDraft, setDrawDraft] = useState<DrawingStroke | null>(null);
  const [eraserPointer, setEraserPointer] = useState<Point | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  /** 앱 안 클립보드(같은 탭). 새로고침하면 사라진다. */
  const clipboardRef = useRef<NodeClip | null>(null);
  /** 앱 안 글 칸에서 마지막으로 복사·잘라낸 글. 노드를 복사하면 비운다. */
  const copiedTextRef = useRef<string | null>(null);
  // 메뉴의 "붙여넣기"를 켤지(렌더 중에는 ref를 읽지 않는다).
  const [hasClip, setHasClip] = useState(false);
  /** 뷰포트 위 마지막 포인터(화면 좌표). 밖으로 나가면 null — Ctrl+V 붙일 자리. */
  const lastPointerRef = useRef<{ clientX: number; clientY: number } | null>(
    null,
  );
  const imageTargetRef = useRef<{ nodeId: string; path: string[] } | null>(
    null,
  );
  const pendingImagesRef = useRef<
    { nodeId: string; images: ImageReference[]; path: readonly string[] }[]
  >([]);
  const [propertiesOpen, setPropertiesOpen] = useState(true);

  const [savedDocument, setSavedDocument] = useState(initialDocument);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  // 통신·서버 오류처럼 다시 시도하면 될 수 있는 실패인지. 400·401·403·404는 아니다.
  const [saveRetryable, setSaveRetryable] = useState(true);
  const [hasConflict, setHasConflict] = useState(false);
  const [conflictBusy, setConflictBusy] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [notice, setNotice] = useState("");
  // 불러오기 직후 넘겨받은 알림(빠진 이미지 등)을 한 번 띄운다.
  useEffect(() => {
    const message = peekImportNotice();
    if (!message) return;
    // 첫 그리기가 끝난 뒤 띄우고 지운다(개발 모드에서 이펙트가 두 번 돌아도 한 번만).
    const timer = window.setTimeout(() => {
      clearImportNotice();
      setNotice(message);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);
  // 크게 보기 중인 이미지 노드. 다른 공간으로 가거나 노드가 사라지면 자동으로 닫힌다.
  const [viewerNodeId, setViewerNodeId] = useState<string | null>(null);
  // 크게 보기에서 보고 있는 사진 순서(여러 장인 노드).
  const [viewerIndex, setViewerIndex] = useState(0);
  // 타임랩스: 연 캔버스(key)의 장면을 캔버스에 대신 그리고 편집은 막는다. 다른 캔버스로 가면 꺼진다.
  const [timelapse, setTimelapse] = useState<{
    key: string;
    state: TimelapseState;
  } | null>(null);
  const [timelapseIndex, setTimelapseIndex] = useState(0);
  const playback = timelapse?.key === canvasKey ? timelapse.state : null;
  const shown =
    (playback?.status === "ready" &&
      playback.frames[timelapseIndex]?.document) ||
    workspace;
  const savingRef = useRef(false);
  const documentVersionRef = useRef(initialVersion);
  const unconfirmedSaveRef = useRef<{
    document: WorkspaceDocument;
    version: number;
  } | null>(null);
  const hasUnsavedChanges = rootDocument !== savedDocument;

  // 자동 저장이 끝나기 전에 닫으면 경고한다. 브라우저에 문서를 저장하지는 않는다.
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // 앱 안 이동(뒤로 가기 포함)으로 편집기를 벗어날 때 남은 변경을 마지막으로 보낸다.
  const exitSaveRef = useRef({
    pending: false,
    document: rootDocument,
  });
  useEffect(() => {
    exitSaveRef.current = {
      pending: hasUnsavedChanges && !hasConflict && !isSaving,
      document: rootDocument,
    };
  });
  useEffect(() => {
    return () => {
      const { pending, document } = exitSaveRef.current;
      if (!pending || unconfirmedSaveRef.current) return;
      void saveWorkspaceDocument(
        projectId,
        document,
        documentVersionRef.current,
        { keepalive: true },
      ).catch(() => {
        // 화면이 이미 사라졌으므로 알릴 곳이 없다. 다음에 열 때 서버 버전이 기준이 된다.
      });
    };
  }, [projectId]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [selectedConnectionId, setSelectedConnectionId] = useState<
    string | null
  >(null);
  const [connectionDraft, setConnectionDraft] =
    useState<ConnectionDraft | null>(null);
  const [selectionRect, setSelectionRect] = useState<SelectionRect | null>(
    null,
  );
  const [connectMenu, setConnectMenu] = useState<ConnectMenuState | null>(null);
  // A 키로 여는 노드 추가 메뉴. 위치는 뷰포트 기준, point는 새 노드의 가운데(캔버스 좌표).
  const [addMenu, setAddMenu] = useState<{
    left: number;
    top: number;
    point: Point;
  } | null>(null);
  // 노드를 끄는 동안 커서 아래에 있어 놓으면 들어갈 그룹(진하게 표시).
  const [joinTargetId, setJoinTargetId] = useState<string | null>(null);
  // 우클릭(메뉴 키) 메뉴. 위치는 뷰포트 기준, point는 붙여넣을 캔버스 좌표.
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  // 다른 공간으로 옮기면(뒤로 가기 포함) 이전 공간의 선택은 의미가 없으므로 비운다.
  const [selectionCanvasKey, setSelectionCanvasKey] = useState(canvasKey);
  if (selectionCanvasKey !== canvasKey) {
    setSelectionCanvasKey(canvasKey);
    setSelectedNodeIds([]);
    setSelectedConnectionId(null);
    setConnectMenu(null);
    setAddMenu(null);
    setContextMenu(null);
  }
  const [isPanning, setIsPanning] = useState(false); //드래그 상태따라 커서 변경
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  const [cutDraft, setCutDraft] = useState<{
    points: Point[];
    hits: ReadonlySet<string>;
  } | null>(null);
  const spaceHeldRef = useRef(false);

  // 노드 검색. 검색은 문서를 바꾸지 않으므로 실행 취소 이력에 남지 않는다.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [searchActive, setSearchActive] = useState<number | null>(null);
  // 우클릭 검색: 그때 고른 노드들 안에서만 찾고, 우클릭한 자리에 검색창을 띄운다.
  const [searchScope, setSearchScope] = useState<SearchScope | null>(null);
  const [searchAt, setSearchAt] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // 다른 캔버스의 결과로 갈 때, 공간 전환 뒤 카메라 복원이 끝난 다음 그 노드를 가운데 둔다.
  const pendingFocusRef = useRef<{ key: string; nodeId: string } | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery), 150);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);
  const hasPendingEdit =
    history.transactionStart !== null &&
    history.transactionStart !== rootDocument;
  const canUndo = history.past.length > 0 || hasPendingEdit;
  const canRedo = history.future.length > 0 && !hasPendingEdit;

  const fitCanvas = useCallback(() => {
    //화면 맞춤
    const viewport = viewportRef.current;

    if (!viewport || gestureRef.current) return;

    const { width, height } = viewport.getBoundingClientRect();

    if (width <= 0 || height <= 0) return;

    setCamera(getFitCamera(workspaceRef.current, width, height));
  }, []);

  // 드래그 정리
  const clearGesture = useCallback(() => {
    const gesture = gestureRef.current;
    const viewport = viewportRef.current;

    gestureRef.current = null;
    setIsPanning(false);
    setSelectionRect(null);
    setConnectionDraft(null);
    setDrawDraft(null);
    setCutDraft(null);
    setJoinTargetId(null);

    if (
      gesture?.kind === "node" ||
      gesture?.kind === "resize" ||
      gesture?.kind === "erase"
    ) {
      dispatchHistory({ type: "commit" });
    }
    if (gesture?.kind === "erase" && gesture.limitHit) {
      setNotice(DRAWING_LIMIT_NOTICE);
    }
    if (gesture?.kind === "draw" && gesture.points.length) {
      const points = simplifyPoints(gesture.points, 0.5 / gesture.zoom);
      const root = rootDocumentRef.current;
      const strokes =
        resolveWorkspacePath(root, gesture.path).document.drawing?.strokes ??
        [];
      const stroke: DrawingStroke = {
        id: uuidv4(),
        color: gesture.color,
        width: gesture.width,
        points,
      };
      if (exceedsDrawingLimits(root, gesture.path, [...strokes, stroke])) {
        setNotice(DRAWING_LIMIT_NOTICE);
      } else {
        dispatchHistory({
          type: "change",
          update: (current) =>
            updateWorkspaceAtPath(current, gesture.path, (document) =>
              appendStroke(document, stroke),
            ),
        });
      }
    }

    for (const { nodeId, images, path } of pendingImagesRef.current) {
      dispatchHistory({
        type: "change",
        update: (root) =>
          updateWorkspaceAtPath(root, path, (document) =>
            addNodeImages(document, nodeId, images),
          ),
      });
    }
    pendingImagesRef.current = [];

    if (gesture && viewport?.hasPointerCapture(gesture.pointerId)) {
      viewport.releasePointerCapture(gesture.pointerId);
    }
  }, []);

  // 미리보기는 요청한 공간·주소의 노드에만 적용한다. 제목이 비어 있으면 페이지 제목으로 채운다.
  const linkPreviews = useLinkPreviews((nodeId, url, preview, path) => {
    dispatchHistory({
      type: "change",
      update: (root) =>
        updateWorkspaceAtPath(root, path, (document) => {
          let changed = false;
          const nodes = document.nodes.map((node) => {
            if (
              node.id !== nodeId ||
              node.type !== "link_node" ||
              node.url !== url
            )
              return node;
            changed = true;
            return {
              ...node,
              preview,
              title: node.title || (preview.title ?? "").slice(0, 200),
            };
          });
          return changed ? { ...document, nodes } : document;
        }),
    });
  });

  const imageUploads = useImageUploads(projectId, (nodeId, images, path) => {
    if (gestureRef.current) {
      pendingImagesRef.current.push({ nodeId, images, path });
      return;
    }
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) =>
        updateWorkspaceAtPath(root, path, (current) =>
          addNodeImages(current, nodeId, images),
        ),
    });
    if (document.activeElement?.matches("input, textarea"))
      dispatchHistory({ type: "begin" });
  });

  useEffect(() => {
    // 아직 움직이지 않아 캡처하지 않은 클릭도 뷰포트 밖에서 놓으면 정리한다.
    function endPendingNodeDrag(event: PointerEvent) {
      const gesture = gestureRef.current;
      if (
        gesture?.kind === "node" &&
        !gesture.moved &&
        gesture.pointerId === event.pointerId
      )
        clearGesture();
    }
    window.addEventListener("blur", clearGesture);
    window.addEventListener("pointerup", endPendingNodeDrag);
    window.addEventListener("pointercancel", endPendingNodeDrag);
    return () => {
      window.removeEventListener("blur", clearGesture);
      window.removeEventListener("pointerup", endPendingNodeDrag);
      window.removeEventListener("pointercancel", endPendingNodeDrag);
    };
  }, [clearGesture]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;

    if (!viewport) return;

    const previousKey = previousCanvasKeyRef.current;
    const switchedCanvas = previousKey !== canvasKey;
    if (switchedCanvas && previousKey !== null) {
      canvasCamerasRef.current.set(previousKey, latestCameraRef.current);
    }
    previousCanvasKeyRef.current = canvasKey;

    const savedCamera = switchedCanvas
      ? canvasCamerasRef.current.get(canvasKey)
      : undefined;
    if (savedCamera) setCamera(savedCamera);
    else fitCanvas();

    const pending = pendingFocusRef.current;
    if (pending && pending.key === canvasKey) {
      pendingFocusRef.current = null;
      const node = workspaceRef.current.nodes.find(
        (candidate) => candidate.id === pending.nodeId,
      );
      if (node) {
        const rect = viewport.getBoundingClientRect();
        setCamera((current) => ({
          ...current,
          x: rect.width / 2 - (node.position.x + node.width / 2) * current.zoom,
          y:
            rect.height / 2 -
            (node.position.y + node.height / 2) * current.zoom,
        }));
        setSelectedNodeIds([node.id]);
      }
    }

    let lastSize = viewport.getBoundingClientRect();
    const observer = new ResizeObserver(() => {
      const size = viewport.getBoundingClientRect();
      // 크기가 바뀌어도(속성 패널 열고 닫기, 창 크기 조절) 보던 화면은 그대로 둔다.
      // 처음 그려지기 전(크기 0)에 맞춘 화면만 실제 크기로 다시 맞춘다.
      const wasEmpty = lastSize.width === 0 || lastSize.height === 0;
      lastSize = size;
      if (wasEmpty && size.width > 0 && size.height > 0) fitCanvas();
    });

    observer.observe(viewport);

    return () => {
      observer.disconnect();
    };
  }, [
    canvasKey,
    fitCanvas,
    workspace.canvas.width,
    workspace.canvas.height,
    workspace.canvas.infinite,
  ]);

  useEffect(() => {
    const viewport = viewportRef.current;

    if (!viewport) return;

    function handleWheel(event: WheelEvent) {
      if (!viewport) return;

      // 입력 영역에서는 텍스트 스크롤을 사용
      if (event.target instanceof Element && wheelStaysInRegion(event.target))
        return;

      event.preventDefault();

      // 화면이나 노드를 드래그하는 중에는 확대 축소 안되게
      if (gestureRef.current) return;

      const rect = viewport.getBoundingClientRect();

      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;

      // 휠 이동량 픽셀로 환산
      const unit =
        event.deltaMode === WheelEvent.DOM_DELTA_LINE
          ? 16
          : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
            ? rect.height
            : 1;
      let delta = event.deltaY * unit;

      // 트랙패드 두 손가락 스크롤과 Shift+휠은 화면 이동, Ctrl+휠·핀치와 마우스 휠은 확대.
      // 트랙패드는 픽셀 단위로 가로 성분이나 작은·소수 이동량을 함께 보낸다.
      const trackpadScroll =
        !event.ctrlKey &&
        !event.metaKey &&
        event.deltaMode === WheelEvent.DOM_DELTA_PIXEL &&
        (event.deltaX !== 0 ||
          !Number.isInteger(event.deltaY) ||
          Math.abs(event.deltaY) < 50);
      if (trackpadScroll || event.shiftKey) {
        const dx = (event.shiftKey ? event.deltaY : event.deltaX) * unit;
        const dy = event.shiftKey ? 0 : delta;
        setCamera((current) => ({
          ...current,
          x: current.x - dx,
          y: current.y - dy,
        }));
        return;
      }
      // 핀치(ctrlKey)는 이동량이 작으므로 조금 더 민감하게 반응시킨다.
      if (event.ctrlKey) delta *= 4;

      //부드러운 확대축소
      const limitedDelta = Math.max(-200, Math.min(delta, 200));
      const factor = Math.exp(-limitedDelta * 0.002);

      setCamera((current) => {
        const zoom = Math.max(
          ZOOM_MIN,
          Math.min(current.zoom * factor, ZOOM_MAX),
        );

        if (zoom === current.zoom) return current;

        const canvasX = (pointerX - current.x) / current.zoom;
        const canvasY = (pointerY - current.y) / current.zoom;

        return {
          x: pointerX - canvasX * zoom,
          y: pointerY - canvasY * zoom,
          zoom,
        }; //맞춰서 카메라 위치 변경
      });
    }

    viewport.addEventListener("wheel", handleWheel, {
      passive: false,
    });

    return () => {
      viewport.removeEventListener("wheel", handleWheel);
    };
  }, []);

  // Ctrl을 누르고 있는 동안 포인터를 칼 모양으로 보여 준다.
  useEffect(() => {
    function sync(event: KeyboardEvent) {
      setCtrlHeld(event.ctrlKey);
    }
    function reset() {
      setCtrlHeld(false);
    }
    window.addEventListener("keydown", sync);
    window.addEventListener("keyup", sync);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", sync);
      window.removeEventListener("keyup", sync);
      window.removeEventListener("blur", reset);
    };
  }, []);

  // Space를 누르고 있는 동안 왼쪽 드래그는 화면 이동이 된다(입력 중에는 제외).
  useEffect(() => {
    function isTyping(target: EventTarget | null) {
      return (
        target instanceof Element &&
        !!target.closest("input, textarea, select, [contenteditable='true']")
      );
    }
    function down(event: KeyboardEvent) {
      if (event.code !== "Space" || event.repeat || isTyping(event.target))
        return;
      // 노드 밖 버튼과 노드 안 키보드 컨트롤(체크 상자 등)은 스페이스를 직접 받는다.
      if (
        event.target instanceof Element &&
        spaceBelongsToControl(event.target)
      )
        return;
      event.preventDefault();
      spaceHeldRef.current = true;
      setSpaceHeld(true);
    }
    function up(event: KeyboardEvent) {
      if (event.code !== "Space") return;
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    }
    function reset() {
      spaceHeldRef.current = false;
      setSpaceHeld(false);
    }
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", reset);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", reset);
    };
  }, []);

  function zoomBy(factor: number) {
    const viewport = viewportRef.current;
    if (!viewport || gestureRef.current) return;
    const { width, height } = viewport.getBoundingClientRect();
    setCamera((current) => {
      const zoom = Math.max(
        ZOOM_MIN,
        Math.min(current.zoom * factor, ZOOM_MAX),
      );
      const centerX = (width / 2 - current.x) / current.zoom;
      const centerY = (height / 2 - current.y) / current.zoom;
      return {
        x: width / 2 - centerX * zoom,
        y: height / 2 - centerY * zoom,
        zoom,
      };
    });
  }

  function startPan(event: ReactPointerEvent<HTMLDivElement>) {
    const spacePan = event.button === 0 && spaceHeldRef.current;
    if ((event.button !== 1 && !spacePan) || gestureRef.current) return;

    event.preventDefault();
    event.stopPropagation();

    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);

    gestureRef.current = {
      kind: "pan",
      pointerId: event.pointerId,
      button: event.button,
      startPointer: {
        x: event.clientX,
        y: event.clientY,
      },
      startCamera: {
        x: camera.x,
        y: camera.y,
      },
    };

    setIsPanning(true);
  }

  function selectNode(nodeId: string, additive = false) {
    if (gestureRef.current) return;
    setSelectedConnectionId(null);

    setSelectedNodeIds((current) => {
      if (!additive) {
        return current.length === 1 && current[0] === nodeId
          ? current
          : [nodeId];
      }

      return current.includes(nodeId)
        ? current.filter((id) => id !== nodeId)
        : [...current, nodeId];
    });
  }

  function selectConnection(connectionId: string) {
    if (gestureRef.current) return;
    if (
      !workspace.connections.some(
        (connection) => connection.id === connectionId,
      )
    )
      return;
    viewportRef.current?.focus({ preventScroll: true });
    setSelectedNodeIds([]);
    setSelectedConnectionId(connectionId);
  }

  /** Ctrl + 빈 곳(연결선 위 포함) 드래그: 칼로 그은 자리를 지나는 연결선을 끊는다. */
  function startCut(event: ReactPointerEvent<HTMLDivElement>) {
    const viewport = viewportRef.current;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!viewport || !point) return;
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);
    gestureRef.current = {
      kind: "cut",
      pointerId: event.pointerId,
      startPointer: { x: event.clientX, y: event.clientY },
      points: [point],
      hits: new Set(),
    };
    setCutDraft({ points: [point], hits: new Set() });
  }

  function startMarquee(event: ReactPointerEvent<HTMLDivElement>) {
    const viewport = viewportRef.current;
    if (
      event.button === 0 &&
      event.ctrlKey &&
      !gestureRef.current &&
      event.target instanceof Element &&
      !event.target.closest("[data-node-id]")
    ) {
      startCut(event);
      return;
    }
    if (
      event.button !== 0 ||
      gestureRef.current ||
      !viewport ||
      !(event.target instanceof Element) ||
      event.target.closest("[data-node-id], [data-connection-hit]")
    ) {
      return;
    }

    event.preventDefault();
    setSelectedConnectionId(null);
    const rect = viewport.getBoundingClientRect();
    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);

    gestureRef.current = {
      kind: "marquee",
      pointerId: event.pointerId,
      startPointer: { x: event.clientX, y: event.clientY },
      startCanvas: {
        x: (event.clientX - rect.left - camera.x) / camera.zoom,
        y: (event.clientY - rect.top - camera.y) / camera.zoom,
      },
      zoom: camera.zoom,
      initialSelection: [...selectedNodeIds],
      additive: event.shiftKey,
      moved: false,
    };
    if (!event.shiftKey) setSelectedNodeIds([]);
  }

  function changeTool(next: WorkspaceTool) {
    if (gestureRef.current) return;
    setTool(next);
    setEraserPointer(null);
    if (next !== "select") {
      setSelectedNodeIds([]);
      setSelectedConnectionId(null);
    }
  }

  function changePen(patch: Partial<PenSettings>) {
    const next = { ...pen, ...patch };
    setPen(next);
    writePenSettings(next);
  }

  function eraseAlong(
    gesture: Extract<Gesture, { kind: "erase" }>,
    eraser: number[],
  ) {
    dispatchHistory({
      type: "change",
      update: (root) => {
        const strokes = resolveWorkspacePath(root, gesture.path).document
          .drawing?.strokes;
        if (!strokes?.length) return root;
        const next = eraseStrokes(
          strokes,
          eraser,
          ERASER_RADIUS / gesture.zoom,
          uuidv4,
        );
        if (next === strokes) return root;
        // 선이 잘게 나뉘거나 끝점이 늘어 한도를 넘으면 이번 문지르기는 반영하지 않는다.
        if (exceedsDrawingLimits(root, gesture.path, next)) {
          gesture.limitHit = true;
          return root;
        }
        return updateWorkspaceAtPath(root, gesture.path, (document) => ({
          ...document,
          drawing: { strokes: next },
        }));
      },
    });
  }

  function startDrawing(event: ReactPointerEvent<HTMLDivElement>) {
    const viewport = viewportRef.current;
    if (event.button !== 0 || gestureRef.current || !viewport) return;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    const path = canvasPath.slice(0, activeDepth);
    const startPointer = { x: event.clientX, y: event.clientY };

    if (tool === "pen") {
      if (
        (workspace.drawing?.strokes.length ?? 0) >= MAX_STROKES_PER_CANVAS ||
        countDocumentDrawingPoints(rootDocument) >= MAX_DRAWING_POINTS
      ) {
        setNotice(DRAWING_LIMIT_NOTICE);
        return;
      }
      viewport.focus({ preventScroll: true });
      viewport.setPointerCapture(event.pointerId);
      const gesture: Gesture = {
        kind: "draw",
        pointerId: event.pointerId,
        startPointer,
        path,
        points: appendPoint([], point.x, point.y, 0),
        color: pen.color,
        width: pen.width,
        zoom: camera.zoom,
      };
      gestureRef.current = gesture;
      setDrawDraft({
        id: "draft",
        color: pen.color,
        width: pen.width,
        points: gesture.points,
      });
      return;
    }

    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);
    dispatchHistory({ type: "begin" });
    const gesture: Gesture = {
      kind: "erase",
      pointerId: event.pointerId,
      startPointer,
      path,
      last: point,
      zoom: camera.zoom,
      limitHit: false,
    };
    gestureRef.current = gesture;
    eraseAlong(gesture, [point.x, point.y]);
  }

  function beginTextEdit() {
    if (!gestureRef.current) dispatchHistory({ type: "begin" });
  }

  function endTextEdit() {
    dispatchHistory({ type: "commit" });
  }

  function undo() {
    if (gestureRef.current) return;
    viewportRef.current?.focus({ preventScroll: true });
    dispatchHistory({ type: "undo" });
    setSelectedNodeIds([]);
    setSelectedConnectionId(null);
  }

  function redo() {
    if (gestureRef.current) return;
    viewportRef.current?.focus({ preventScroll: true });
    dispatchHistory({ type: "redo" });
    setSelectedNodeIds([]);
    setSelectedConnectionId(null);
  }

  function handleWorkspaceKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    // 저장은 입력칸 안에서도 동작해야 한다(브라우저의 "페이지 저장" 대신).
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      event.key.toLowerCase() === "s" &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void saveWorkspace();
      return;
    }
    // 노드 검색도 입력칸 안에서 열린다(브라우저 "찾기" 대신).
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.key.toLowerCase() === "f" &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      openSearch();
      return;
    }
    if (
      event.defaultPrevented ||
      event.nativeEvent.isComposing ||
      event.keyCode === 229 ||
      (event.target instanceof Element &&
        event.target.closest("input, textarea, [contenteditable='true']"))
    ) {
      return;
    }
    if (event.altKey) {
      if (event.key === "ArrowUp" && activeDepth > 0) {
        event.preventDefault();
        navigateCanvas(canvasPath.slice(0, activeDepth - 1));
      }
      return;
    }
    if (handleEditorShortcut(event)) return;

    if (event.key === "Escape") {
      const gesture = gestureRef.current;
      if (gesture) {
        if (gesture.kind === "node" || gesture.kind === "resize") {
          dispatchHistory({ type: "cancel" });
        } else if (gesture.kind === "marquee") {
          setSelectedNodeIds(gesture.initialSelection);
        } else if (gesture.kind === "pan") {
          setCamera((current) => ({ ...current, ...gesture.startCamera }));
        } else if (gesture.kind === "draw") {
          // 그리던 선은 버린다.
          gesture.points = [];
        } else if (gesture.kind === "erase") {
          dispatchHistory({ type: "cancel" });
        } else if (gesture.kind === "cut") {
          // 끊지 않고 칼질을 버린다.
          gesture.hits.clear();
        }
        clearGesture();
      } else if (searchOpen) {
        // 검색이 열려 있으면 포커스가 캔버스에 있어도 Esc가 먼저 검색을 닫는다(선택은 그대로).
        closeSearch();
      } else if (tool !== "select") {
        changeTool("select");
      } else {
        setSelectedNodeIds([]);
        setSelectedConnectionId(null);
      }
      event.preventDefault();
      return;
    }

    if (event.ctrlKey || event.metaKey) {
      const key = event.key.toLowerCase();
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (key === "y" && !event.shiftKey) {
        event.preventDefault();
        redo();
      }
      return;
    }

    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      deleteSelection();
    }
  }

  /** 노드 추가·복제·전체 선택·방향키 이동·확대 단축키. 처리했으면 true. */
  function handleEditorShortcut(event: ReactKeyboardEvent<HTMLElement>) {
    const key = event.key.toLowerCase();
    const command = event.ctrlKey || event.metaKey;
    if (command && !event.shiftKey && key === "a") {
      event.preventDefault();
      setSelectedConnectionId(null);
      setSelectedNodeIds(workspace.nodes.map((node) => node.id));
      return true;
    }
    if (command && !event.shiftKey && key === "d") {
      event.preventDefault();
      duplicateSelection();
      return true;
    }
    if (command) return false;
    if (event.key.startsWith("Arrow") && selectedNodeIds.length) {
      event.preventDefault();
      const step = event.shiftKey ? NUDGE_STEP_LARGE : NUDGE_STEP;
      const [dx, dy] =
        event.key === "ArrowLeft"
          ? [-step, 0]
          : event.key === "ArrowRight"
            ? [step, 0]
            : event.key === "ArrowUp"
              ? [0, -step]
              : [0, step];
      nudgeSelection(dx, dy);
      return true;
    }
    // G로 그룹화, Shift+G로 그룹화 해제.
    if (key === "g" && selectedNodeIds.length) {
      event.preventDefault();
      if (event.shiftKey) ungroupSelection();
      else groupSelection();
      return true;
    }
    // 메뉴 키·Shift+F10: 선택이 있으면 노드 메뉴, 없으면 화면 가운데에 붙여넣기 메뉴.
    if (event.key === "ContextMenu" || (event.shiftKey && key === "f10")) {
      event.preventDefault();
      openMenuFromKeyboard();
      return true;
    }
    // "+"는 대부분의 자판에서 Shift가 필요하므로 확대 키는 Shift와 무관하게 받는다.
    const zoomActions: Record<string, () => void> = {
      "+": () => zoomBy(1.25),
      "=": () => zoomBy(1.25),
      "-": () => zoomBy(0.8),
      _: () => zoomBy(0.8),
      "0": fitCanvas,
    };
    const createActions: Record<string, () => void> = {
      a: openAddMenu,
      x: deleteSelection,
      t: () => addNode("text_node"),
      i: () => {
        const nodeId = addNode("image_node");
        if (nodeId) chooseImage(nodeId);
      },
      c: () => addNode("canvas_node"),
      l: () => addNode("link_node"),
      k: () => addNode("checklist_node"),
      p: () => changeTool(tool === "pen" ? "select" : "pen"),
      e: () => changeTool(tool === "eraser" ? "select" : "eraser"),
    };
    const action =
      zoomActions[key] ?? (event.shiftKey ? undefined : createActions[key]);
    if (!action) return false;
    event.preventDefault();
    action();
    return true;
  }

  function nudgeSelection(dx: number, dy: number) {
    if (gestureRef.current) return;
    setWorkspace((current) => {
      const moving = current.nodes.filter((node) =>
        selectedNodeIds.includes(node.id),
      );
      if (!moving.length) return current;
      // 무한 캔버스가 아니면 선택 전체를 한 덩어리로 경계 안에 둔다.
      let moveX = dx;
      let moveY = dy;
      if (!current.canvas.infinite) {
        const left = Math.min(...moving.map((node) => node.position.x));
        const top = Math.min(...moving.map((node) => node.position.y));
        const right = Math.max(
          ...moving.map((node) => node.position.x + node.width),
        );
        const bottom = Math.max(
          ...moving.map((node) => node.position.y + node.height),
        );
        moveX = Math.max(-left, Math.min(dx, current.canvas.width - right));
        moveY = Math.max(-top, Math.min(dy, current.canvas.height - bottom));
      }
      if (!moveX && !moveY) return current;
      return {
        ...current,
        nodes: current.nodes.map((node) =>
          selectedNodeIds.includes(node.id)
            ? {
                ...node,
                position: {
                  x: node.position.x + moveX,
                  y: node.position.y + moveY,
                },
              }
            : node,
        ),
      };
    });
  }

  function duplicateSelection() {
    if (gestureRef.current || !selectedNodeIds.length) return;
    const copies = duplicateNodes(workspace, selectedNodeIds, 24);
    if (
      [...walkWorkspaceNodes(rootDocument)].length + countNodes(copies.nodes) >
      MAX_WORKSPACE_NODES
    ) {
      setNotice(
        `노드는 프로젝트 전체에서 ${MAX_WORKSPACE_NODES}개까지 만들 수 있어요.`,
      );
      return;
    }
    // 캔버스 노드를 복제하면 안의 그림도 함께 늘어난다.
    if (
      countDocumentDrawingPoints(rootDocument) +
        countNodesDrawingPoints(copies.nodes) >
      MAX_DRAWING_POINTS
    ) {
      setNotice(DRAWING_LIMIT_NOTICE);
      return;
    }
    dispatchHistory({ type: "commit" });
    setWorkspace((current) => ({
      ...current,
      nodes: [...current.nodes, ...copies.nodes],
      connections: [...current.connections, ...copies.connections].slice(
        0,
        MAX_CONNECTIONS,
      ),
    }));
    setSelectedConnectionId(null);
    setSelectedNodeIds(copies.nodes.map((node) => node.id));
  }

  function changeView(
    patch: Pick<WorkspaceDocument["canvas"], "lineStyle" | "grid">,
  ) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    setWorkspace((current) => ({
      ...current,
      canvas: { ...current.canvas, ...patch },
    }));
  }

  function setConnectionColor(connectionId: string, color: ConnectionColor) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    setWorkspace((current) => ({
      ...current,
      connections: current.connections.map((connection) => {
        if (connection.id !== connectionId) return connection;
        // 기본색은 저장하지 않아 이전 문서와 같은 모양을 유지한다.
        const next = { ...connection };
        if (color === DEFAULT_CONNECTION_COLOR) delete next.color;
        else next.color = color;
        return next;
      }),
    }));
  }

  function startNodeDrag(
    event: ReactPointerEvent<HTMLElement>,
    node: WorkspaceNode,
  ) {
    const viewport = viewportRef.current;

    if (event.button !== 0 || gestureRef.current || !viewport) return;

    event.preventDefault();
    event.stopPropagation();

    if (event.shiftKey) {
      selectNode(node.id, true);
      return;
    }

    // 선택된 노드를 잡으면 전체 선택을 유지하고, 다른 노드를 잡으면 교체한다.
    const draggedNodes = selectedNodeIds.includes(node.id)
      ? workspace.nodes.filter((item) => selectedNodeIds.includes(item.id))
      : [node];
    beginNodeGesture(event, draggedNodes);
  }

  /** 그룹 이름 탭을 잡으면 멤버 모두를 선택하고 함께 끈다(노드 끌기와 같은 제스처). */
  function startGroupDrag(
    event: ReactPointerEvent<HTMLElement>,
    groupId: string,
  ) {
    if (event.button !== 0 || gestureRef.current || !viewportRef.current)
      return;
    const members = workspace.nodes.filter((item) => item.groupId === groupId);
    if (members.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.shiftKey) {
      // Shift: 이미 고른 그룹이면 선택에서 빼고, 아니면 지금 선택에 더해 함께 끈다.
      if (selectedGroupIds(workspace, selectedNodeIds).includes(groupId)) {
        const memberIds = new Set(members.map((item) => item.id));
        setSelectedNodeIds(selectedNodeIds.filter((id) => !memberIds.has(id)));
        viewportRef.current.focus({ preventScroll: true });
        return;
      }
      beginNodeGesture(
        event,
        workspace.nodes.filter(
          (item) =>
            item.groupId === groupId || selectedNodeIds.includes(item.id),
        ),
      );
      return;
    }
    beginNodeGesture(event, members);
  }

  /** 노드들을 함께 끄는 제스처를 시작한다. 3px 넘게 움직이기 전까지는 클릭으로 남는다. */
  function beginNodeGesture(
    event: ReactPointerEvent<HTMLElement>,
    draggedNodes: WorkspaceNode[],
  ) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    viewport.focus({ preventScroll: true });
    dispatchHistory({ type: "begin" });
    gestureRef.current = {
      kind: "node",
      moved: false,
      pointerId: event.pointerId,
      startPointer: {
        x: event.clientX,
        y: event.clientY,
      },
      startPositions: new Map(
        draggedNodes.map((item) => [item.id, { ...item.position }]),
      ),
      bounds: {
        left: Math.min(...draggedNodes.map((item) => item.position.x)),
        top: Math.min(...draggedNodes.map((item) => item.position.y)),
        right: Math.max(
          ...draggedNodes.map((item) => item.position.x + item.width),
        ),
        bottom: Math.max(
          ...draggedNodes.map((item) => item.position.y + item.height),
        ),
      },
      zoom: camera.zoom,
    };

    setSelectedNodeIds(draggedNodes.map((item) => item.id));
    setSelectedConnectionId(null);
  }

  function startNodeResize(
    event: ReactPointerEvent<HTMLButtonElement>,
    node: WorkspaceNode,
  ) {
    const viewport = viewportRef.current;

    if (event.button !== 0 || gestureRef.current || !viewport) return;

    event.preventDefault();
    event.stopPropagation();

    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);

    dispatchHistory({ type: "begin" });
    gestureRef.current = {
      kind: "resize",
      pointerId: event.pointerId,
      startPointer: {
        x: event.clientX,
        y: event.clientY,
      },
      nodeId: node.id,
      startWidth: node.width,
      startHeight: node.height,
      zoom: camera.zoom,
    };

    setSelectedNodeIds([node.id]);
    setSelectedConnectionId(null);
  }

  function getCanvasPoint(clientX: number, clientY: number): Point | null {
    const viewport = viewportRef.current;
    if (!viewport) return null;
    const rect = viewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - camera.x) / camera.zoom,
      y: (clientY - rect.top - camera.y) / camera.zoom,
    };
  }

  function getConnectionHover(
    clientX: number,
    clientY: number,
    source: ConnectionEndpoint,
  ): { hoveredNodeId: string | null; target: ConnectionEndpoint | null } {
    // 포인터를 뷰포트가 캡처하므로 event.target 대신 실제 커서 아래 요소를 확인한다.
    const element = document.elementFromPoint(clientX, clientY);
    const nodeElement = element?.closest<HTMLElement>("[data-node-id]");
    const nodeId = nodeElement?.dataset.nodeId ?? null;
    const pointer = getCanvasPoint(clientX, clientY);
    const target = pointer
      ? findConnectionTarget(
          workspace.nodes,
          workspace.connections,
          source,
          pointer,
          camera.zoom,
          nodeId,
        )
      : null;
    return {
      hoveredNodeId: target?.nodeId ?? nodeId,
      target,
    };
  }

  function startNodeConnection(
    event: ReactPointerEvent<HTMLButtonElement>,
    node: WorkspaceNode,
    side: ConnectionSide,
  ) {
    const viewport = viewportRef.current;
    if (
      event.button !== 0 ||
      gestureRef.current ||
      !viewport ||
      workspace.connections.length >= MAX_CONNECTIONS
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    viewport.focus({ preventScroll: true });
    viewport.setPointerCapture(event.pointerId);

    const source: ConnectionEndpoint = { nodeId: node.id, side };
    // 잡은 노드가 다중 선택 안에 있으면 선택한 노드 모두가 같은 변에서 함께 잇는다.
    const multi =
      selectedNodeIds.length > 1 && selectedNodeIds.includes(node.id);
    const others: ConnectionEndpoint[] = multi
      ? workspace.nodes
          .filter(
            (candidate) =>
              candidate.id !== node.id &&
              selectedNodeIds.includes(candidate.id),
          )
          .map((candidate) => ({ nodeId: candidate.id, side }))
      : [];
    gestureRef.current = {
      kind: "connect",
      pointerId: event.pointerId,
      startPointer: { x: event.clientX, y: event.clientY },
      source,
      others,
    };
    setConnectionDraft({
      source,
      pointer: getConnectionPoint(node, side),
      hoveredNodeId: node.id,
      target: null,
      ...(others.length ? { others } : {}),
    });
    if (!multi) setSelectedNodeIds([node.id]);
    setSelectedConnectionId(null);
  }

  function moveGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;

    if (!gesture || gesture.pointerId !== event.pointerId) return;

    // 휠 클릭 이동만 가운데 버튼을 보고, 나머지는 왼쪽 버튼이 눌려 있는지 본다.
    const buttonMask = gesture.kind === "pan" && gesture.button === 1 ? 4 : 1;

    if ((event.buttons & buttonMask) === 0) {
      endGesture(event);
      return;
    }

    const deltaX = event.clientX - gesture.startPointer.x;
    const deltaY = event.clientY - gesture.startPointer.y;

    // 클릭·더블클릭 때는 원래 제목 바가 이벤트를 받도록 캡처를 미룬다.
    if (gesture.kind === "node" && !gesture.moved) {
      if (Math.hypot(deltaX, deltaY) < 3) return;
      gesture.moved = true;
      viewportRef.current?.setPointerCapture(event.pointerId);
    }

    if (gesture.kind === "pan") {
      setCamera((current) => ({
        ...current,
        x: gesture.startCamera.x + deltaX,
        y: gesture.startCamera.y + deltaY,
      }));

      return;
    }

    if (gesture.kind === "connect") {
      const pointer = getCanvasPoint(event.clientX, event.clientY);
      if (!pointer) return;
      const hover = getConnectionHover(
        event.clientX,
        event.clientY,
        gesture.source,
      );
      const targetNode = hover.target
        ? workspace.nodes.find((node) => node.id === hover.target?.nodeId)
        : undefined;
      setConnectionDraft({
        source: gesture.source,
        pointer:
          targetNode && hover.target
            ? getConnectionPoint(targetNode, hover.target.side)
            : pointer,
        ...hover,
        ...(gesture.others.length ? { others: gesture.others } : {}),
      });
      return;
    }

    if (gesture.kind === "draw") {
      const pointer = getCanvasPoint(event.clientX, event.clientY);
      if (!pointer) return;
      const points = appendPoint(
        gesture.points,
        pointer.x,
        pointer.y,
        DRAW_MIN_DISTANCE / camera.zoom,
      );
      if (points === gesture.points) return;
      gesture.points = points;
      setDrawDraft({
        id: "draft",
        color: gesture.color,
        width: gesture.width,
        points,
      });
      return;
    }

    if (gesture.kind === "erase") {
      const pointer = getCanvasPoint(event.clientX, event.clientY);
      if (!pointer) return;
      setEraserPointer({ x: event.clientX, y: event.clientY });
      eraseAlong(gesture, [
        gesture.last.x,
        gesture.last.y,
        pointer.x,
        pointer.y,
      ]);
      gesture.last = pointer;
      return;
    }

    if (gesture.kind === "cut") {
      const pointer = getCanvasPoint(event.clientX, event.clientY);
      const last = gesture.points.at(-1);
      if (!pointer || !last) return;
      if (
        Math.hypot(pointer.x - last.x, pointer.y - last.y) * camera.zoom <
        DRAW_MIN_DISTANCE
      )
        return;
      gesture.points.push(pointer);
      // 새로 그은 한 토막만 아직 안 걸린 선과 비교한다.
      for (const id of findCutConnections(
        workspace.nodes,
        workspace.connections.filter(
          (connection) => !gesture.hits.has(connection.id),
        ),
        workspace.canvas.lineStyle,
        [last, pointer],
      ))
        gesture.hits.add(id);
      setCutDraft({ points: [...gesture.points], hits: new Set(gesture.hits) });
      return;
    }

    if (gesture.kind === "marquee") {
      if (!gesture.moved && Math.hypot(deltaX, deltaY) < 3) return;
      gesture.moved = true;

      const endX = gesture.startCanvas.x + deltaX / gesture.zoom;
      const endY = gesture.startCanvas.y + deltaY / gesture.zoom;
      const rect = {
        x: Math.min(gesture.startCanvas.x, endX),
        y: Math.min(gesture.startCanvas.y, endY),
        width: Math.abs(endX - gesture.startCanvas.x),
        height: Math.abs(endY - gesture.startCanvas.y),
      };
      setSelectionRect(rect);

      // 선택 사각형과 일부라도 겹치는 노드를 선택한다.
      const hits = workspace.nodes.filter(
        (node) =>
          node.position.x < rect.x + rect.width &&
          node.position.x + node.width > rect.x &&
          node.position.y < rect.y + rect.height &&
          node.position.y + node.height > rect.y,
      );
      setSelectedNodeIds([
        ...new Set([
          ...(gesture.additive ? gesture.initialSelection : []),
          ...hits.map((node) => node.id),
        ]),
      ]);
      return;
    }

    if (gesture.kind === "resize") {
      const nextWidth = gesture.startWidth + deltaX / gesture.zoom;
      const nextHeight = gesture.startHeight + deltaY / gesture.zoom;

      setWorkspace((current) => {
        let changed = false;

        const nodes = current.nodes.map((node) => {
          if (node.id !== gesture.nodeId) return node;

          const ratio =
            node.type === "image_node" && node.image && !node.moreImages
              ? node.image.width / node.image.height
              : 1;
          const axis =
            Math.abs(deltaX) >= Math.abs(deltaY) * ratio ? "width" : "height";
          const { width, height } = fitNodeSize(
            node,
            current.canvas,
            nextWidth,
            nextHeight,
            axis,
          );

          if (width === node.width && height === node.height) return node;

          changed = true;

          return {
            ...node,
            width,
            height,
          };
        });

        return changed ? { ...current, nodes } : current;
      });

      return;
    }

    setWorkspace((current) => {
      // 전체 선택의 이동량을 한 번 제한해 경계에서도 노드 사이 간격을 유지한다.
      const moveX = current.canvas.infinite
        ? deltaX / gesture.zoom
        : Math.max(
            -gesture.bounds.left,
            Math.min(
              deltaX / gesture.zoom,
              current.canvas.width - gesture.bounds.right,
            ),
          );
      const moveY = current.canvas.infinite
        ? deltaY / gesture.zoom
        : Math.max(
            -gesture.bounds.top,
            Math.min(
              deltaY / gesture.zoom,
              current.canvas.height - gesture.bounds.bottom,
            ),
          );
      let changed = false;

      const nodes = current.nodes.map((node) => {
        const startPosition = gesture.startPositions.get(node.id);
        if (!startPosition) return node;

        const x = startPosition.x + moveX;
        const y = startPosition.y + moveY;
        if (x === node.position.x && y === node.position.y) return node;

        changed = true;
        return { ...node, position: { x, y } };
      });

      return changed ? { ...current, nodes } : current;
    });

    // 끄는 노드가 모두 그룹이 없으면 커서 아래 그룹을 들어갈 곳으로 표시한다.
    if (gesture.kind === "node") {
      const dragged = workspace.nodes.filter((node) =>
        gesture.startPositions.has(node.id),
      );
      const pointer = getCanvasPoint(event.clientX, event.clientY);
      const joinGroupId =
        pointer && canJoinByDrag(dragged)
          ? groupAtPoint(workspace, pointer)
          : null;
      if (joinGroupId !== (gesture.joinGroupId ?? null)) {
        gesture.joinGroupId = joinGroupId;
        setJoinTargetId(joinGroupId);
      }
    }
  }

  function endGesture(event: ReactPointerEvent<HTMLDivElement>) {
    const gesture = gestureRef.current;

    if (!gesture || gesture.pointerId !== event.pointerId) return;

    // 손을 떼면 표시된 그룹에 들어간다. 끌기와 같은 실행 취소 단계(커밋 전)에 넣는다.
    if (
      gesture.kind === "node" &&
      event.type === "pointerup" &&
      gesture.joinGroupId
    ) {
      const nodeIds = [...gesture.startPositions.keys()];
      const groupId = gesture.joinGroupId;
      const path = canvasPath.slice(0, activeDepth);
      dispatchHistory({
        type: "change",
        update: (root) => joinGroup(root, path, nodeIds, groupId),
      });
    }

    // 취소나 포인터 캡처 해제에서는 연결을 만들지 않는다.
    let menu: ConnectMenuState | null = null;
    if (gesture.kind === "connect" && event.type === "pointerup") {
      const { target, hoveredNodeId } = getConnectionHover(
        event.clientX,
        event.clientY,
        gesture.source,
      );
      // 빈 곳에 놓으면 그 자리에 노드 종류 메뉴를 띄운다.
      const point = getCanvasPoint(event.clientX, event.clientY);
      const rect = viewportRef.current?.getBoundingClientRect();
      if (
        !target &&
        !hoveredNodeId &&
        point &&
        rect &&
        Math.hypot(
          event.clientX - gesture.startPointer.x,
          event.clientY - gesture.startPointer.y,
        ) >= CONNECT_MENU_MIN_DRAG
      )
        menu = {
          left: event.clientX - rect.left,
          top: event.clientY - rect.top,
          point,
          source: gesture.source,
          others: gesture.others,
        };
      if (target) {
        const sources = [gesture.source, ...gesture.others];
        const nodeIdsOf = (document: WorkspaceDocument) =>
          new Set(document.nodes.map((node) => node.id));
        const preview = connectSourcesToTarget(
          workspace.connections,
          nodeIdsOf(workspace),
          sources,
          target,
          uuidv4,
        );
        if (preview.skippedForLimit > 0)
          setNotice(
            `연결선은 캔버스마다 ${MAX_CONNECTIONS}개까지라 ${preview.skippedForLimit}개는 잇지 못했어요.`,
          );
        if (preview.added.length) {
          // 갱신 함수 안에서도 같은 ID를 쓰도록 미리 만든 ID를 차례로 넘긴다.
          const ids = preview.added.map((connection) => connection.id);
          setWorkspace((current) => {
            let next = 0;
            const { added } = connectSourcesToTarget(
              current.connections,
              nodeIdsOf(current),
              sources,
              target,
              () => ids[next++] ?? uuidv4(),
            );
            return added.length
              ? { ...current, connections: [...current.connections, ...added] }
              : current;
          });
        }
      }
    }

    if (
      gesture.kind === "cut" &&
      event.type === "pointerup" &&
      gesture.hits.size
    ) {
      const hits = new Set(gesture.hits);
      if (selectedConnectionId && hits.has(selectedConnectionId))
        setSelectedConnectionId(null);
      setWorkspace((current) => {
        const connections = current.connections.filter(
          (connection) => !hits.has(connection.id),
        );
        return connections.length === current.connections.length
          ? current
          : { ...current, connections };
      });
    }

    clearGesture();
    if (menu) {
      setConnectMenu(menu);
      // 메뉴가 떠 있는 동안 놓은 자리까지 미리보기 선을 남긴다.
      setConnectionDraft({
        source: menu.source,
        pointer: menu.point,
        hoveredNodeId: null,
        target: null,
        ...(menu.others.length ? { others: menu.others } : {}),
      });
    }
  }

  function closeConnectMenu() {
    setConnectMenu(null);
    setConnectionDraft(null);
  }

  /** 메뉴에서 고른 종류로 놓은 자리에 노드를 만들고 끌던 선(들)을 잇는다. */
  function createConnectedNode(type: WorkspaceNode["type"]) {
    const menu = connectMenu;
    if (!menu) return;
    const sourceNode = workspace.nodes.find(
      (node) => node.id === menu.source.nodeId,
    );
    if (!sourceNode) {
      closeConnectMenu();
      return;
    }
    const side = facingSide(
      getConnectionPoint(sourceNode, menu.source.side),
      menu.point,
    );
    // 깊이·개수 제한으로 못 만들면 알림만 띄우고 메뉴를 닫는다.
    addNode(type, {
      anchor: menu.point,
      side,
      sources: [menu.source, ...menu.others],
    });
    closeConnectMenu();
  }

  /** 마우스 자리(캔버스 밖이면 화면 가운데)에 노드 추가 메뉴를 연다. */
  function openAddMenu() {
    const viewport = viewportRef.current;
    if (!viewport || gestureRef.current) return;
    const point = pastePoint();
    setContextMenu(null);
    setAddMenu({
      left: point.x * camera.zoom + camera.x,
      top: point.y * camera.zoom + camera.y,
      point,
    });
  }

  function closeAddMenu() {
    setAddMenu(null);
    // 메뉴에 있던 포커스를 돌려 단축키가 이어지게 한다.
    viewportRef.current?.focus({ preventScroll: true });
  }

  /** 추가 메뉴에서 고른 종류의 노드를 메뉴를 연 자리에 만든다. */
  function addNodeFromMenu(type: WorkspaceNode["type"]) {
    if (!addMenu) return;
    closeAddMenu();
    const nodeId = addNode(type, undefined, addMenu.point);
    if (nodeId && type === "image_node") chooseImage(nodeId);
  }

  function addNode(
    type: WorkspaceNode["type"],
    /** 연결선을 빈 곳에 놓아 만들 때: 그 변의 연결점을 anchor에 두고 sources를 잇는다. */
    at?: {
      anchor: Point;
      side: ConnectionSide;
      sources: ConnectionEndpoint[];
    },
    /** 새 노드의 가운데가 올 자리. 없으면 화면 가운데에 만들고 그리로 화면을 옮긴다. */
    center?: Point,
  ) {
    const viewport = viewportRef.current;
    if (!viewport || gestureRef.current) return null;
    if (type === "canvas_node" && activeDepth >= MAX_CANVAS_DEPTH) {
      setNotice(
        `작업 공간은 ${MAX_CANVAS_DEPTH}단계까지 넣을 수 있어요. 이 공간에는 캔버스 노드를 더 넣을 수 없어요.`,
      );
      return null;
    }
    if ([...walkWorkspaceNodes(rootDocument)].length >= MAX_WORKSPACE_NODES) {
      setNotice(
        `노드는 프로젝트 전체에서 ${MAX_WORKSPACE_NODES}개까지 만들 수 있어요.`,
      );
      return null;
    }
    const rect = viewport.getBoundingClientRect();
    // 링크 노드는 16:9 영상(480×270)에 제목 바 48px를 더한 크기로 시작한다.
    const size = {
      text_node: [320, 220],
      image_node: [360, 280],
      canvas_node: [260, 140],
      link_node: [480, 318],
      checklist_node: [300, 340],
    }[type];
    const width = Math.min(
      size[0],
      workspace.canvas.infinite ? 10000 : workspace.canvas.width,
    );
    const height = Math.min(
      size[1],
      workspace.canvas.infinite ? 10000 : workspace.canvas.height,
    );
    const centerX = (rect.width / 2 - camera.x) / camera.zoom;
    const centerY = (rect.height / 2 - camera.y) / camera.zoom;
    const offset = (workspace.nodes.length % 6) * 24;
    // 놓은 자리 기준 배치는 정수로 맞춰 속성 패널에 소수가 보이지 않게 한다(1px 미만 차이).
    const port = at && positionForPort(at.anchor, at.side, width, height);
    const wanted = port
      ? { x: Math.round(port.x), y: Math.round(port.y) }
      : center
        ? {
            x: Math.round(center.x - width / 2),
            y: Math.round(center.y - height / 2),
          }
        : {
            x: centerX - width / 2 + offset,
            y: centerY - height / 2 + offset,
          };
    const x = workspace.canvas.infinite
      ? wanted.x
      : Math.max(0, Math.min(wanted.x, workspace.canvas.width - width));
    const y = workspace.canvas.infinite
      ? wanted.y
      : Math.max(0, Math.min(wanted.y, workspace.canvas.height - height));
    const base = { id: uuidv4(), position: { x, y }, width, height, title: "" };
    const node: WorkspaceNode =
      type === "link_node"
        ? { ...base, type, url: "" }
        : type === "image_node"
          ? { ...base, type, image: null }
          : type === "canvas_node"
            ? {
                ...base,
                type,
                title: "새 작업 공간",
                // 새 하위 공간은 지금 공간의 보기 설정(선 모양·점 배경)을 물려받는다.
                document: inheritViewSettings(
                  createWorkspace(),
                  workspace.canvas,
                ),
              }
            : type === "checklist_node"
              ? { ...base, type, title: "체크리스트", items: [] }
              : { ...base, type, text: "" };
    // 체크리스트에서 이어서 만들면 새 노드는 할 일이 된다.
    if (at) {
      const role = roleForConnectedNode(
        workspace.nodes.filter((candidate) =>
          at.sources.some((source) => source.nodeId === candidate.id),
        ),
        type,
      );
      if (role) node.role = role;
    }
    if (at) {
      // 노드와 선을 한 번의 변경으로 넣는다. 갱신 함수 안에서도 같은 선 ID를 쓰도록 미리 만든다.
      const lineIds = at.sources.map(() => uuidv4());
      const idQueue = () => {
        let next = 0;
        return () => lineIds[next++] ?? uuidv4();
      };
      const preview = appendConnectedNode(
        workspace,
        node,
        at.sources,
        at.side,
        idQueue(),
      );
      setWorkspace(
        (current) =>
          appendConnectedNode(current, node, at.sources, at.side, idQueue())
            .document,
      );
      setNotice(
        preview.skippedForLimit > 0
          ? `연결선은 캔버스마다 ${MAX_CONNECTIONS}개까지라 ${preview.skippedForLimit}개는 잇지 못했어요.`
          : "",
      );
    } else {
      setWorkspace((current) => ({
        ...current,
        nodes: [...current.nodes, node],
      }));
      setNotice("");
      if (!center)
        setCamera((current) => ({
          ...current,
          x: rect.width / 2 - (x + width / 2) * current.zoom,
          y: rect.height / 2 - (y + height / 2) * current.zoom,
        }));
    }
    setSelectedNodeIds([node.id]);
    setSelectedConnectionId(null);
    // 새 텍스트 노드는 바로 받아 적을 수 있게 본문에 커서를 둔다.
    if (type === "text_node") focusAfterRenderRef.current = node.id;
    return node.id;
  }

  function addTextNode() {
    addNode("text_node");
  }

  function openSearch() {
    // 도구 막대·Ctrl+F 검색은 늘 프로젝트 전체를 오른쪽 위에서 찾는다.
    setSearchScope(null);
    setSearchAt(null);
    setSearchOpen(true);
    // 이미 열려 있으면 입력칸으로 돌아가 검색어를 고른다. 처음 열 때는 autoFocus가 맡는다.
    searchInputRef.current?.focus();
    searchInputRef.current?.select();
  }

  /** 할 일 노드의 완료 상태를 바꾼다(실행 취소 한 단계). 체크리스트 목록과 같은 상태다. */
  function toggleTodoNode(nodeId: string, done: boolean) {
    if (gestureRef.current) return;
    const path = canvasPath.slice(0, activeDepth);
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => setTodoDone(root, path, nodeId, done),
    });
  }

  /** 태그 미리보기에서 고른 태그로 검색을 바로 연다. 그 태그 노드만 또렷하게 남는다. */
  function openTagLens(tag: TagDefinition) {
    // 끝 공백: 검색칸이 태그 후보 칩을 다시 띄우지 않게 한다. 디바운스 없이 바로 반영한다.
    const query = `#${tag.name} `;
    setSearchOpen(true);
    setSearchQuery(query);
    setDebouncedQuery(query);
    setSearchActive(null);
    searchInputRef.current?.focus();
  }

  /**
   * 우클릭 메뉴의 검색: 지금 고른 노드들(캔버스 노드면 그 안까지)에서만 찾는 검색창을
   * 메뉴를 연 자리에 연다. 범위는 연 순간의 선택으로 고정한다(결과를 고르면 선택이 바뀌므로).
   */
  function openSearchIn(menu: { left: number; top: number }) {
    if (!selectedNodeIds.length) return;
    setSearchScope({
      path: canvasPath.slice(0, activeDepth),
      nodeIds: [...selectedNodeIds],
    });
    setSearchAt({ left: menu.left, top: menu.top });
    setSearchOpen(true);
    setSearchQuery("");
    setDebouncedQuery("");
    setSearchActive(null);
    // 메뉴가 닫히며 캔버스로 돌린 포커스를 검색칸으로 다시 가져온다(이미 열려 있던 경우).
    globalThis.setTimeout?.(() => searchInputRef.current?.focus(), 0);
  }

  /** 지금 열린 캔버스의 타임랩스를 연다. 기록을 받아 장면을 만들고 처음부터 재생한다. */
  async function openTimelapse() {
    if (gestureRef.current || playback) return;
    dismissSearch();
    setContextMenu(null);
    setConnectMenu(null);
    setAddMenu(null);
    setViewerNodeId(null);
    if (tool !== "select") changeTool("select");
    setSelectedNodeIds([]);
    setSelectedConnectionId(null);
    setTimelapseIndex(0);
    const key = canvasKey;
    setTimelapse({ key, state: { status: "loading" } });
    try {
      const response = await fetch(`/api/projects/${projectId}/history`, {
        cache: "no-store",
      });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as {
        history: { baseline: boolean; patch: Patch }[];
      };
      const built = buildTimelapseFrames(
        body.history,
        rootDocumentRef.current,
        canvasPath.slice(0, activeDepth),
      );
      // 다 만들어진 모습이 화면에 들어오게 맞춘다.
      const box = viewportRef.current?.getBoundingClientRect();
      if (box && box.width > 0 && box.height > 0)
        setCamera(
          getFitCamera(built.frames.at(-1)!.document, box.width, box.height),
        );
      setTimelapse((current) =>
        current?.key === key
          ? { key, state: { status: "ready", ...built } }
          : current,
      );
    } catch {
      setTimelapse((current) => (current?.key === key ? null : current));
      setNotice("타임랩스를 불러오지 못했어요. 잠시 뒤 다시 시도해주세요.");
    }
  }

  function closeTimelapse() {
    setTimelapse(null);
    viewportRef.current?.focus({ preventScroll: true });
  }

  /** 검색을 닫고 캔버스로 포커스를 돌린다(Esc·×). */
  function closeSearch() {
    dismissSearch();
    viewportRef.current?.focus({ preventScroll: true });
  }

  /** 검색을 닫기만 한다. 포커스가 다른 곳으로 옮겨 가서 닫힐 때 그 포커스를 뺏지 않는다. */
  function dismissSearch() {
    setSearchScope(null);
    setSearchAt(null);
    setSearchOpen(false);
    setSearchQuery("");
    setDebouncedQuery("");
    setSearchActive(null);
  }

  function pickSearchResult(result: SearchResult) {
    if (gestureRef.current) return;
    const target = resolveWorkspacePath(rootDocument, result.path);
    const node =
      target.trail.length === result.path.length
        ? target.document.nodes.find(
            (candidate) => candidate.id === result.node.id,
          )
        : undefined;
    if (!node) return;
    if (tool !== "select") changeTool("select");
    // 결과 순서가 바뀔 수 있으니 활성 항목을 비우고, 다음 검색을 이어가도록 검색칸으로 돌아간다.
    setSearchActive(null);
    const key = result.path.join("/");
    if (key !== canvasKey) {
      pendingFocusRef.current = { key, nodeId: node.id };
      navigateCanvas(result.path);
      searchInputRef.current?.focus();
      return;
    }
    focusNodeById(node.id);
    searchInputRef.current?.focus();
  }

  /** 지금 공간의 노드를 화면 가운데 두고 선택한다(검색 결과·체크리스트 항목 고르기). */
  function focusNodeById(nodeId: string) {
    const node = workspace.nodes.find((candidate) => candidate.id === nodeId);
    if (!node) return;
    const viewport = viewportRef.current;
    if (viewport) {
      const rect = viewport.getBoundingClientRect();
      setCamera((current) => ({
        ...current,
        x: rect.width / 2 - (node.position.x + node.width / 2) * current.zoom,
        y: rect.height / 2 - (node.position.y + node.height / 2) * current.zoom,
      }));
    }
    setSelectedNodeIds([node.id]);
    setSelectedConnectionId(null);
  }

  /** 선택한 노드를 새 그룹으로 묶는다(실행 취소 한 단계). */
  function groupSelection() {
    if (gestureRef.current || selectedNodeIds.length === 0) return;
    const path = canvasPath.slice(0, activeDepth);
    const nodeIds = selectedNodeIds;
    // 갱신 함수 안에서도 같은 ID를 쓰도록 미리 만든다.
    const groupId = uuidv4();
    const preview = groupNodes(rootDocument, path, nodeIds, () => groupId);
    if ("error" in preview) {
      setNotice(preview.error);
      return;
    }
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => {
        const result = groupNodes(root, path, nodeIds, () => groupId);
        return "document" in result ? result.document : root;
      },
    });
    // 포커스가 있던 탭이 사라질 수 있으니 캔버스로 돌려 단축키가 계속 들어오게 한다.
    viewportRef.current?.focus({ preventScroll: true });
  }

  /** 선택한 노드를 그룹에서 뺀다(실행 취소 한 단계). */
  function ungroupSelection() {
    if (gestureRef.current || selectedNodeIds.length === 0) return;
    const path = canvasPath.slice(0, activeDepth);
    const nodeIds = selectedNodeIds;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => ungroupNodes(root, path, nodeIds),
    });
    viewportRef.current?.focus({ preventScroll: true });
  }

  /**
   * 메뉴 키로 메뉴를 열 때. 선택이 있으면 첫 노드의 왼쪽 위 근처에 노드 메뉴,
   * 없으면 화면 가운데에 붙여넣기 메뉴.
   */
  function openMenuFromKeyboard() {
    if (tool !== "select" || gestureRef.current) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const node = workspace.nodes.find((item) =>
      selectedNodeIds.includes(item.id),
    );
    if (node) {
      setContextMenu({
        left: node.position.x * camera.zoom + camera.x + 16,
        top: node.position.y * camera.zoom + camera.y + 16,
        point: pastePoint(),
        kind: "nodes",
      });
      return;
    }
    const rect = viewport.getBoundingClientRect();
    setContextMenu({
      left: rect.width / 2,
      top: rect.height / 2,
      point: {
        x: (rect.width / 2 - camera.x) / camera.zoom,
        y: (rect.height / 2 - camera.y) / camera.zoom,
      },
      kind: "paste",
    });
  }

  /** 글자가 골라진 input/textarea면 그 칸과 범위, 아니면 null. */
  function selectedTextField(
    element: Element | null,
  ): ContextMenuState["field"] | null {
    const field = element?.closest?.("input, textarea") as
      HTMLInputElement | HTMLTextAreaElement | null | undefined;
    if (!field || !hasSelectedText(field)) return null;
    const start = field.selectionStart;
    if (typeof start !== "number") return null;
    return { element: field, start, end: field.selectionEnd ?? start };
  }

  /**
   * 오른쪽 버튼을 누를 때 브라우저가 포커스·커서를 옮기지 못하게 한다.
   * - 드래그한 글자 선택이 남아 우클릭 메뉴가 그 글자를 대상으로 한다.
   * - 노드 안 글 칸·머리에 포커스가 가며 그 노드만 선택되는 일을 막아, 여러 개 고른 선택이 유지된다.
   */
  function keepTextSelection(event: {
    button: number;
    preventDefault(): void;
  }) {
    if (event.button === 2) event.preventDefault();
  }

  /**
   * 작업영역 우클릭: 그 자리에 맞는 메뉴를 연다. 브라우저 메뉴는 늘 막는다.
   * 노드·이름 탭 → 그것을 고르고 노드 메뉴, 빈 곳 → 선택이 있으면 노드 메뉴·없으면 붙여넣기,
   * 글 칸 → 고른 글자가 있으면 글자 메뉴(노드 안 칸은 글자가 없으면 노드 메뉴).
   */
  function openContextMenuAt(event: ReactMouseEvent<HTMLDivElement>) {
    event.preventDefault();
    if (tool !== "select" || gestureRef.current) return;
    const target = event.target instanceof Element ? event.target : null;
    const viewport = viewportRef.current;
    const point = getCanvasPoint(event.clientX, event.clientY);
    if (!target || !viewport || !point) return;
    const rect = viewport.getBoundingClientRect();
    const at = {
      left: event.clientX - rect.left,
      top: event.clientY - rect.top,
      point,
    };

    // 글자를 골라 둔 칸이 있으면 어디를 우클릭했든 그 글자의 메뉴(노드 위·빈 곳 포함).
    const selected =
      selectedTextField(document.activeElement) ?? selectedTextField(target);
    if (selected) {
      setContextMenu({ ...at, kind: "text", field: selected });
      return;
    }
    const field = target.closest("input, textarea, [contenteditable='true']");
    if (field) {
      if (hasSelectedText(field)) return;
      if (!field.closest("[data-node-id]")) return;
    }

    const nodeId =
      target.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId;
    if (nodeId) {
      if (!selectedNodeIds.includes(nodeId)) {
        setSelectedNodeIds([nodeId]);
        setSelectedConnectionId(null);
      }
      setContextMenu({ ...at, kind: "nodes" });
      return;
    }
    const groupId =
      target.closest<HTMLElement>("[data-group-id]")?.dataset.groupId;
    if (groupId) {
      if (!selectedGroupIds(workspace, selectedNodeIds).includes(groupId)) {
        setSelectedNodeIds(
          workspace.nodes
            .filter((item) => item.groupId === groupId)
            .map((item) => item.id),
        );
        setSelectedConnectionId(null);
      }
      setContextMenu({ ...at, kind: "nodes" });
      return;
    }
    setContextMenu({
      ...at,
      kind: selectedNodeIds.length ? "nodes" : "paste",
    });
  }

  /** 메뉴의 "복사": 앱 클립보드에 담고 시스템 클립보드에 글을 쓴다(실패하면 표시만). */
  function copyFromMenu(): NodeClip | null {
    const clip = copySelection();
    if (!clip) return null;
    const markUnsynced = () => {
      if (clipboardRef.current === clip)
        clipboardRef.current = { ...clip, systemSynced: false };
    };
    const clipboard = globalThis.navigator?.clipboard;
    if (clipboard) clipboard.writeText(clip.text).catch(markUnsynced);
    else markUnsynced();
    return clip;
  }

  /** 글자 메뉴 동작. 메뉴를 열 때 기억한 범위를 되살려 그 칸에 적용한다. */
  async function runTextAction(
    action: "cut" | "copy" | "paste",
    field: NonNullable<ContextMenuState["field"]>,
  ) {
    const { element, start, end } = field;
    const restore = () => {
      element.focus({ preventScroll: true });
      element.setSelectionRange(start, end);
    };
    restore();
    if (action !== "paste") {
      // 브라우저 실행 취소에 남도록 칸 자체의 잘라내기·복사를 쓴다.
      globalThis.document.execCommand(action);
      return;
    }
    try {
      const text = await globalThis.navigator.clipboard.readText();
      restore();
      globalThis.document.execCommand("insertText", false, text);
    } catch {
      setNotice("붙여넣기는 Ctrl+V를 써 주세요.");
    }
  }

  /** 메뉴 종류에 맞는 항목들(데이터만, 동작은 runMenuAction). */
  function contextMenuItems(menu: ContextMenuState): ContextMenuEntry[] {
    const mod = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "")
      ? "⌘"
      : "Ctrl+";
    const cut = { id: "cut", label: "잘라내기", shortcut: `${mod}X` };
    const copy = { id: "copy", label: "복사", shortcut: `${mod}C` };
    const paste = { id: "paste", label: "붙여넣기", shortcut: `${mod}V` };
    if (menu.kind === "text") return [cut, copy, paste];
    const pasteEntry = { ...paste, disabled: !hasClip };
    if (menu.kind !== "nodes") return [pasteEntry];
    const canUngroup = workspace.nodes.some(
      (node) => selectedNodeIds.includes(node.id) && !!node.groupId,
    );
    return [
      cut,
      copy,
      pasteEntry,
      "separator",
      { id: "group", label: "그룹화", shortcut: "G" },
      ...(canUngroup
        ? [{ id: "ungroup", label: "그룹화 해제", shortcut: "Shift+G" }]
        : []),
      "separator",
      { id: "search", label: "검색" },
    ];
  }

  /** 메뉴 항목을 실행한다. */
  function runMenuAction(id: string) {
    const menu = contextMenu;
    if (!menu) return;
    if (menu.kind === "text") {
      if (menu.field && (id === "cut" || id === "copy" || id === "paste"))
        void runTextAction(id, menu.field);
      return;
    }
    if (id === "cut") {
      if (copyFromMenu()) deleteSelection();
    } else if (id === "copy") copyFromMenu();
    else if (id === "paste") pasteAt(menu.point);
    else if (id === "group") groupSelection();
    else if (id === "ungroup") ungroupSelection();
    else if (id === "search") openSearchIn(menu);
  }

  /** 메뉴를 닫고 포커스를 돌린다: 글자 메뉴면 그 칸, 아니면 캔버스. */
  function closeContextMenu() {
    const field = contextMenu?.field;
    setContextMenu(null);
    if (field) field.element.focus({ preventScroll: true });
    else viewportRef.current?.focus({ preventScroll: true });
  }

  /** 지금 공간 문서를 바꾸는 체크리스트·역할 편집 한 번(실행 취소 한 단계). */
  function applyDocumentChange(
    update: (root: WorkspaceDocument, path: string[]) => WorkspaceDocument,
  ) {
    if (gestureRef.current) return;
    const path = canvasPath.slice(0, activeDepth);
    dispatchHistory({ type: "commit" });
    dispatchHistory({ type: "change", update: (root) => update(root, path) });
  }

  /** 직접 항목을 더한다. 더했으면 true(입력칸을 비운다). */
  function addChecklistItemTo(checklistId: string, text: string): boolean {
    if (gestureRef.current) return false;
    const path = canvasPath.slice(0, activeDepth);
    // 갱신 함수 안에서도 같은 ID를 쓰도록 미리 만든다.
    const itemId = uuidv4();
    const preview = addChecklistItem(
      rootDocument,
      path,
      checklistId,
      text,
      () => itemId,
    );
    if ("error" in preview) {
      setNotice(preview.error);
      return false;
    }
    if (preview.document === rootDocument) return false;
    applyDocumentChange((root, currentPath) => {
      const result = addChecklistItem(
        root,
        currentPath,
        checklistId,
        text,
        () => itemId,
      );
      return "document" in result ? result.document : root;
    });
    return true;
  }

  function editChecklistItemIn(
    checklistId: string,
    itemId: string,
    patch: { text?: string; done?: boolean },
  ) {
    applyDocumentChange((root, path) =>
      editChecklistItem(root, path, checklistId, itemId, patch),
    );
  }

  function removeChecklistItemFrom(checklistId: string, itemId: string) {
    applyDocumentChange((root, path) =>
      removeChecklistItem(root, path, checklistId, itemId),
    );
  }

  function makeTodos(nodeIds: string[]) {
    applyDocumentChange((root, path) => setRole(root, path, nodeIds, "todo"));
  }

  function navigateCanvas(path: string[]) {
    if (gestureRef.current) return;
    viewportRef.current?.focus({ preventScroll: true });
    dispatchHistory({ type: "commit" });
    setSelectedNodeIds([]);
    setSelectedConnectionId(null);
    writeCanvasPath(path, "push");
  }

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
      setNotice(
        "이미지를 받아오지 못해 내보내지 않았어요. 잠시 후 다시 해 주세요.",
      );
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

  const exportingRef = useRef(false);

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

  const imageFailure =
    "이미지를 받아오지 못해 내보내지 않았어요. 잠시 후 다시 해 주세요.";

  /** 지금 열린 캔버스 하나를 PNG로. 하위 캔버스는 카드 모습 그대로. */
  async function exportPng() {
    const canvasDoc = workspace;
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
      setNotice(imageFailure);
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
      setNotice("PNG를 만들지 못했어요. 다시 해 주세요.");
      return;
    } finally {
      for (const bitmap of bitmaps.values()) bitmap.close();
    }
    if (!blob) {
      setNotice("이 캔버스에는 내보낼 내용이 없어요.");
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
      setNotice(imageFailure);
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

  function loadServerVersion() {
    if (
      window.confirm(
        "서버 버전을 불러오면 이 화면에서 저장하지 못한 편집 내용은 사라집니다. 계속할까요?",
      )
    )
      window.location.reload();
  }

  async function overwriteServerVersion() {
    if (
      conflictBusy ||
      !window.confirm(
        "다른 화면에서 저장한 내용을 지우고 지금 화면의 내용으로 덮어쓸까요?",
      )
    )
      return;
    setConflictBusy(true);
    try {
      const server = await loadWorkspaceDocument(projectId);
      documentVersionRef.current = server.documentVersion;
      unconfirmedSaveRef.current = null;
      setHasConflict(false);
      await saveWorkspace({ overwrite: true });
    } catch {
      setSaveError(
        "서버 버전을 확인하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해주세요.",
      );
    } finally {
      setConflictBusy(false);
    }
  }

  function openCanvas(nodeId: string) {
    if (
      workspace.nodes.some(
        (node) => node.id === nodeId && node.type === "canvas_node",
      )
    )
      navigateCanvas([...canvasPath.slice(0, activeDepth), nodeId]);
  }

  function openImageViewer(nodeId: string, index = 0) {
    if (gestureRef.current) return;
    setViewerNodeId(nodeId);
    setViewerIndex(index);
  }

  function chooseImage(nodeId: string) {
    imageTargetRef.current = { nodeId, path: canvasPath.slice(0, activeDepth) };
    fileInputRef.current?.click();
  }

  /**
   * 사진 파일을 노드에 올린다. 사진이 아닌 파일은 거르고, 노드에 남은 자리(existing장 다음부터
   * MAX_NODE_IMAGES장까지)만큼만 올린다. 넘치거나 걸러진 파일이 있으면 알림을 띄운다.
   */
  function uploadImages(
    nodeId: string,
    files: readonly File[],
    path: readonly string[],
    existing: number,
  ) {
    const images = files.filter((file) => file.type.startsWith("image/"));
    const room = Math.max(0, MAX_NODE_IMAGES - existing);
    if (images.length > room)
      setNotice(`사진은 노드 하나에 ${MAX_NODE_IMAGES}장까지 넣을 수 있어요.`);
    else if (images.length < files.length)
      setNotice("사진 파일만 넣을 수 있어요.");
    const accepted = images.slice(0, room);
    if (accepted.length) void imageUploads.upload(nodeId, accepted, path);
  }

  /** 사진을 더 받을 수 있는 이미지 노드면 그 노드(업로드 중이 아니고 자리가 남음). */
  function imageDropTarget(nodeId: string | undefined) {
    const node = nodeId
      ? workspace.nodes.find((candidate) => candidate.id === nodeId)
      : undefined;
    return node?.type === "image_node" &&
      !imageUploads.states[node.id]?.uploading &&
      nodeImages(node).length < MAX_NODE_IMAGES
      ? node
      : undefined;
  }

  /** 끌어다 놓은 사진: 이미지 노드 위면 그 노드에 더하고, 아니면 놓은 자리에 새 이미지 노드. */
  function dropImages(event: ReactDragEvent<HTMLElement>) {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    if (playback || gestureRef.current) return;
    const files = Array.from(event.dataTransfer.files);
    if (!files.some((file) => file.type.startsWith("image/"))) {
      if (files.length) setNotice("사진 파일만 넣을 수 있어요.");
      return;
    }
    const path = canvasPath.slice(0, activeDepth);
    const target = imageDropTarget(
      event.target instanceof Element
        ? event.target.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId
        : undefined,
    );
    if (target) {
      uploadImages(target.id, files, path, nodeImages(target).length);
      return;
    }
    const point = getCanvasPoint(event.clientX, event.clientY) ?? pastePoint();
    const nodeId = addNode("image_node", undefined, point);
    if (nodeId) uploadImages(nodeId, files, path, 0);
  }

  /** 크게 보기에서 고친 사진 제목. 입력을 마칠 때 한 번 저장한다(실행 취소 한 단계). */
  function captionImage(nodeId: string, index: number, caption: string) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    setWorkspace((current) =>
      setNodeImageCaption(current, nodeId, index, caption),
    );
  }

  /** 크게 보기에서 사진 한 장을 뺀다. 뒤의 사진이 그 자리로 온다. */
  function removeImageAt(nodeId: string, index: number) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    setWorkspace((current) => removeNodeImageAt(current, nodeId, index));
  }

  function handlePaste(event: ClipboardInput) {
    const data = event.clipboardData;
    if (!data || clipboardBlocked(event.target)) return;
    if (
      gestureRef.current ||
      (event.target instanceof Element &&
        event.target.closest("input, textarea, [contenteditable='true']"))
    )
      return;
    const imageFiles = Array.from(data.files).filter((file) =>
      file.type.startsWith("image/"),
    );
    const file = imageFiles[0];
    // 시스템 클립보드의 글이 복사해 둔 노드의 글과 같으면(= 마지막 복사가 노드) 노드를 붙인다.
    const clip = clipboardRef.current;
    if (!file && clip) {
      const plain = (value: string) => value.replace(/\r\n/g, "\n").trim();
      const text = data.getData("text/plain");
      if (!clip.systemSynced || plain(text) === plain(clip.text)) {
        event.preventDefault();
        pasteAt(pastePoint());
        return;
      }
    }
    if (!file) {
      // 웹 주소 하나를 붙여넣으면 링크 노드로 만든다.
      // 일반 글을 붙여넣은 것과 구분하려고 http(s)://로 시작하는 주소만 받는다.
      const raw = data.getData("text/plain");
      const text = raw.trim();
      const url = /^https?:\/\//i.test(text) ? normalizeLinkUrl(text) : null;
      if (!url) {
        // 일반 글은 그 글이 든 텍스트 노드로 붙인다.
        if (!text) return;
        event.preventDefault();
        pasteClipAt(textClip(raw.replace(/\r\n/g, "\n")), pastePoint());
        return;
      }
      event.preventDefault();
      const nodeId = addNode("link_node");
      if (nodeId) setLinkUrl(nodeId, url, { commit: false });
      return;
    }
    event.preventDefault();
    const selected =
      selectedNodeIds.length === 1
        ? workspace.nodes.find((node) => node.id === selectedNodeIds[0])
        : undefined;
    // 사진을 더 받을 수 있는 이미지 노드 하나를 골라 두었으면 거기에 더한다.
    const target = imageDropTarget(selected?.id);
    const nodeId = target ? target.id : addNode("image_node");
    if (nodeId)
      uploadImages(
        nodeId,
        imageFiles,
        canvasPath.slice(0, activeDepth),
        target ? nodeImages(target).length : 0,
      );
  }

  // 복사·잘라내기·붙여넣기는 문서에서 받는다. 캔버스(포커스된 div)에 고른 글자가 없으면
  // 브라우저가 이 이벤트를 <body>로 보내 <main>의 React 핸들러에 닿지 않기 때문이다.
  const onClipboardEvent = useEffectEvent((event: ClipboardEvent) => {
    if (event.type === "copy") handleCopy(event);
    else if (event.type === "cut") handleCut(event);
    else handlePaste(event);
  });
  useEffect(() => {
    const listen = (event: Event) => onClipboardEvent(event as ClipboardEvent);
    const types = ["copy", "cut", "paste"] as const;
    for (const type of types) document.addEventListener(type, listen);
    return () => {
      for (const type of types) document.removeEventListener(type, listen);
    };
  }, []);

  /**
   * 이미지 보기 같은 모달이 열려 있으면 복사·잘라내기·붙여넣기가 뒤의 캔버스를 바꾸지 않게 한다.
   * 문서에서 듣는 이벤트라 모달의 stopPropagation으로는 막히지 않는다.
   */
  function clipboardBlocked(target: EventTarget | null): boolean {
    if (viewerNodeId) return true;
    return target instanceof Element && !!target.closest("dialog[open]");
  }

  /** 선택한 노드를 앱 클립보드에 담는다. 담은 묶음(없으면 null). */
  function copySelection(): NodeClip | null {
    if (gestureRef.current || !selectedNodeIds.length) return null;
    const clip = makeClip(workspace, selectedNodeIds);
    if (clip) {
      clipboardRef.current = clip;
      copiedTextRef.current = null;
      setHasClip(true);
    }
    return clip;
  }

  /**
   * 글 칸에서 글자를 복사·잘라냈을 때: 복사해 둔 노드는 잊고 그 글을 기억한다.
   * 메뉴의 붙여넣기가 예전 노드 대신 이 글로 텍스트 노드를 만들게 한다.
   */
  function rememberCopiedText(target: Element | null) {
    const field = target?.closest("input, textarea") as
      HTMLInputElement | HTMLTextAreaElement | null | undefined;
    if (!field || typeof field.selectionStart !== "number") return;
    const text = field.value.slice(
      field.selectionStart,
      field.selectionEnd ?? field.selectionStart,
    );
    if (!text) return;
    clipboardRef.current = null;
    copiedTextRef.current = text;
    setHasClip(true);
  }

  /** Ctrl+V가 붙일 자리: 뷰포트 위 마지막 포인터, 없으면 화면 가운데(캔버스 좌표). */
  function pastePoint(): Point {
    const pointer = lastPointerRef.current;
    if (pointer)
      return getCanvasPoint(pointer.clientX, pointer.clientY) ?? { x: 0, y: 0 };
    const viewport = viewportRef.current;
    if (!viewport) return { x: 0, y: 0 };
    const rect = viewport.getBoundingClientRect();
    return {
      x: (rect.width / 2 - camera.x) / camera.zoom,
      y: (rect.height / 2 - camera.y) / camera.zoom,
    };
  }

  /** 앱 클립보드(노드, 없으면 복사한 글)를 point(캔버스 좌표)에 붙인다. */
  function pasteAt(point: Point) {
    const copied = copiedTextRef.current;
    const clip = clipboardRef.current ?? (copied ? textClip(copied) : null);
    if (clip) pasteClipAt(clip, point);
  }

  /** 묶음을 point(캔버스 좌표)에 붙인다. 실행 취소 한 단계, 붙인 노드를 선택한다. */
  function pasteClipAt(clip: NodeClip, point: Point) {
    if (gestureRef.current) return;
    const result = pasteClip(
      rootDocument,
      canvasPath.slice(0, activeDepth),
      clip,
      point,
    );
    if ("error" in result) {
      setNotice(PASTE_ERROR_NOTICES[result.error]);
      return;
    }
    dispatchHistory({ type: "commit" });
    dispatchHistory({ type: "change", update: () => result.document });
    setSelectedNodeIds(result.nodeIds);
    setSelectedConnectionId(null);
    viewportRef.current?.focus({ preventScroll: true });
  }

  /** Ctrl+C: 캔버스(또는 고른 글자가 없는 노드 안 글 칸)에서는 노드를 복사한다. */
  function handleCopy(event: ClipboardInput) {
    const target = event.target instanceof Element ? event.target : null;
    if (clipboardBlocked(target)) return;
    if (!copiesNodes(target)) {
      rememberCopiedText(target);
      return;
    }
    const clip = copySelection();
    if (!clip) return;
    event.clipboardData?.setData("text/plain", clip.text);
    event.preventDefault();
  }

  /** Ctrl+X: 복사와 같은 규칙으로 노드를 잘라낸다. */
  function handleCut(event: ClipboardInput) {
    const target = event.target instanceof Element ? event.target : null;
    if (clipboardBlocked(target)) return;
    if (!copiesNodes(target)) {
      rememberCopiedText(target);
      return;
    }
    const clip = copySelection();
    if (!clip) return;
    event.clipboardData?.setData("text/plain", clip.text);
    event.preventDefault();
    deleteSelection();
  }

  /** 링크 노드의 주소를 정하고 서버에 미리보기를 요청한다. */
  function setLinkUrl(
    nodeId: string,
    url: string,
    { commit = true }: { commit?: boolean } = {},
  ) {
    if (gestureRef.current) return;
    if (commit) dispatchHistory({ type: "commit" });
    setWorkspace((current) => ({
      ...current,
      nodes: current.nodes.map((node) => {
        if (node.id !== nodeId || node.type !== "link_node") return node;
        const next = { ...node, url };
        delete next.preview;
        return next;
      }),
    }));
    void linkPreviews.load(nodeId, url, canvasPath.slice(0, activeDepth));
  }

  function updateNodeTransform(nodeId: string, patch: NodeTransformPatch) {
    if (!gestureRef.current)
      setWorkspace((current) => transformNode(current, nodeId, patch));
  }

  function updateTextStyle(nodeId: string, patch: TextStyle) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    setWorkspace((current) => {
      let changed = false;
      const nodes = current.nodes.map((node) => {
        if (node.id !== nodeId || node.type !== "text_node") return node;
        const textStyle = mergeTextStyle(node.textStyle, patch);
        if (JSON.stringify(textStyle) === JSON.stringify(node.textStyle))
          return node;
        changed = true;
        const next = { ...node, textStyle };
        if (!textStyle) delete next.textStyle;
        return next;
      });
      return changed ? { ...current, nodes } : current;
    });
  }

  /** 이름으로 태그를 찾거나 만들어 지금 공간의 노드들에 붙인다(Undo 한 단계). */
  function addTagToNodes(nodeIds: string[], name: string) {
    if (gestureRef.current || !nodeIds.length) return;
    const created = createOrFindTag(rootDocument, name);
    if ("error" in created) {
      setNotice(created.error);
      return;
    }
    const path = canvasPath.slice(0, activeDepth);
    const preview = attachTag(created.document, path, nodeIds, created.tag.id);
    if (preview.skipped > 0)
      setNotice(
        `노드 ${preview.skipped}개는 태그가 가득 차(${MAX_NODE_TAGS}개) 붙이지 못했어요.`,
      );
    // 붙일 자리가 하나도 없으면 새 태그도 만들지 않는다.
    if (preview.document === created.document) return;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => {
        const found = createOrFindTag(root, name);
        if ("error" in found) return root;
        return attachTag(found.document, path, nodeIds, found.tag.id).document;
      },
    });
  }

  function removeTagFromNodes(nodeIds: string[], tagId: string) {
    if (gestureRef.current) return;
    const path = canvasPath.slice(0, activeDepth);
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => detachTag(root, path, nodeIds, tagId),
    });
  }

  function recolorTagById(tagId: string, color: ConnectionColor) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => recolorTag(root, tagId, color),
    });
  }

  /** 오류 문구를 돌려주거나, 이름을 바꿨으면 null. */
  function renameTagById(tagId: string, name: string): string | null {
    if (gestureRef.current) return "드래그를 마친 뒤 다시 시도해주세요.";
    const result = renameTag(rootDocument, tagId, name);
    if ("error" in result) return result.error;
    if (result.document === rootDocument) return null;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => {
        const next = renameTag(root, tagId, name);
        return "error" in next ? root : next.document;
      },
    });
    return null;
  }

  function deleteTagById(tagId: string) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    dispatchHistory({
      type: "change",
      update: (root) => deleteTag(root, tagId),
    });
  }

  function removeNodeImage(nodeId: string) {
    if (gestureRef.current) return;
    dispatchHistory({ type: "commit" });
    setWorkspace((current) => replaceNodeImage(current, nodeId, null));
  }

  function updateTextNode(nodeId: string, patch: TextNodeContentPatch) {
    if (gestureRef.current) return;
    setWorkspace((current) => {
      let changed = false;
      const nodes = current.nodes.map((node) => {
        const titleChanged =
          patch.title !== undefined && patch.title !== node.title;
        const textChanged =
          node.type === "text_node" &&
          patch.text !== undefined &&
          patch.text !== node.text;
        if (node.id !== nodeId || (!titleChanged && !textChanged)) return node;
        changed = true;
        return {
          ...node,
          ...(patch.title === undefined ? {} : { title: patch.title }),
          ...(node.type === "text_node" && patch.text !== undefined
            ? { text: patch.text }
            : {}),
        };
      });
      return changed ? { ...current, nodes } : current;
    });
  }

  function deleteSelection() {
    if (
      (!selectedNodeIds.length && !selectedConnectionId) ||
      gestureRef.current
    )
      return;

    if (
      workspace.nodes.some(
        (node) =>
          node.type === "canvas_node" &&
          node.document.nodes.length > 0 &&
          selectedNodeIds.includes(node.id),
      ) &&
      !window.confirm(
        "선택한 캔버스 노드와 그 안의 작업 공간을 함께 삭제할까요? 실행 취소로 되돌릴 수 있습니다.",
      )
    )
      return;

    // 버튼이 삭제 후 비활성화돼도 포커스가 body로 빠지지 않아 Ctrl+Z가 이어진다.
    viewportRef.current?.focus({ preventScroll: true });

    setWorkspace((current) => {
      const nodes = selectedNodeIds.length
        ? current.nodes.filter((node) => !selectedNodeIds.includes(node.id))
        : current.nodes;
      const connections = current.connections.filter(
        (connection) =>
          connection.id !== selectedConnectionId &&
          !selectedNodeIds.includes(connection.source.nodeId) &&
          !selectedNodeIds.includes(connection.target.nodeId),
      );
      if (
        nodes.length === current.nodes.length &&
        connections.length === current.connections.length
      )
        return current;
      return { ...current, nodes, connections };
    });

    setSelectedNodeIds([]);
    setSelectedConnectionId(null);
  }

  async function saveWorkspace({ overwrite = false } = {}) {
    if (
      savingRef.current ||
      gestureRef.current ||
      (hasConflict && !overwrite) ||
      !hasUnsavedChanges
    )
      return;
    if (imageUploads.isUploading) {
      // 자동 저장은 업로드가 끝나면 다시 시도한다.
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setSaveError("");
    const documentToSave = rootDocument;

    try {
      // 응답을 놓친 저장은 사용자 재시도 시에만 서버 상태를 확인한다.
      const previous = unconfirmedSaveRef.current;
      if (previous) {
        const server = await loadWorkspaceDocument(projectId);
        if (
          server.documentVersion === previous.version + 1 &&
          JSON.stringify(server.document) === JSON.stringify(previous.document)
        ) {
          documentVersionRef.current = server.documentVersion;
          setSavedDocument(previous.document);
          unconfirmedSaveRef.current = null;
          if (documentToSave === previous.document) return;
        } else if (server.documentVersion !== previous.version) {
          throw new WorkspaceSaveError(
            409,
            "다른 화면에서 먼저 저장했습니다. 현재 내용은 저장되지 않았습니다. 서버 문서를 확인해주세요.",
          );
        }
      }

      const versionToSave = documentVersionRef.current;
      unconfirmedSaveRef.current = {
        document: documentToSave,
        version: versionToSave,
      };
      const version = await saveWorkspaceDocument(
        projectId,
        documentToSave,
        versionToSave,
      );
      documentVersionRef.current = version;
      setSavedDocument(documentToSave);
      setLastSavedAt(new Date());
      setSaveRetryable(true);
      unconfirmedSaveRef.current = null;
    } catch (error) {
      if (error instanceof WorkspaceSaveError) {
        if (error.status >= 400 && error.status < 500)
          unconfirmedSaveRef.current = null;
        setHasConflict(error.status === 409);
        setSaveRetryable(error.status >= 500);
        setSaveError(error.message);
      } else {
        setSaveRetryable(true);
        setSaveError(
          "저장하지 못했습니다. 편집 내용은 이 화면에 남아 있고, 잠시 뒤 자동으로 다시 시도합니다.",
        );
      }
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  useAutosave({
    document: rootDocument,
    pending: hasUnsavedChanges && !hasConflict && (!saveError || saveRetryable),
    failed: !!saveError,
    save: saveWorkspace,
    isBusy: () =>
      savingRef.current || !!gestureRef.current || imageUploads.isUploading,
  });
  const saveStatus = isSaving
    ? "저장 중…"
    : hasConflict
      ? "저장 보류 · 충돌"
      : saveError
        ? "저장하지 못함"
        : hasUnsavedChanges
          ? "편집 중…"
          : lastSavedAt
            ? `저장됨 · ${timeFormat.format(lastSavedAt)}`
            : "모든 변경 사항 저장됨";

  const selectedNode =
    selectedNodeIds.length === 1
      ? workspace.nodes.find((node) => node.id === selectedNodeIds[0])
      : undefined;
  const selectionCount =
    selectedNodeIds.length + (selectedConnectionId ? 1 : 0);
  // 축소할 때 점 간격을 24 → 36 → 48 → 72 → 96…으로 늘려 화면에서 점 사이가 18~27px로 유지되게 한다.
  let gridStep = 24;
  for (let i = 0; gridStep * camera.zoom < GRID_MIN_SPACING; i++)
    gridStep *= i % 2 === 0 ? 1.5 : 4 / 3;
  // 점은 화면 픽셀 기준으로 그린다. 반지름이 1px 아래로 내려가거나 가장자리가 딱 끊기면
  // 칸 크기가 소수점인 줌에서 점이 픽셀 사이에 걸려 거의 안 보이므로, 최소 크기와 부드러운 가장자리를 둔다.
  const dotRadius = Math.min(2, Math.max(1.1, camera.zoom));
  const gridImage = `radial-gradient(circle, ${GRID_DOT_COLOR} ${dotRadius}px, transparent ${dotRadius + 0.9}px)`;
  const gridTile = `${gridStep * camera.zoom}px ${gridStep * camera.zoom}px`;
  const showGrid = workspace.canvas.grid !== false;
  const tagsById = new Map(
    (rootDocument.tags ?? []).map((tag) => [tag.id, tag]),
  );
  const search = useMemo(
    () =>
      searchOpen && hasSearchTerms(debouncedQuery)
        ? searchWorkspace(
            rootDocument,
            debouncedQuery,
            canvasKey ? canvasKey.split("/") : [],
            searchScope,
          )
        : null,
    [searchOpen, debouncedQuery, rootDocument, canvasKey, searchScope],
  );
  const searchResults = search?.results ?? [];
  // 지금 캔버스에서 결과를 대표하는 노드. 검색 중이 아니면 null(흐림 없음).
  const searchAnchors = search
    ? new Set(search.matches.flatMap((result) => result.anchorId ?? []))
    : null;
  const nestedSearchCounts = search
    ? countNestedMatches(search.matches, canvasKey ? canvasKey.split("/") : [])
    : null;
  const highlightedNodeId =
    searchActive === null
      ? null
      : (searchResults[searchActive]?.anchorId ?? null);
  const dimmedNodeIds = searchAnchors
    ? new Set(
        workspace.nodes
          .filter((node) => !searchAnchors.has(node.id))
          .map((node) => node.id),
      )
    : undefined;
  // 멤버 전부가 선택된 그룹: 노드 테두리 대신 그룹 영역에 선택 표시를 한다.
  const wholeGroups = selectedGroupIds(workspace, selectedNodeIds);
  const viewerNode = workspace.nodes.find(
    (node): node is ImageNode & { image: ImageReference } =>
      node.id === viewerNodeId && node.type === "image_node" && !!node.image,
  );
  const viewerImages = viewerNode ? nodeImages(viewerNode) : [];
  const selectedConnection = selectedConnectionId
    ? workspace.connections.find(
        (connection) => connection.id === selectedConnectionId,
      )
    : undefined;
  const selectionDescription = selectedConnectionId
    ? "선택한 연결선 삭제 (X / Delete)"
    : `선택한 노드 ${selectedNodeIds.length}개 삭제 (X / Delete)`;

  return (
    <main
      className="chrome-no-select fixed inset-0 flex flex-col bg-mist-deep text-bark caret-ink [color-scheme:light]"
      onKeyDown={handleWorkspaceKeyDown}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        className="hidden"
        aria-label="이미지 파일 선택"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          const target = imageTargetRef.current;
          event.target.value = "";
          imageTargetRef.current = null;
          if (!target || !files.length) return;
          const node = [...walkWorkspaceNodes(rootDocument)].find(
            (candidate) => candidate.id === target.nodeId,
          );
          uploadImages(
            target.nodeId,
            files,
            target.path,
            node?.type === "image_node" ? nodeImages(node).length : 0,
          );
        }}
      />
      <header
        inert={!!playback}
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

        <h1
          className="min-w-0 flex-1 truncate text-sm font-medium"
          title={currentCanvas ? canvasNodeTitle(currentCanvas) : projectTitle}
        >
          {currentCanvas ? canvasNodeTitle(currentCanvas) : projectTitle}
        </h1>

        <div role="group" aria-label="편집 기록" className="flex gap-1">
          <button
            type="button"
            onClick={undo}
            disabled={!canUndo}
            title="실행 취소 (Ctrl+Z)"
            aria-label="실행 취소"
            aria-keyshortcuts="Control+Z Meta+Z"
            className={iconButtonClassName}
          >
            <Image
              src="/icons/undo.png"
              alt=""
              aria-hidden="true"
              width={24}
              height={24}
              unoptimized
              draggable={false}
              className="pointer-events-none h-5 w-5 object-contain opacity-80 select-none"
            />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!canRedo}
            title="다시 실행 (Ctrl+Shift+Z / Ctrl+Y)"
            aria-label="다시 실행"
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
            className={iconButtonClassName}
          >
            <Image
              src="/icons/redo.png"
              alt=""
              aria-hidden="true"
              width={24}
              height={24}
              unoptimized
              draggable={false}
              className="pointer-events-none h-5 w-5 object-contain opacity-80 select-none"
            />
          </button>
          <button
            type="button"
            onClick={deleteSelection}
            disabled={selectionCount === 0}
            aria-label={
              selectionCount > 0
                ? `선택 삭제 (${selectionCount}개)`
                : "선택 삭제"
            }
            title={
              selectionCount > 0
                ? selectionDescription
                : "선택 삭제 (X / Delete)"
            }
            aria-keyshortcuts="X Delete Backspace"
            className={iconButtonClassName}
          >
            <Image
              src="/icons/trash.png"
              alt=""
              aria-hidden="true"
              width={24}
              height={24}
              unoptimized
              draggable={false}
              className="pointer-events-none h-5 w-5 object-contain opacity-80 select-none"
            />
          </button>
        </div>

        <div
          role="group"
          aria-label="확대·축소"
          className="flex items-center rounded-lg border border-rule bg-white"
        >
          <button
            type="button"
            onClick={() => zoomBy(0.8)}
            aria-label="축소"
            title="축소 (−)"
            aria-keyshortcuts="Minus"
            className={zoomButtonClassName}
          >
            <MinusIcon />
          </button>
          <button
            type="button"
            onClick={fitCanvas}
            title="화면 맞춤 (0)"
            aria-keyshortcuts="0"
            className="h-8 min-w-14 px-1 text-xs text-bark-soft tabular-nums hover:bg-mist focus-visible:outline-2 focus-visible:outline-moss-deep"
          >
            <span className="sr-only">화면 맞춤, 현재 </span>
            {Math.round(camera.zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => zoomBy(1.25)}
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
            onClick={() => void saveWorkspace()}
            disabled={
              isSaving ||
              imageUploads.isUploading ||
              hasConflict ||
              !hasUnsavedChanges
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
            onClick={openSearch}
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
      {hasConflict && (
        <ConflictPanel
          busy={conflictBusy}
          onDownload={exportDocument}
          onLoadServer={loadServerVersion}
          onOverwrite={() => void overwriteServerVersion()}
        />
      )}
      {currentCanvas && (
        <nav
          aria-label="작업 공간 경로"
          className="flex shrink-0 items-center gap-3 overflow-x-auto border-b border-rule-soft bg-paper px-4 py-2 text-xs"
        >
          <button
            type="button"
            onClick={() => navigateCanvas(canvasPath.slice(0, activeDepth - 1))}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-mist px-2.5 py-1.5 font-medium text-bark-soft hover:bg-mist-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep"
          >
            <ArrowLeftIcon size={14} />
            상위 작업 공간
          </button>
          <ol className="flex shrink-0 items-center gap-2 text-lichen">
            <li>
              <button
                type="button"
                onClick={() => navigateCanvas([])}
                title={projectTitle}
                className="max-w-44 truncate rounded-sm align-middle hover:text-bark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep"
              >
                {projectTitle}
              </button>
            </li>
            {trail.map((node, index) => (
              <li key={node.id} className="flex items-center gap-2">
                <span aria-hidden="true">/</span>
                {index === activeDepth - 1 ? (
                  <span
                    aria-current="location"
                    title={canvasNodeTitle(node)}
                    className="max-w-44 truncate font-medium text-bark"
                  >
                    {canvasNodeTitle(node)}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      navigateCanvas(canvasPath.slice(0, index + 1))
                    }
                    title={canvasNodeTitle(node)}
                    className="max-w-44 truncate rounded-sm hover:text-bark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep"
                  >
                    {canvasNodeTitle(node)}
                  </button>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="contents" inert={!!playback}>
        <WorkspaceMenu
          key={canvasKey}
          canvas={workspace.canvas}
          onExport={exportAs}
          onTimelapse={() => void openTimelapse()}
          onViewChange={changeView}
          tags={rootDocument.tags ?? []}
          tagUsage={countTagUsage(rootDocument)}
          onTagRename={renameTagById}
          onTagRecolor={recolorTagById}
          onTagDelete={deleteTagById}
          onApply={(canvas) => {
            if (gestureRef.current)
              return "드래그를 마친 뒤 다시 시도해주세요.";
            const result = applyCanvasSettings(workspace, canvas);
            if (result.error) return result.error;
            dispatchHistory({ type: "commit" });
            setWorkspace(() => result.document!);
            return null;
          }}
        />
      </div>
      {/* 뷰포트  */}
      <div
        className="relative flex min-h-0 flex-1"
        onContextMenu={(event) => {
          // 작업 영역에서는 브라우저 우클릭 메뉴를 막는다. 글을 쓰는 칸은 붙여넣기·맞춤법 때문에 둔다.
          if (
            event.target instanceof Element &&
            event.target.closest("input, textarea, [contenteditable='true']")
          )
            return;
          event.preventDefault();
        }}
      >
        <div className="contents" inert={!!playback}>
          <WorkspaceToolbar
            onAddTextNode={addTextNode}
            onAddImageNode={() => addNode("image_node")}
            onAddCanvasNode={() => addNode("canvas_node")}
            onAddLinkNode={() => addNode("link_node")}
            onAddChecklistNode={() => addNode("checklist_node")}
            canvasDepthLimit={activeDepth >= MAX_CANVAS_DEPTH}
            tool={tool}
            onToolChange={changeTool}
          />
          {tool === "pen" && (
            <DrawOptions
              color={pen.color}
              width={pen.width}
              onColor={(color) => changePen({ color })}
              onWidth={(width) => changePen({ width })}
              onReturnToCanvas={() =>
                viewportRef.current?.focus({ preventScroll: true })
              }
            />
          )}
        </div>
        <div
          ref={viewportRef}
          tabIndex={-1}
          className="relative min-h-0 flex-1 overflow-clip outline-none"
          style={{
            backgroundColor: shown.canvas.infinite
              ? "var(--color-field)"
              : undefined,
            backgroundImage:
              shown.canvas.infinite && showGrid ? gridImage : undefined,
            backgroundSize: gridTile,
            backgroundPosition: `${camera.x}px ${camera.y}px`,
            cursor: isPanning
              ? "grabbing"
              : spaceHeld
                ? "grab"
                : cutDraft || (ctrlHeld && tool === "select" && !playback)
                  ? KNIFE_CURSOR
                  : connectionDraft || tool === "pen"
                    ? "crosshair"
                    : tool === "eraser"
                      ? "none"
                      : "default",
          }}
          role="region"
          aria-roledescription="캔버스"
          aria-label={`${currentCanvas ? canvasNodeTitle(currentCanvas) : projectTitle} 캔버스, 노드 ${workspace.nodes.length}개`}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = playback ? "none" : "copy";
          }}
          onDrop={dropImages}
          onPointerDownCapture={startPan}
          onPointerDown={tool === "select" ? startMarquee : startDrawing}
          onPointerMove={(event) => {
            if (event.ctrlKey !== ctrlHeld) setCtrlHeld(event.ctrlKey);
            lastPointerRef.current = {
              clientX: event.clientX,
              clientY: event.clientY,
            };
            if (tool === "eraser")
              setEraserPointer({ x: event.clientX, y: event.clientY });
            moveGesture(event);
          }}
          onPointerLeave={() => {
            lastPointerRef.current = null;
            setEraserPointer(null);
          }}
          onContextMenu={openContextMenuAt}
          onMouseDownCapture={keepTextSelection}
          onPointerUp={endGesture}
          onPointerCancel={endGesture}
          onLostPointerCapture={endGesture}
          onAuxClick={(event) => {
            if (event.button === 1) event.preventDefault();
          }}
        >
          {/* 유한 캔버스 바탕: 점이 흐려지지 않게 확대·축소 변환 밖에서 화면 픽셀로 그린다. */}
          {!shown.canvas.infinite && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 bg-field shadow-card"
              style={{
                width: shown.canvas.width * camera.zoom,
                height: shown.canvas.height * camera.zoom,
                backgroundImage: showGrid ? gridImage : undefined,
                backgroundSize: gridTile,
                transform: `translate(${camera.x}px, ${camera.y}px)`,
              }}
            />
          )}
          {/* 캔버스 */}
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{
              width: shown.canvas.infinite ? 0 : shown.canvas.width,
              height: shown.canvas.infinite ? 0 : shown.canvas.height,
              transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.zoom})`,
            }}
          >
            <DrawingLayer
              strokes={shown.drawing?.strokes ?? []}
              draft={drawDraft}
            />
            <GroupLayer
              document={shown}
              joinTargetId={joinTargetId}
              selectedGroupIds={wholeGroups}
              interactive={tool === "select" && !playback}
              onTabPointerDown={startGroupDrag}
              onSelectMembers={(groupId) => {
                setSelectedNodeIds(
                  shown.nodes
                    .filter((item) => item.groupId === groupId)
                    .map((item) => item.id),
                );
                setSelectedConnectionId(null);
              }}
              onRename={(groupId, title) =>
                applyDocumentChange((root, path) =>
                  renameGroup(root, path, groupId, title),
                )
              }
            />
            <ConnectionLayer
              canvas={shown.canvas}
              nodes={shown.nodes}
              connections={shown.connections}
              draft={connectionDraft}
              selectedConnectionId={selectedConnectionId}
              zoom={camera.zoom}
              onSelect={selectConnection}
              dimmedNodeIds={dimmedNodeIds}
              cutIds={cutDraft?.hits}
            />

            {shown.nodes.map((node) => {
              const frame = {
                selected: selectedNodeIds.includes(node.id),
                showSelection:
                  selectedNodeIds.includes(node.id) &&
                  !(node.groupId && wholeGroups.includes(node.groupId)),
                zoom: camera.zoom,
                showPorts:
                  connectionDraft?.source.nodeId === node.id ||
                  connectionDraft?.hoveredNodeId === node.id,
                activePort:
                  connectionDraft?.source.nodeId === node.id
                    ? connectionDraft.source.side
                    : connectionDraft?.target?.nodeId === node.id
                      ? connectionDraft.target.side
                      : null,
                onConnectStart: startNodeConnection,
                onSelect: selectNode,
                onDragStart: startNodeDrag,
                onResizeStart: startNodeResize,
                onChange: updateTextNode,
                onEditStart: beginTextEdit,
                onEditEnd: endTextEdit,
                tags: (node.tags ?? []).flatMap((id) => {
                  const tag = tagsById.get(id);
                  return tag ? [tag] : [];
                }),
                searchState: searchAnchors
                  ? searchAnchors.has(node.id)
                    ? ("match" as const)
                    : ("dimmed" as const)
                  : ("none" as const),
                highlighted: highlightedNodeId === node.id,
                onTagLens: openTagLens,
                onToggleTodo: toggleTodoNode,
              };
              return node.type === "text_node" ? (
                <TextNodeView key={node.id} {...frame} node={node} />
              ) : node.type === "link_node" ? (
                <LinkNodeView
                  key={node.id}
                  {...frame}
                  node={node}
                  loading={linkPreviews.states[node.id]?.loading ?? false}
                  error={linkPreviews.states[node.id]?.error ?? ""}
                  onSetUrl={setLinkUrl}
                />
              ) : node.type === "canvas_node" ? (
                <CanvasNodeView
                  key={node.id}
                  {...frame}
                  node={node}
                  onOpen={openCanvas}
                  searchCount={nestedSearchCounts?.get(node.id) ?? 0}
                />
              ) : node.type === "checklist_node" ? (
                <ChecklistNodeView
                  key={node.id}
                  {...frame}
                  node={node}
                  view={buildChecklist(shown, node.id)}
                  onToggleNode={toggleTodoNode}
                  onAddItem={(text) => addChecklistItemTo(node.id, text)}
                  onEditItem={(itemId, patch) =>
                    editChecklistItemIn(node.id, itemId, patch)
                  }
                  onRemoveItem={(itemId) =>
                    removeChecklistItemFrom(node.id, itemId)
                  }
                  onMakeTodos={makeTodos}
                  onFocusNode={focusNodeById}
                />
              ) : (
                <ImageNodeView
                  key={node.id}
                  {...frame}
                  node={node}
                  projectId={projectId}
                  upload={imageUploads.states[node.id]}
                  onChooseImage={chooseImage}
                  onOpenImage={openImageViewer}
                />
              );
            })}
            {cutDraft && cutDraft.points.length > 1 && (
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 z-20 overflow-visible"
                width={1}
                height={1}
                fill="none"
              >
                <polyline
                  data-cut-line=""
                  points={cutDraft.points
                    .map((point) => `${point.x},${point.y}`)
                    .join(" ")}
                  stroke="var(--color-bark-soft)"
                  strokeWidth={1.5}
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            )}
            {selectionRect && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-20 border border-moss-deep bg-moss/15"
                style={{
                  left: selectionRect.x,
                  top: selectionRect.y,
                  width: selectionRect.width,
                  height: selectionRect.height,
                  borderWidth: 1 / camera.zoom,
                }}
              />
            )}
          </div>
          {!playback && (
            <button
              type="button"
              onClick={fitCanvas}
              aria-label="화면 맞춤"
              title="화면 맞춤 (0)"
              aria-keyshortcuts="0"
              onPointerDown={(event) => event.stopPropagation()}
              className="absolute bottom-4 left-4 z-40 grid h-10 w-10 place-items-center rounded-xl border border-rule bg-white/95 text-bark-soft shadow-card backdrop-blur hover:bg-mist focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep active:bg-mist-deep"
            >
              <FitIcon size={20} />
            </button>
          )}
          {contextMenu && (
            <NodeContextMenu
              left={contextMenu.left}
              top={contextMenu.top}
              label={contextMenu.kind === "text" ? "글자 메뉴" : "작업 메뉴"}
              items={contextMenuItems(contextMenu)}
              onSelect={runMenuAction}
              onClose={closeContextMenu}
              keepFocus={contextMenu.kind === "text"}
            />
          )}
          {connectMenu && (
            <ConnectNodeMenu
              heading="이어서 만들기"
              left={connectMenu.left}
              top={connectMenu.top}
              canvasDisabled={activeDepth >= MAX_CANVAS_DEPTH}
              onPick={createConnectedNode}
              onClose={closeConnectMenu}
            />
          )}
          {addMenu && (
            <ConnectNodeMenu
              heading="노드 추가"
              left={addMenu.left}
              top={addMenu.top}
              canvasDisabled={activeDepth >= MAX_CANVAS_DEPTH}
              onPick={addNodeFromMenu}
              onClose={closeAddMenu}
            />
          )}
          {searchOpen && (
            <SearchPanel
              inputRef={searchInputRef}
              query={searchQuery}
              onQueryChange={(query) => {
                setSearchQuery(query);
                setSearchActive(null);
              }}
              results={searchResults}
              total={search?.total ?? 0}
              truncated={search?.truncated ?? false}
              settled={debouncedQuery === searchQuery}
              tags={rootDocument.tags ?? []}
              activeIndex={searchActive}
              onActiveChange={setSearchActive}
              onPick={pickSearchResult}
              onClose={closeSearch}
              at={searchAt}
              scopeCount={searchScope?.nodeIds.length ?? null}
              onWiden={() => setSearchScope(null)}
              onDismiss={dismissSearch}
            />
          )}
          {tool !== "select" && (
            // 그리기 중에는 노드 위를 덮어 노드 선택·드래그 대신 그림 입력만 받는다.
            <div aria-hidden="true" className="absolute inset-0 z-30" />
          )}
          {playback && (
            <>
              {/* 재생 중에는 캔버스 입력을 받지 않는다(가운데 버튼·Space 끌기로 둘러보기는 된다). */}
              <div
                aria-hidden="true"
                className="absolute inset-0 z-30"
                onPointerDown={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onContextMenu={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                }}
              />
              <TimelapsePlayer
                state={playback}
                index={timelapseIndex}
                onIndex={setTimelapseIndex}
                onClose={closeTimelapse}
              />
            </>
          )}
          {tool === "eraser" && eraserPointer && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed z-40 rounded-full border border-bark-soft/60 bg-white/30"
              style={{
                left: eraserPointer.x - ERASER_RADIUS,
                top: eraserPointer.y - ERASER_RADIUS,
                width: ERASER_RADIUS * 2,
                height: ERASER_RADIUS * 2,
              }}
            />
          )}
          {notice && (
            <div className="pointer-events-none absolute inset-x-0 bottom-6 flex justify-center px-4">
              <p
                role="status"
                className="pointer-events-auto rounded-lg bg-bark px-4 py-2.5 text-sm text-white shadow-float"
              >
                {notice}
              </p>
            </div>
          )}
        </div>
        {viewerNode && (
          <ImageViewer
            key={viewerNode.id}
            projectId={projectId}
            title={viewerNode.title}
            images={viewerImages}
            index={Math.min(viewerIndex, viewerImages.length - 1)}
            onIndexChange={setViewerIndex}
            onCaption={(index, caption) =>
              captionImage(viewerNode.id, index, caption)
            }
            onRemove={(index) => removeImageAt(viewerNode.id, index)}
            onClose={() => setViewerNodeId(null)}
          />
        )}
        <div className="contents" inert={!!playback}>
          <WorkspaceProperties
            infinite={!!workspace.canvas.infinite}
            open={propertiesOpen}
            node={selectedNode}
            selectionCount={selectedNodeIds.length}
            uploading={
              selectedNode
                ? (imageUploads.states[selectedNode.id]?.uploading ?? false)
                : false
            }
            onToggle={() => setPropertiesOpen((open) => !open)}
            onChange={updateTextNode}
            onTransform={updateNodeTransform}
            onEditStart={beginTextEdit}
            onEditEnd={endTextEdit}
            onChooseImage={chooseImage}
            onOpenImage={openImageViewer}
            onRemoveImage={removeNodeImage}
            onTextStyle={updateTextStyle}
            onSetLinkUrl={setLinkUrl}
            linkLoading={
              selectedNode?.type === "link_node"
                ? (linkPreviews.states[selectedNode.id]?.loading ?? false)
                : false
            }
            onDelete={deleteSelection}
            canvasNodes={workspace.nodes}
            selectedConnection={selectedConnection}
            onConnectionColor={setConnectionColor}
            tags={rootDocument.tags ?? []}
            selectedNodes={workspace.nodes.filter((item) =>
              selectedNodeIds.includes(item.id),
            )}
            onTagAdd={addTagToNodes}
            onTagRemove={removeTagFromNodes}
            onTagRecolor={recolorTagById}
            onRoleChange={(nodeIds, role) =>
              applyDocumentChange((root, path) =>
                setRole(root, path, nodeIds, role),
              )
            }
            onTodoDone={toggleTodoNode}
            onReturnToCanvas={() =>
              viewportRef.current?.focus({ preventScroll: true })
            }
          />
        </div>
      </div>
    </main>
  );
}
