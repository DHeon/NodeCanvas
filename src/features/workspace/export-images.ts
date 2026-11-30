/** 내보내기에 쓸 프로젝트 이미지(서버에는 webp)를 받아 그림으로 푼다. 하나라도 못 받으면 오류. */
export async function fetchImageBitmaps(
  projectId: string,
  ids: readonly string[],
): Promise<Map<string, ImageBitmap>> {
  const bitmaps = new Map<string, ImageBitmap>();
  for (const id of ids) {
    const response = await fetch(`/api/projects/${projectId}/images/${id}`);
    if (!response.ok) throw new Error(String(response.status));
    bitmaps.set(id, await createImageBitmap(await response.blob()));
  }
  return bitmaps;
}

/** 워드·노션이 모두 여는 PNG로 바꾼다(webp는 워드가 열지 못한다). */
export async function bitmapToPng(bitmap: ImageBitmap): Promise<Uint8Array> {
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  return new Uint8Array(await (await canvasBlob(canvas)).arrayBuffer());
}

export function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("toBlob"))),
      "image/png",
    ),
  );
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  // 일부 브라우저는 클릭 직후 주소를 지우면 내려받기를 놓친다.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
