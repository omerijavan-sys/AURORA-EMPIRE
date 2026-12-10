/** Small JPEG data URL of an image blob, for the vault list. */
export async function makeThumbnail(blob: Blob, size = 144): Promise<string | undefined> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = size / Math.max(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas.toDataURL("image/jpeg", 0.7);
  } catch {
    return undefined;
  }
}
