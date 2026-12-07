"use client";

import { useEffect, useRef, useState } from "react";
import { spaceBelongsToControl } from "./keyboard-targets";

/**
 * 누르고 있는 Ctrl·Space. Ctrl이면 포인터를 칼 모양으로 보여 주고,
 * Space면 왼쪽 드래그가 화면 이동이 된다(글을 입력하는 중에는 제외).
 */
export function useHeldKeys() {
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [ctrlHeld, setCtrlHeld] = useState(false);
  // 포인터 이벤트 처리 중에 바로 읽는 값(렌더를 기다리지 않는다).
  const spaceHeldRef = useRef(false);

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

  return { ctrlHeld, setCtrlHeld, spaceHeld, spaceHeldRef };
}
