import { z } from "zod";
import { getSession } from "@/lib/session";
import { readImage } from "@/features/workspace/image-store";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ projectId: string; imageId: string }> },
) {
  try {
    const session = await getSession();
    if (!session) return new Response(null, { status: 401 });
    const { projectId, imageId } = await params;
    if (
      !z.uuid().safeParse(projectId).success ||
      !z.uuid().safeParse(imageId).success
    )
      return new Response(null, { status: 400 });
    const data = await readImage(projectId, imageId, session.user.id);
    if (!data) return new Response(null, { status: 404 });
    return new Response(data, {
      headers: {
        "Content-Type": "image/webp",
        "Content-Length": String(data.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": 'inline; filename="image.webp"',
      },
    });
  } catch (error) {
    console.error("이미지 조회 실패:", error);
    return new Response(null, { status: 500 });
  }
}
