/**
 * What someone pasted: pictures or text. Copies from Word and Excel carry a picture of the
 * text too, so text wins, unless it is only the name of a copied file.
 */
export function pasteContent<F extends { name: string; type: string }>(files: F[], text: string): { images: F[]; text: string } {
  const images = files.filter((file) => file.type.startsWith("image/"));
  const clean = text.replace(/\r\n?/g, "\n").trim();
  const onlyNames = clean.split("\n").every((line) => files.some((file) => file.name === line.trim()));
  return images.length > 0 && (!clean || onlyNames) ? { images, text: "" } : { images: [], text: clean };
}

const MAX_BYTES = 2 * 1024 * 1024; // the API's limit
const MAX_SIDE = 2000;

export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
}

/** Shrinks a pasted picture to fit the API's limit. Throws when the browser can't read it. */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 5; attempt++) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // Browsers that can't write WebP give a PNG instead
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.9));
      if (blob && blob.size <= MAX_BYTES) return { blob, width: canvas.width, height: canvas.height };
      scale *= 0.7;
    }
  } finally {
    bitmap.close();
  }
  throw new Error("The picture is too big");
}

/** Reads the clipboard for a Paste button. Browsers may ask first, or refuse. */
export async function readClipboard(): Promise<{ images: File[]; text: string }> {
  const files: File[] = [];
  let text = "";
  for (const item of await navigator.clipboard.read()) {
    const image = item.types.find((type) => type.startsWith("image/"));
    if (image) files.push(new File([await item.getType(image)], "", { type: image }));
    if (item.types.includes("text/plain")) text += await (await item.getType("text/plain")).text();
  }
  return pasteContent(files, text);
}
