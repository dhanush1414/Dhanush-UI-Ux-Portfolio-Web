const MAX_SOURCE = 100_000_000;

export function checkImage(file: File) {
  if (!file.size || file.size > MAX_SOURCE) throw new Error("Choose an image up to 100 MB.");
  if (!file.type.startsWith("image/")) throw new Error("Choose a browser-readable image.");
}

export async function optimizeImage(file: File, cover: boolean): Promise<File[]> {
  checkImage(file);
  const url = URL.createObjectURL(file);
  const image = new Image();
  const canvas = document.createElement("canvas");
  const output: File[] = [];
  try {
    image.src = url;
    try {
      await image.decode();
    } catch {
      throw new Error("This browser could not read the image. Export it as PNG or JPEG.");
    }
    const w = image.naturalWidth;
    const h = image.naturalHeight;
    if (!w || !h) throw new Error("Image dimensions are unavailable.");
    const scale = cover ? Math.min(1, 1600 / Math.max(w, h)) : Math.min(1, 2400 / w);
    const step = cover ? h : Math.max(1, Math.floor(2000 / scale));
    for (let top = 0; top < h; top += step) {
      const slice = Math.min(step, h - top);
      let width = Math.max(1, Math.round(w * scale));
      const limit = cover ? 500_000 : 2_000_000;
      let encoded: Blob | null = null;
      while (!encoded) {
        canvas.width = width;
        canvas.height = Math.max(1, Math.round(slice * scale * width / Math.max(1, Math.round(w * scale))));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Image processing unavailable.");
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(image, 0, top, w, slice, 0, 0, canvas.width, canvas.height);
        for (const quality of [0.92, 0.86, 0.78]) {
          const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/webp", quality));
          if (!blob || blob.type !== "image/webp") throw new Error("WebP export unavailable. Try Chrome or Edge.");
          if (blob.size <= limit) { encoded = blob; break; }
        }
        if (!encoded && width <= 640) throw new Error("Unable to optimize this image.");
        width = Math.max(1, Math.floor(width * 0.85));
      }
      const suffix = step < h ? "-" + String(output.length + 1).padStart(2, "0") : "";
      output.push(new File([encoded], file.name.replace(/\.[^.]+$/, "") + suffix + ".webp", { type: "image/webp" }));
    }
    return output;
  } finally {
    canvas.width = canvas.height = 1;
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
  }
}
