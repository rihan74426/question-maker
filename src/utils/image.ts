import { ALLOWED_OCR_MIMES, MAX_OCR_BYTES, MAX_OCR_EDGE_PX } from '../ai/contract';

export interface DownscaledImageResult {
  dataUrl: string;
  width: number;
  height: number;
  mimeType: string;
}

/**
 * Validates JPEG/PNG/WebP under 5 MB and downscales client-side to a max 2000px edge
 * before sending to /api/ai/vision so low-end phones upload quickly.
 */
export async function validateAndDownscaleOCRImage(file: File): Promise<DownscaledImageResult> {
  if (!ALLOWED_OCR_MIMES.has(file.type)) {
    throw new Error('Please choose a JPEG, PNG, or WebP photo.');
  }
  if (file.size > MAX_OCR_BYTES) {
    throw new Error('This photo is larger than 5 MB. Please take a closer photo or crop it.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode this image. Please try another photo.'));
    el.src = rawDataUrl;
  });

  const maxSide = Math.max(img.naturalWidth || img.width, img.naturalHeight || img.height);
  if (maxSide <= MAX_OCR_EDGE_PX) {
    return {
      dataUrl: rawDataUrl,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      mimeType: file.type,
    };
  }

  const scale = MAX_OCR_EDGE_PX / maxSide;
  const targetW = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
  const targetH = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      dataUrl: rawDataUrl,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      mimeType: file.type,
    };
  }
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const outMime = file.type === 'image/png' ? 'image/png' : file.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const quality = outMime === 'image/png' ? undefined : 0.86;
  const downscaledUrl = canvas.toDataURL(outMime, quality);

  return {
    dataUrl: downscaledUrl,
    width: targetW,
    height: targetH,
    mimeType: outMime,
  };
}
