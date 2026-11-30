import type {
  ConnectionEndpoint,
  ConnectionSide,
  NodeConnection,
  Point,
  WorkspaceDocument,
  WorkspaceNode,
} from "./types";

export const CONNECTION_SNAP_RADIUS = 18; // 화면 기준 px
export const MAX_CONNECTIONS = 3000;

export const CONNECTION_SIDES: ConnectionSide[] = [
  "top",
  "right",
  "bottom",
  "left",
];

const directions: Record<ConnectionSide, Point> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

export function getConnectionPoint(
  node: WorkspaceNode,
  side: ConnectionSide,
): Point {
  const { x, y } = node.position;
  switch (side) {
    case "top":
      return { x: x + node.width / 2, y };
    case "right":
      return { x: x + node.width, y: y + node.height / 2 };
    case "bottom":
      return { x: x + node.width / 2, y: y + node.height };
    case "left":
      return { x, y: y + node.height / 2 };
  }
}

export function getConnectionPath(
  start: Point,
  end: Point,
  sourceSide: ConnectionSide,
  targetSide?: ConnectionSide,
): string {
  const length = Math.min(
    160,
    Math.max(30, Math.hypot(end.x - start.x, end.y - start.y) * 0.3),
  );
  const source = directions[sourceSide];
  const target = targetSide ? directions[targetSide] : { x: 0, y: 0 };
  return `M ${start.x} ${start.y} C ${start.x + source.x * length} ${start.y + source.y * length}, ${end.x + target.x * length} ${end.y + target.y * length}, ${end.x} ${end.y}`;
}

// 방향 표시가 없는 선이므로 같은 두 점의 역방향 연결도 중복으로 본다.
export function getConnectionKey(
  connection: Pick<NodeConnection, "source" | "target">,
): string {
  return [
    `${connection.source.nodeId}:${connection.source.side}`,
    `${connection.target.nodeId}:${connection.target.side}`,
  ]
    .sort()
    .join("|");
}

// 캔버스 거리 × 확대율 = 화면 거리. 확대율에 관계없이 같은 범위에서 붙는다.
export function findConnectionTarget(
  nodes: WorkspaceNode[],
  connections: NodeConnection[],
  source: ConnectionEndpoint,
  pointer: Point,
  zoom: number,
  hoveredNodeId: string | null = null,
): ConnectionEndpoint | null {
  if (
    zoom <= 0 ||
    !Number.isFinite(zoom) ||
    connections.length >= MAX_CONNECTIONS
  )
    return null;

  const existingKeys = new Set(connections.map(getConnectionKey));
  let nearest: ConnectionEndpoint | null = null;
  let nearestDistance = CONNECTION_SNAP_RADIUS;
  for (const node of nodes) {
    // 노드 위에서는 그 노드의 점만 찾는다. 뒤에 겹친 노드로 연결하지 않는다.
    if (
      node.id === source.nodeId ||
      (hoveredNodeId && node.id !== hoveredNodeId)
    )
      continue;
    for (const side of CONNECTION_SIDES) {
      const target = { nodeId: node.id, side };
      if (existingKeys.has(getConnectionKey({ source, target }))) continue;
      const point = getConnectionPoint(node, side);
      const distance =
        Math.hypot(point.x - pointer.x, point.y - pointer.y) * zoom;
      if (distance <= nearestDistance) {
        nearest = target;
        nearestDistance = distance;
      }
    }
  }
  return nearest;
}

export type ConnectionLineStyle = "curved" | "orthogonal";

const ORTHOGONAL_STUB = 24; // 연결점에서 수직으로 빠져나오는 길이
const ORTHOGONAL_RADIUS = 8; // 꺾이는 모서리의 둥근 정도

// 가로 기준으로 계산한 뒤 세로 연결은 x·y를 바꿔 같은 규칙을 쓴다.
const transposeSide: Record<ConnectionSide, ConnectionSide> = {
  right: "bottom",
  bottom: "right",
  left: "top",
  top: "left",
};
const swap = (point: Point): Point => ({ x: point.y, y: point.x });
const isHorizontal = (side: ConnectionSide) =>
  side === "left" || side === "right";

function orthogonalPoints(
  start: Point,
  end: Point,
  sourceSide: ConnectionSide,
  targetSide?: ConnectionSide,
): Point[] {
  if (!isHorizontal(sourceSide)) {
    return orthogonalPoints(
      swap(start),
      swap(end),
      transposeSide[sourceSide],
      targetSide && transposeSide[targetSide],
    ).map(swap);
  }
  const out = directions[sourceSide].x;
  const a = { x: start.x + out * ORTHOGONAL_STUB, y: start.y };
  if (!targetSide) {
    // 끌고 있는 미리보기: 한 번 꺾어 포인터까지.
    return [start, a, { x: a.x, y: end.y }, end];
  }
  const into = directions[targetSide];
  const b = {
    x: end.x + into.x * ORTHOGONAL_STUB,
    y: end.y + into.y * ORTHOGONAL_STUB,
  };
  if (!isHorizontal(targetSide)) {
    // 가로로 나가 세로로 들어간다: 모서리 하나.
    return [start, a, { x: b.x, y: a.y }, b, end];
  }
  if (into.x === out) {
    // 두 연결점이 같은 쪽을 보면 더 바깥쪽 세로선으로 감싼다.
    const x = out > 0 ? Math.max(a.x, b.x) : Math.min(a.x, b.x);
    return [start, { x, y: start.y }, { x, y: end.y }, end];
  }
  if ((b.x - a.x) * out >= 0) {
    // 마주 보는 방향: 가운데에서 한 번 세로로 꺾는다.
    const midX = (a.x + b.x) / 2;
    return [start, { x: midX, y: start.y }, { x: midX, y: end.y }, end];
  }
  // 뒤쪽으로 돌아가야 하면 두 노드 사이 높이로 우회한다.
  const midY = (a.y + b.y) / 2;
  return [start, a, { x: a.x, y: midY }, { x: b.x, y: midY }, b, end];
}

/** 점 목록을 같은 점·일직선 점을 걸러낸 뒤 모서리를 살짝 둥글린 경로로 만든다. */
function roundedPolyline(points: Point[]): string {
  const clean: Point[] = [];
  for (const point of points) {
    const last = clean.at(-1);
    if (last && last.x === point.x && last.y === point.y) continue;
    const before = clean.at(-2);
    if (
      before &&
      last &&
      ((before.x === last.x && last.x === point.x) ||
        (before.y === last.y && last.y === point.y))
    )
      clean[clean.length - 1] = point;
    else clean.push(point);
  }
  let path = `M ${clean[0].x} ${clean[0].y}`;
  for (let index = 1; index < clean.length - 1; index++) {
    const previous = clean[index - 1];
    const corner = clean[index];
    const next = clean[index + 1];
    const inLength = Math.hypot(corner.x - previous.x, corner.y - previous.y);
    const outLength = Math.hypot(next.x - corner.x, next.y - corner.y);
    const radius = Math.min(ORTHOGONAL_RADIUS, inLength / 2, outLength / 2);
    const from = {
      x: corner.x - ((corner.x - previous.x) / inLength) * radius,
      y: corner.y - ((corner.y - previous.y) / inLength) * radius,
    };
    const to = {
      x: corner.x + ((next.x - corner.x) / outLength) * radius,
      y: corner.y + ((next.y - corner.y) / outLength) * radius,
    };
    path += ` L ${from.x} ${from.y} Q ${corner.x} ${corner.y} ${to.x} ${to.y}`;
  }
  const last = clean.at(-1)!;
  return `${path} L ${last.x} ${last.y}`;
}

const CURVE_SAMPLES = 32;

/** getStyledConnectionPath와 같은 모양을 꺾은선 점 목록으로(교차 판정용). 90도 선의 둥근 모서리는 무시한다. */
export function getConnectionPolyline(
  style: ConnectionLineStyle | undefined,
  start: Point,
  end: Point,
  sourceSide: ConnectionSide,
  targetSide?: ConnectionSide,
): Point[] {
  if (style === "orthogonal")
    return orthogonalPoints(start, end, sourceSide, targetSide);
  const length = Math.min(
    160,
    Math.max(30, Math.hypot(end.x - start.x, end.y - start.y) * 0.3),
  );
  const source = directions[sourceSide];
  const target = targetSide ? directions[targetSide] : { x: 0, y: 0 };
  const c1 = {
    x: start.x + source.x * length,
    y: start.y + source.y * length,
  };
  const c2 = { x: end.x + target.x * length, y: end.y + target.y * length };
  const points: Point[] = [];
  for (let index = 0; index <= CURVE_SAMPLES; index++) {
    const t = index / CURVE_SAMPLES;
    const u = 1 - t;
    points.push({
      x:
        u * u * u * start.x +
        3 * u * u * t * c1.x +
        3 * u * t * t * c2.x +
        t * t * t * end.x,
      y:
        u * u * u * start.y +
        3 * u * u * t * c1.y +
        3 * u * t * t * c2.y +
        t * t * t * end.y,
    });
  }
  return points;
}

/** 캔버스의 선 모양 설정에 따라 곡선 또는 90도로 꺾이는 경로. */
export function getStyledConnectionPath(
  style: ConnectionLineStyle | undefined,
  start: Point,
  end: Point,
  sourceSide: ConnectionSide,
  targetSide?: ConnectionSide,
): string {
  return style === "orthogonal"
    ? roundedPolyline(orthogonalPoints(start, end, sourceSide, targetSide))
    : getConnectionPath(start, end, sourceSide, targetSide);
}

/**
 * 여러 출발점을 한 대상 연결점에 잇는다(다중 선택 연결).
 * 대상 노드 자신, 이미 있는 연결, 없는 노드는 조용히 건너뛰고 한도를 넘는 몫만 따로 센다.
 */
export function connectSourcesToTarget(
  connections: readonly NodeConnection[],
  nodeIds: ReadonlySet<string>,
  sources: readonly ConnectionEndpoint[],
  target: ConnectionEndpoint,
  makeId: () => string,
  limit = MAX_CONNECTIONS,
): { added: NodeConnection[]; skippedForLimit: number } {
  const added: NodeConnection[] = [];
  let skippedForLimit = 0;
  if (!nodeIds.has(target.nodeId)) return { added, skippedForLimit };
  const keys = new Set(connections.map(getConnectionKey));
  for (const source of sources) {
    if (source.nodeId === target.nodeId || !nodeIds.has(source.nodeId))
      continue;
    const key = getConnectionKey({ source, target });
    if (keys.has(key)) continue;
    if (connections.length + added.length >= limit) {
      skippedForLimit++;
      continue;
    }
    keys.add(key);
    added.push({ id: makeId(), source, target });
  }
  return { added, skippedForLimit };
}

/**
 * 새 노드가 시작점(from)을 바라보는 변. 놓은 자리(to)가 가로·세로 중 더 멀리 떨어진 쪽으로 정한다.
 * 오른쪽에 놓으면 새 노드의 왼쪽, 아래에 놓으면 위쪽 연결점에 잇는다. 같은 거리면 가로를 따른다.
 */
export function facingSide(from: Point, to: Point): ConnectionSide {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? "left" : "right";
  return dy >= 0 ? "top" : "bottom";
}

/** 노드의 그 변 연결점이 anchor에 오도록 하는 왼쪽 위 좌표. */
export function positionForPort(
  anchor: Point,
  side: ConnectionSide,
  width: number,
  height: number,
): Point {
  if (side === "left") return { x: anchor.x, y: anchor.y - height / 2 };
  if (side === "right")
    return { x: anchor.x - width, y: anchor.y - height / 2 };
  if (side === "top") return { x: anchor.x - width / 2, y: anchor.y };
  return { x: anchor.x - width / 2, y: anchor.y - height };
}

/** 새 노드를 넣고 출발점들을 그 노드의 한 변에 잇는다. 한 번의 문서 변경(실행 취소 한 단계)으로 쓴다. */
export function appendConnectedNode(
  document: WorkspaceDocument,
  node: WorkspaceNode,
  sources: readonly ConnectionEndpoint[],
  side: ConnectionSide,
  makeId: () => string,
): { document: WorkspaceDocument; skippedForLimit: number } {
  const nodes = [...document.nodes, node];
  const { added, skippedForLimit } = connectSourcesToTarget(
    document.connections,
    new Set(nodes.map((candidate) => candidate.id)),
    sources,
    { nodeId: node.id, side },
    makeId,
  );
  return {
    document: {
      ...document,
      nodes,
      connections: added.length
        ? [...document.connections, ...added]
        : document.connections,
    },
    skippedForLimit,
  };
}
