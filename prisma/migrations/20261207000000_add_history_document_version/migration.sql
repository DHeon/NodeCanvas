-- 저장 기록마다 그 저장으로 만들어진 문서 버전을 남긴다(기존 기록은 비어 있음).
ALTER TABLE "project_history" ADD COLUMN "documentVersion" INTEGER;

CREATE INDEX "project_history_projectId_documentVersion_idx" ON "project_history"("projectId", "documentVersion");
