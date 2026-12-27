import { ALLOWED_OCR_MIMES, MAX_OCR_BYTES, MAX_OCR_EDGE_PX } from '../ai/contract';

export interface DownscaledImageResult {
  dataUrl: string;
  width: number;
  height: number;
  mimeType: string;
}

const OCR_TARGET_MAX_EDGE_PX = 1400;
const OCR_COMPRESS_THRESHOLD_BYTES = 450 * 1024;

function resolveImageMime(file: File): string | null {
  const lowerType = (file.type || '').toLowerCase();
  if (lowerType === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_OCR_MIMES.has(lowerType)) return lowerType;
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  return null;
}

/**
 * Validates JPEG/PNG/WebP under 5 MB and downscales/compresses client-side to a crisp
 * JPEG (max 1400px edge) before sending to /api/ai/vision so free vision models respond fast.
 */
export async function validateAndDownscaleOCRImage(file: File): Promise<DownscaledImageResult> {
  const detectedMime = resolveImageMime(file);
  if (!detectedMime) {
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

  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  const maxSide = Math.max(naturalW, naturalH);
  const effectiveMaxEdge = Math.min(MAX_OCR_EDGE_PX, OCR_TARGET_MAX_EDGE_PX);

  // Skip re-encoding only when already small enough and already JPEG/WebP
  if (
    maxSide <= effectiveMaxEdge &&
    file.size <= OCR_COMPRESS_THRESHOLD_BYTES &&
    (detectedMime === 'image/jpeg' || detectedMime === 'image/webp')
  ) {
    return {
      dataUrl: rawDataUrl,
      width: naturalW,
      height: naturalH,
      mimeType: detectedMime,
    };
  }

  const scale = maxSide > effectiveMaxEdge ? effectiveMaxEdge / maxSide : 1;
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      dataUrl: rawDataUrl,
      width: naturalW,
      height: naturalH,
      mimeType: detectedMime,
    };
  }
  // Fill white behind transparent PNGs/WebPs so black text stays crisp after JPEG conversion
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const downscaledUrl = canvas.toDataURL('image/jpeg', 0.82);

  return {
    dataUrl: downscaledUrl,
    width: targetW,
    height: targetH,
    mimeType: 'image/jpeg',
  };
}
