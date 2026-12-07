"use client";

import {
  useEffect,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { wheelStaysInRegion } from "./keyboard-targets";
import type { Camera } from "./types";
import { ZOOM_MAX, ZOOM_MIN } from "./workspace-interaction";

/**
 * 캔버스 위 휠: 마우스 휠·Ctrl+휠·핀치는 포인터 자리를 기준으로 확대·축소,
 * 트랙패드 두 손가락 스크롤과 Shift+휠은 화면 이동. 드래그 중에는 무시한다.
 */
export function useCanvasWheel(
  viewportRef: RefObject<HTMLDivElement | null>,
  gestureRef: RefObject<unknown>,
  setCamera: Dispatch<SetStateAction<Camera>>,
) {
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
  }, [viewportRef, gestureRef, setCamera]);
}
