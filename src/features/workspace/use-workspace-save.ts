"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import type { WorkspaceDocument } from "./types";
import { useAutosave } from "./use-autosave";
import { sameValue } from "./timelapse";
import {
  loadWorkspaceDocument,
  saveWorkspaceChanges,
  saveWorkspaceDocument,
  WorkspaceSaveError,
} from "./workspace-save-client";

const timeFormat = new Intl.DateTimeFormat("ko", {
  hour: "2-digit",
  minute: "2-digit",
});

type WorkspaceSaveOptions = {
  projectId: string;
  initialDocument: WorkspaceDocument;
  initialVersion: number;
  /** 지금 편집 중인 루트 문서. */
  document: WorkspaceDocument;
  /** 드래그 중에는 저장하지 않는다. */
  gestureRef: RefObject<unknown>;
  /** 업로드가 끝나야 이미지가 문서에 들어가므로 그동안 저장을 미룬다. */
  isUploading: boolean;
};

/**
 * 편집기의 서버 저장: 자동 저장, 지금 저장, 버전 충돌, 닫을 때 남은 변경 보내기.
 * 브라우저 저장소에는 문서를 남기지 않는다.
 */
export function useWorkspaceSave({
  projectId,
  initialDocument,
  initialVersion,
  document: rootDocument,
  gestureRef,
  isUploading,
}: WorkspaceSaveOptions) {
  const [savedDocument, setSavedDocument] = useState(initialDocument);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  // 통신·서버 오류처럼 다시 시도하면 될 수 있는 실패인지. 400·401·403·404는 아니다.
  const [saveRetryable, setSaveRetryable] = useState(true);
  const [hasConflict, setHasConflict] = useState(false);
  const [conflictBusy, setConflictBusy] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const savingRef = useRef(false);
  const documentVersionRef = useRef(initialVersion);
  const unconfirmedSaveRef = useRef<{
    document: WorkspaceDocument;
    version: number;
  } | null>(null);
  const hasUnsavedChanges = rootDocument !== savedDocument;

  // 자동 저장이 끝나기 전에 닫으면 경고한다.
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
  // 바뀐 부분만 보내므로 큰 문서도 브라우저의 64KB 제한 안에 들어간다.
  const exitSaveRef = useRef({
    pending: false,
    base: savedDocument,
    document: rootDocument,
  });
  useEffect(() => {
    exitSaveRef.current = {
      pending: hasUnsavedChanges && !hasConflict && !isSaving,
      base: savedDocument,
      document: rootDocument,
    };
  });
  useEffect(() => {
    return () => {
      const { pending, base, document } = exitSaveRef.current;
      if (!pending || unconfirmedSaveRef.current) return;
      void saveWorkspaceChanges(
        projectId,
        base,
        document,
        documentVersionRef.current,
        { keepalive: true },
      ).catch(() => {
        // 화면이 이미 사라졌으므로 알릴 곳이 없다. 다음에 열 때 서버 버전이 기준이 된다.
      });
    };
  }, [projectId]);

  async function saveWorkspace({ overwrite = false } = {}) {
    if (
      savingRef.current ||
      gestureRef.current ||
      (hasConflict && !overwrite) ||
      !hasUnsavedChanges
    )
      return;
    if (isUploading) {
      // 자동 저장은 업로드가 끝나면 다시 시도한다.
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setSaveError("");
    const documentToSave = rootDocument;
    // 서버의 documentVersionRef 버전 문서. 바뀐 부분은 이 문서를 기준으로 계산한다.
    let base = savedDocument;

    try {
      // 응답을 놓친 저장은 사용자 재시도 시에만 서버 상태를 확인한다.
      const previous = unconfirmedSaveRef.current;
      if (previous) {
        const server = await loadWorkspaceDocument(projectId);
        if (
          server.documentVersion === previous.version + 1 &&
          sameValue(server.document, previous.document)
        ) {
          documentVersionRef.current = server.documentVersion;
          base = previous.document;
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
      // 덮어쓰기는 서버 문서가 기준이 아니므로 문서 전체를 보낸다.
      const version = overwrite
        ? await saveWorkspaceDocument(projectId, documentToSave, versionToSave)
        : await saveWorkspaceChanges(
            projectId,
            base,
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
    isBusy: () => savingRef.current || !!gestureRef.current || isUploading,
  });

  /** 충돌 뒤 "서버 버전 불러오기": 이 화면의 저장 못 한 편집을 버리고 새로 연다. */
  function loadServerVersion() {
    if (
      window.confirm(
        "서버 버전을 불러오면 이 화면에서 저장하지 못한 편집 내용은 사라집니다. 계속할까요?",
      )
    )
      window.location.reload();
  }

  /** 충돌 뒤 "덮어쓰기": 서버의 최신 버전을 기준으로 지금 화면의 내용을 저장한다. */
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

  return {
    hasUnsavedChanges,
    isSaving,
    saveError,
    hasConflict,
    conflictBusy,
    saveStatus,
    saveWorkspace,
    loadServerVersion,
    overwriteServerVersion,
  };
}
