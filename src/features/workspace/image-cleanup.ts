import { nodeImages, withNodeImages } from "./image-gallery";
import { sameValue, type TimelapseFrame } from "./timelapse";
import type { WorkspaceDocument, WorkspaceNode } from "./types";

/** 문서에서 빠진 사진을 지우기 전에 기다리는 시간. 그 안에 되돌리면 사진이 살아 있다. */
export const IMAGE_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export type ImageSweepPlan = {
  /** 다시 문서에 들어와 지울 날짜를 없앨 사진 */
  reattach: string[];
  /** 이번에 처음 문서에서 빠져 지금 시각을 적을 사진 */
  detach: string[];
  /** 빠진 지 유예 시간이 지나 지울 사진 */
  remove: string[];
};

/** 저장된 문서가 쓰는 사진(referenced)을 보고 프로젝트 사진마다 할 일을 정한다. */
export function planImageSweep(
  assets: readonly { id: string; detachedAt: Date | null }[],
  referenced: ReadonlySet<string>,
  now: Date,
): ImageSweepPlan {
  const plan: ImageSweepPlan = { reattach: [], detach: [], remove: [] };
  for (const asset of assets) {
    if (referenced.has(asset.id)) {
      if (asset.detachedAt) plan.reattach.push(asset.id);
    } else if (!asset.detachedAt) plan.detach.push(asset.id);
    else if (now.getTime() - asset.detachedAt.getTime() > IMAGE_GRACE_MS)
      plan.remove.push(asset.id);
  }
  return plan;
}

/**
 * 타임랩스 장면에서 이미 지운 사진을 건너뛴다. 남은 사진만 보이고, 사진이 모두 사라진
 * 노드는 연결선과 함께 숨긴다. 그래서 바뀐 게 없어진 장면은 빼고 추정 장면 수도 다시 센다.
 */
export function hideMissingImages(
  timelapse: { frames: TimelapseFrame[]; estimatedCount: number },
  live: ReadonlySet<string>,
): { frames: TimelapseFrame[]; estimatedCount: number } {
  const frames: TimelapseFrame[] = [];
  let estimatedCount = 0;
  timelapse.frames.forEach((frame, index) => {
    const document = withoutMissingImages(frame.document, live);
    const previous = frames.at(-1);
    if (index > 0 && previous && sameValue(previous.document, document)) return;
    frames.push({ ...frame, document });
    if (index < timelapse.estimatedCount) estimatedCount++;
  });
  return { frames, estimatedCount };
}

function withoutMissingImages(
  document: WorkspaceDocument,
  live: ReadonlySet<string>,
): WorkspaceDocument {
  const hidden = new Set<string>();
  const nodes: WorkspaceNode[] = [];
  for (const node of document.nodes) {
    if (node.type === "canvas_node") {
      nodes.push({
        ...node,
        document: withoutMissingImages(node.document, live),
      });
      continue;
    }
    if (node.type !== "image_node") {
      nodes.push(node);
      continue;
    }
    const images = nodeImages(node);
    const kept = images.filter((image) => live.has(image.id));
    if (images.length && !kept.length) hidden.add(node.id);
    else
      nodes.push(
        kept.length === images.length ? node : withNodeImages(node, kept),
      );
  }
  return {
    ...document,
    nodes,
    connections: document.connections.filter(
      (line) =>
        !hidden.has(line.source.nodeId) && !hidden.has(line.target.nodeId),
    ),
  };
}
