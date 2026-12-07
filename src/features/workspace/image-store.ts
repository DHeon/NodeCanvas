import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { IMAGE_GRACE_MS, planImageSweep } from "./image-cleanup";
import { referencedImageIds } from "./project-archive";
import type { WorkspaceDocument } from "./types";

/**
 * 사진 저장소. 사진을 저장하고 읽고 지우는 코드는 모두 이 파일만 거친다.
 * 지금은 사진 내용을 DB(image_asset.data)에 두지만, 배포할 때 S3·R2 같은 저장소로 옮기면
 * 이 파일의 함수 안쪽만 바꾸면 된다. 크기 정보(id·가로·세로·용량)는 어느 쪽이든 DB에 남는다.
 */

export type ImageInfo = {
  id: string;
  width: number;
  height: number;
  byteLength: number;
};

export type NewImage = {
  data: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  byteLength: number;
};

const INFO = { id: true, width: true, height: true, byteLength: true } as const;

/** 사진 하나를 프로젝트에 저장한다. */
export async function saveImage(
  projectId: string,
  image: NewImage,
): Promise<ImageInfo> {
  return prisma.imageAsset.create({
    data: { projectId, ...image },
    select: INFO,
  });
}

/**
 * 여러 사진을 정해 둔 id로 저장한다(프로젝트 불러오기).
 * 프로젝트를 만드는 트랜잭션 안에서 부르면 같이 성공하거나 같이 취소된다.
 */
export async function saveImages(
  projectId: string,
  images: (NewImage & { id: string })[],
  db: Prisma.TransactionClient = prisma,
): Promise<void> {
  for (const image of images)
    await db.imageAsset.create({ data: { ...image, projectId } });
}

/** 주인이 맞을 때만 사진 내용을 돌려준다. 없거나 남의 것이면 null. */
export async function readImage(
  projectId: string,
  imageId: string,
  ownerId: string,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const asset = await prisma.imageAsset.findFirst({
    where: { id: imageId, projectId, project: { ownerId } },
    select: { data: true },
  });
  return asset ? Uint8Array.from(asset.data) : null;
}

/** 이 프로젝트에 실제로 있는 사진들의 크기 정보. 없는 id는 빠진다. */
export async function findImageInfo(
  projectId: string,
  ownerId: string,
  imageIds: string[],
): Promise<ImageInfo[]> {
  if (!imageIds.length) return [];
  return prisma.imageAsset.findMany({
    where: { id: { in: imageIds }, projectId, project: { ownerId } },
    select: INFO,
  });
}

/**
 * 저장이 끝난 문서를 보고 쓰지 않는 사진을 정리한다. 문서에서 빠진 사진은 빠진 시각을 적고,
 * 7일(IMAGE_GRACE_MS)이 지나면 지운다. 그 사이 다시 쓰이면 시각을 비운다. 지운 장 수를 돌려준다.
 */
export async function sweepProjectImages(
  projectId: string,
  document: WorkspaceDocument,
  now = new Date(),
): Promise<number> {
  const assets = await prisma.imageAsset.findMany({
    where: { projectId },
    select: { id: true, detachedAt: true },
  });
  const plan = planImageSweep(
    assets,
    new Set(referencedImageIds(document)),
    now,
  );
  if (plan.reattach.length)
    await prisma.imageAsset.updateMany({
      where: { projectId, id: { in: plan.reattach } },
      data: { detachedAt: null },
    });
  if (plan.detach.length)
    await prisma.imageAsset.updateMany({
      where: { projectId, id: { in: plan.detach }, detachedAt: null },
      data: { detachedAt: now },
    });
  if (!plan.remove.length) return 0;
  // 지우는 순간 다시 쓰이기 시작한 사진은 남기도록 빠진 시각을 한 번 더 확인한다.
  const removed = await prisma.imageAsset.deleteMany({
    where: {
      projectId,
      id: { in: plan.remove },
      detachedAt: { lt: new Date(now.getTime() - IMAGE_GRACE_MS) },
    },
  });
  return removed.count;
}

/** 프로젝트에 지금 남아 있는 사진 id(타임랩스에서 지운 사진을 건너뛸 때 쓴다). */
export async function listProjectImageIds(
  projectId: string,
): Promise<string[]> {
  const assets = await prisma.imageAsset.findMany({
    where: { projectId },
    select: { id: true },
  });
  return assets.map((asset) => asset.id);
}

/**
 * 지워진 프로젝트의 사진을 정리한다. 프로젝트를 지운 뒤에 부른다.
 * DB에 둘 때는 프로젝트를 지우면 사진 줄도 같이 지워지므로 할 일이 없다.
 * 다른 저장소로 옮기면 여기서 그 프로젝트의 파일을 지운다.
 */
export async function removeProjectImages(projectId: string): Promise<void> {
  void projectId;
}
