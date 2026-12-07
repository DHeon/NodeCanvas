import { z } from "zod";

import { getSession } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { appOrigins } from "@/lib/app-origins";
import { createWorkspace } from "@/features/workspace/create-workspace";
import { workspaceDocumentSchema } from "@/features/workspace/workspace-schema";
import { walkWorkspaceNodes } from "@/features/workspace/workspace-tree";
import { nodeImages } from "@/features/workspace/image-gallery";
import { recordHistory } from "@/features/workspace/history-server";
import { applySavePatch } from "@/features/workspace/save-patch";
import {
  findImageInfo,
  sweepProjectImages,
} from "@/features/workspace/image-store";
import type { WorkspaceDocument } from "@/features/workspace/types";

export const runtime = "nodejs";

const saveDocumentSchema = z.strictObject({
  document: workspaceDocumentSchema,
  expectedVersion: z.number().int().min(0).max(2147483646),
});

// 바뀐 부분: 항목 키(예: "node|경로|ID")와 새 값, 그리고 지운 항목 키. 값은 얹은 뒤 문서 전체로 검사한다.
const entryKeySchema = z.string().min(1).max(400);
const patchDocumentSchema = z.strictObject({
  patch: z.strictObject({
    set: z.array(z.tuple([entryKeySchema, z.unknown()])).max(200000),
    del: z.array(entryKeySchema).max(200000),
  }),
  expectedVersion: z.number().int().min(0).max(2147483646),
});

type DocumentRouteContext = {
  params: Promise<{
    projectId: string;
  }>;
};

export async function GET(_request: Request, { params }: DocumentRouteContext) {
  try {
    const session = await getSession();

    if (!session) {
      return Response.json(
        { message: "로그인이 필요합니다." },
        { status: 401 },
      );
    }

    const { projectId } = await params;
    const idResult = z.uuid().safeParse(projectId);

    if (!idResult.success) {
      return Response.json(
        { message: "프로젝트 ID 형식이 올바르지 않습니다." },
        { status: 400 },
      );
    }

    const project = await prisma.project.findFirst({
      where: {
        id: idResult.data,
        ownerId: session.user.id,
      },
      select: {
        id: true,
        title: true,
        document: true,
        updatedAt: true,
        documentVersion: true,
      },
    });

    if (!project) {
      return Response.json(
        { message: "프로젝트를 찾을 수 없습니다." },
        { status: 404 },
      );
    }

    const result = workspaceDocumentSchema.safeParse(
      project.document === null ? createWorkspace() : project.document,
    );

    if (!result.success) {
      return Response.json(
        { message: "저장된 문서의 형식이 올바르지 않습니다." },
        { status: 500 },
      );
    }

    return Response.json(
      {
        projectId: project.id,
        title: project.title,
        document: result.data,
        updatedAt: project.updatedAt.toISOString(),
        documentVersion: project.documentVersion,
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error("작업 공간 조회 실패:", error);

    return Response.json(
      { message: "작업 공간을 불러오지 못했습니다." },
      { status: 500 },
    );
  }
}

type WriteRequest =
  | { ok: true; userId: string; projectId: string; body: unknown }
  | { ok: false; response: Response };

/** 저장 요청 공통 검사: 로그인, Origin, 프로젝트 ID, JSON 본문. */
async function readWriteRequest(
  request: Request,
  { params }: DocumentRouteContext,
): Promise<WriteRequest> {
  const session = await getSession(); // 세션 확인

  if (!session) {
    return {
      ok: false,
      response: Response.json(
        { message: "로그인이 필요합니다." },
        { status: 401 },
      ),
    };
  }

  // 인증과 같은 허용 목록으로 저장 요청의 Origin을 검증한다.
  const origin = request.headers.get("origin");
  if (!origin || !appOrigins.includes(origin)) {
    return {
      ok: false,
      response: Response.json(
        { message: "허용되지 않은 요청입니다." },
        { status: 403 },
      ),
    };
  }

  const { projectId } = await params;
  const idResult = z.uuid().safeParse(projectId);

  if (!idResult.success) {
    //uuid 형식인가 확인
    return {
      ok: false,
      response: Response.json(
        { message: "프로젝트 ID 형식이 올바르지 않습니다." },
        { status: 400 },
      ),
    };
  }

  const contentType = request.headers //json 형식인가 확인
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    return {
      ok: false,
      response: Response.json(
        { message: "JSON 형식으로 요청해주세요." },
        { status: 415 },
      ),
    };
  }

  try {
    return {
      ok: true,
      userId: session.user.id,
      projectId: idResult.data,
      body: await request.json(),
    };
  } catch {
    return {
      ok: false,
      response: Response.json(
        { message: "JSON을 해석할 수 없습니다." },
        { status: 400 },
      ),
    };
  }
}

/** 문서의 사진이 모두 이 프로젝트에 올린 것이고 크기 정보가 맞는지. */
async function imagesBelong(
  document: WorkspaceDocument,
  projectId: string,
  userId: string,
) {
  const images = [...walkWorkspaceNodes(document)].flatMap((node) =>
    node.type === "image_node" ? nodeImages(node) : [],
  );
  const imageIds = [...new Set(images.map((image) => image.id))];
  if (!imageIds.length) return true;
  const assets = await findImageInfo(projectId, userId, imageIds);
  const byId = new Map(assets.map((asset) => [asset.id, asset]));
  return images.every((image) => {
    const asset = byId.get(image.id);
    return (
      !!asset &&
      asset.width === image.width &&
      asset.height === image.height &&
      asset.byteLength === image.byteLength
    );
  });
}

/** 버전이 맞지 않아 저장하지 못했을 때: 프로젝트가 없으면 404, 있으면 409. */
async function versionMismatch(projectId: string, userId: string) {
  const project = await prisma.project.findFirst({
    where: { id: projectId, ownerId: userId },
    select: { id: true },
  });

  if (!project) {
    return Response.json(
      { message: "프로젝트를 찾을 수 없습니다." },
      { status: 404 },
    );
  }

  return Response.json(
    //프로젝트가 존재는 하면 버전이 달라 저장이 안되는 걸로 처리
    {
      message:
        "다른 화면에서 저장된 변경 사항이 있습니다. 현재 작업은 저장되지 않았습니다.",
    },
    { status: 409 },
  );
}

/**
 * 검사를 마친 문서를 expectedVersion일 때만 저장하고 버전을 하나 올린다.
 * previous는 저장 직전 문서(타임랩스 기록용). 버전이 맞을 때만 저장되므로 이 문서가 곧 저장 직전 문서다.
 */
async function commitDocument(
  projectId: string,
  userId: string,
  expectedVersion: number,
  previous: { document: unknown } | null,
  document: WorkspaceDocument,
) {
  if (!(await imagesBelong(document, projectId, userId)))
    return Response.json(
      { message: "프로젝트에 속하지 않거나 올바르지 않은 이미지입니다." },
      { status: 400 },
    );

  const saved = await prisma.project.updateMany({
    //실제 저장
    where: {
      id: projectId,
      ownerId: userId,
      documentVersion: expectedVersion, //현재 문서에서 저장할 시점에서의 버전으로 업데이트를 해달라고함.
    },
    data: {
      document,
      documentVersion: {
        increment: 1,
      },
    },
  });

  if (saved.count === 0) return versionMismatch(projectId, userId);

  if (previous)
    await recordHistory(
      projectId,
      previous.document,
      document,
      expectedVersion + 1,
    ).catch((error) => console.error("타임랩스 기록 실패:", error));

  // 사진 정리도 부가 일이라 실패해도 저장은 그대로 두고 다음 저장 때 다시 한다.
  await sweepProjectImages(projectId, document).catch((error) =>
    console.error("사진 정리 실패:", error),
  );

  return Response.json(
    {
      message: "저장했습니다.",
      documentVersion: expectedVersion + 1,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

function findAtVersion(projectId: string, userId: string, version: number) {
  return prisma.project.findFirst({
    where: { id: projectId, ownerId: userId, documentVersion: version },
    select: { document: true },
  });
}

/** 문서 전체 저장. 덮어쓰기와, 바뀐 부분만으로는 같은 문서를 만들 수 없을 때 쓴다. */
export async function PUT(request: Request, context: DocumentRouteContext) {
  try {
    const input = await readWriteRequest(request, context);
    if (!input.ok) return input.response;
    const { userId, projectId } = input;

    const result = saveDocumentSchema.safeParse(input.body); //json 데이터 무결성 검사

    if (!result.success) {
      return Response.json(
        {
          message: "작업 공간 데이터가 올바르지 않습니다.",
          issues: result.error.issues,
        },
        { status: 400 },
      );
    }

    const { document, expectedVersion } = result.data;
    const previous = await findAtVersion(projectId, userId, expectedVersion);
    return await commitDocument(
      projectId,
      userId,
      expectedVersion,
      previous,
      document,
    );
  } catch (error) {
    console.error("작업 공간 저장 실패:", error);

    return Response.json(
      { message: "작업 공간을 저장하지 못했습니다." },
      { status: 500 },
    );
  }
}

/**
 * 바뀐 부분만 저장. expectedVersion의 저장된 문서에 patch를 얹어 새 문서를 만들고,
 * 전체 저장과 같은 검사를 거쳐 저장한다.
 */
export async function PATCH(request: Request, context: DocumentRouteContext) {
  try {
    const input = await readWriteRequest(request, context);
    if (!input.ok) return input.response;
    const { userId, projectId } = input;

    const result = patchDocumentSchema.safeParse(input.body);

    if (!result.success) {
      return Response.json(
        {
          message: "작업 공간 데이터가 올바르지 않습니다.",
          issues: result.error.issues,
        },
        { status: 400 },
      );
    }

    const { patch, expectedVersion } = result.data;
    const previous = await findAtVersion(projectId, userId, expectedVersion);
    if (!previous) return await versionMismatch(projectId, userId);

    const base = workspaceDocumentSchema.safeParse(
      previous.document ?? createWorkspace(),
    );
    if (!base.success) {
      // 저장된 문서가 지금 형식에 맞지 않으면 바뀐 부분을 얹을 수 없다. 브라우저가 전체 저장으로 다시 보낸다.
      return Response.json(
        { message: "바뀐 부분을 얹을 수 없습니다. 문서 전체를 보내주세요." },
        { status: 422 },
      );
    }

    const next = workspaceDocumentSchema.safeParse(
      applySavePatch(base.data, patch),
    );

    if (!next.success) {
      return Response.json(
        {
          message: "작업 공간 데이터가 올바르지 않습니다.",
          issues: next.error.issues,
        },
        { status: 400 },
      );
    }

    return await commitDocument(
      projectId,
      userId,
      expectedVersion,
      previous,
      next.data,
    );
  } catch (error) {
    console.error("작업 공간 저장 실패:", error);

    return Response.json(
      { message: "작업 공간을 저장하지 못했습니다." },
      { status: 500 },
    );
  }
}
