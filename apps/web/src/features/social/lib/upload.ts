/** The API takes JPEG or PNG up to 5 MB and 12 megapixels, so every photo is re-encoded here first (WebP included). */
export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const MAX_EDGE = 1600;
const MAX_BYTES = 5 * 1024 * 1024;

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function fitWithin(width: number, height: number, maxEdge: number): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const toBlob = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('encode failed'))), 'image/jpeg', quality));

/** Draws the cropped part of a loaded picture into a JPEG no larger than the upload limits. EXIF rotation is applied by the browser. */
export async function renderCrop(source: CanvasImageSource, crop: CropRect, maxEdge = MAX_EDGE): Promise<Blob> {
  const size = fitWithin(crop.width, crop.height, maxEdge);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no canvas');
  // Transparent PNGs become white instead of black once they are JPEG.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, size.width, size.height);
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, crop.x, crop.y, crop.width, crop.height, 0, 0, size.width, size.height);
  for (const quality of [0.86, 0.75, 0.6]) {
    const blob = await toBlob(canvas, quality);
    if (blob.size <= MAX_BYTES) return blob;
  }
  throw new Error('too large');
}
