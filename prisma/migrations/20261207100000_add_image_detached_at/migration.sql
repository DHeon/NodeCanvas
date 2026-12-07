-- 문서에서 빠진 사진에 빠진 시각을 적고, 7일이 지나면 저장할 때 지운다.
ALTER TABLE "image_asset" ADD COLUMN "detachedAt" TIMESTAMP(3);

-- 지금 이미 문서에 없는 사진은 오늘부터 7일을 센다.
UPDATE "image_asset" AS a
SET "detachedAt" = CURRENT_TIMESTAMP
WHERE NOT EXISTS (
  SELECT 1 FROM "project" AS p
  WHERE p."id" = a."projectId" AND p."document"::text LIKE '%' || a."id"::text || '%'
);
