import {
  getConnectionPoint,
  getConnectionPolyline,
  type ConnectionLineStyle,
} from "./connections";
import type { NodeConnection, Point, WorkspaceNode } from "./types";

/** 두 선분이 교차하거나 닿는지. 한 직선 위에 겹치는 경우는 교차로 보지 않는다. */
function segmentsCross(a: Point, b: Point, c: Point, d: Point) {
  const cross = (p: Point, q: Point, r: Point) =>
    (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  if ((d1 === 0 && d2 === 0) || (d3 === 0 && d4 === 0)) return false;
  return d1 * d2 <= 0 && d3 * d4 <= 0;
}

function polylinesCross(first: readonly Point[], second: readonly Point[]) {
  for (let i = 1; i < first.length; i++)
    for (let j = 1; j < second.length; j++)
      if (segmentsCross(first[i - 1], first[i], second[j - 1], second[j]))
        return true;
  return false;
}

/** 칼로 그은 선(캔버스 좌표 점 목록)이 지나간 연결선의 ID. */
export function findCutConnections(
  nodes: readonly WorkspaceNode[],
  connections: readonly NodeConnection[],
  lineStyle: ConnectionLineStyle | undefined,
  cut: readonly Point[],
): string[] {
  if (cut.length < 2) return [];
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  return connections.flatMap((connection) => {
    const source = nodesById.get(connection.source.nodeId);
    const target = nodesById.get(connection.target.nodeId);
    if (!source || !target) return [];
    const line = getConnectionPolyline(
      lineStyle,
      getConnectionPoint(source, connection.source.side),
      getConnectionPoint(target, connection.target.side),
      connection.source.side,
      connection.target.side,
    );
    return polylinesCross(line, cut) ? [connection.id] : [];
  });
}
