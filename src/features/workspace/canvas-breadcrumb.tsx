"use client";

import { ArrowLeftIcon } from "./icons";
import type { CanvasNode } from "./types";
import { canvasNodeTitle } from "./workspace-tree";

type CanvasBreadcrumbProps = {
  projectTitle: string;
  /** 맨 위부터 지금 열린 하위 캔버스까지의 캔버스 노드. */
  trail: readonly CanvasNode[];
  /** 경로에서 몇 단계까지 남기고 이동할지(0이면 맨 위 공간). */
  onNavigate: (depth: number) => void;
};

/** 하위 캔버스 안에 있을 때 보이는 경로 줄: 상위 공간으로, 프로젝트 / 캔버스 / …. */
export default function CanvasBreadcrumb({
  projectTitle,
  trail,
  onNavigate,
}: CanvasBreadcrumbProps) {
  const depth = trail.length;
  return (
    <nav
      aria-label="작업 공간 경로"
      className="flex shrink-0 items-center gap-3 overflow-x-auto border-b border-rule-soft bg-paper px-4 py-2 text-xs"
    >
      <button
        type="button"
        onClick={() => onNavigate(depth - 1)}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-mist px-2.5 py-1.5 font-medium text-bark-soft hover:bg-mist-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep"
      >
        <ArrowLeftIcon size={14} />
        상위 작업 공간
      </button>
      <ol className="flex shrink-0 items-center gap-2 text-lichen">
        <li>
          <button
            type="button"
            onClick={() => onNavigate(0)}
            title={projectTitle}
            className="max-w-44 truncate rounded-sm align-middle hover:text-bark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-moss-deep"
          >
            {projectTitle}
          </button>
        </li>
        {trail.map((node, index) => (
          <li key={node.id} className="flex items-center gap-2">
            <span aria-hidden="true">/</span>
            {index === depth - 1 ? (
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
                onClick={() => onNavigate(index + 1)}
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
  );
}
