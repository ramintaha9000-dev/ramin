export type EnhancePreset = 'normal' | 'bright' | 'high-contrast';

export interface CropRectNorm {
  x: number;      // 0..1
  y: number;      // 0..1
  width: number;  // 0..1
  height: number; // 0..1
}

export interface ImageEditOptions {
  rotateDeg?: 0 | 90 | 180 | 270;
  crop?: CropRectNorm | null;
  enhancePreset?: EnhancePreset;
}

export interface DecodedPhoto {
  dataUrl: string;
  width: number;
  height: number;
  autoRotatedDeg: 0 | 90 | 180 | 270;
}

export interface PreprocessedDocumentImage {
  displayDataUrl: string;
  ocrCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  skewDegrees: number;
}

const SUPPORTED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export function validateImageFile(file: File): void {
  const mime = file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const validExt = ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
  if (mime && !SUPPORTED_MIME_TYPES.has(mime) && !validExt) {
    throw new Error('فرمت عکس پشتیبانی نمی‌شود. لطفاً عکس JPG، PNG یا WEBP انتخاب کنید.');
  }
}

export function releaseCanvas(canvas: HTMLCanvasElement | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('خطا در باز کردن فایل تصویر'));
    img.src = src;
  });
}

async function yieldToMainThread(): Promise<void> {
  await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
}

async function decodeSafelyToCanvas(fileOrUrl: File | Blob | string): Promise<HTMLCanvasElement> {
  if (fileOrUrl instanceof File) {
    validateImageFile(fileOrUrl);
  }

  const maxDecodeDim = 2200;

  if (typeof fileOrUrl !== 'string' && 'createImageBitmap' in window) {
    try {
      const probe = await createImageBitmap(fileOrUrl, { imageOrientation: 'from-image' });
      const scale = Math.min(1, maxDecodeDim / Math.max(probe.width, probe.height));
      const targetW = Math.max(1, Math.round(probe.width * scale));
      const targetH = Math.max(1, Math.round(probe.height * scale));
      probe.close();

      const bitmap = await createImageBitmap(fileOrUrl, {
        imageOrientation: 'from-image',
        resizeWidth: targetW,
        resizeHeight: targetH,
        resizeQuality: 'high',
      });

      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0);
        bitmap.close();
        return canvas;
      }
      bitmap.close();
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const src =
    typeof fileOrUrl === 'string'
      ? fileOrUrl
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error('خطا در خواندن فایل عکس'));
          reader.readAsDataURL(fileOrUrl);
        });

  const img = await loadImageElement(src);
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;
  const scale = Math.min(1, maxDecodeDim / Math.max(rawW, rawH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rawW * scale));
  canvas.height = Math.max(1, Math.round(rawH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('خطا در پردازش تصویر');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function rotateCanvasRightAngles(
  source: HTMLCanvasElement,
  deg: 0 | 90 | 180 | 270
): HTMLCanvasElement {
  if (deg === 0) return source;
  const out = document.createElement('canvas');
  const swap = deg === 90 || deg === 270;
  out.width = swap ? source.height : source.width;
  out.height = swap ? source.width : source.height;
  const ctx = out.getContext('2d');
  if (!ctx) return source;

  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}

/**
 * Detects if a photo is rotated 90 degrees sideways by comparing horizontal vs
 * vertical text-line projection variance on dark ink pixels.
 */
function detectSidewaysOrientation(canvas: HTMLCanvasElement): 0 | 90 {
  const maxProbe = 260;
  const scale = Math.min(1, maxProbe / Math.max(canvas.width, canvas.height));
  const w = Math.max(40, Math.round(canvas.width * scale));
  const h = Math.max(40, Math.round(canvas.height * scale));

  const probe = document.createElement('canvas');
  probe.width = w;
  probe.height = h;
  const ctx = probe.getContext('2d');
  if (!ctx) return 0;

  ctx.drawImage(canvas, 0, 0, w, h);
  const pixels = ctx.getImageData(0, 0, w, h).data;

  const gray = new Uint8Array(w * h);
  let total = 0;
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const lum = (pixels[p] * 77 + pixels[p + 1] * 150 + pixels[p + 2] * 29) >> 8;
    gray[i] = lum;
    total += lum;
  }

  const threshold = Math.max(35, (total / gray.length) * 0.78);
  const rowCounts = new Float64Array(h);
  const colCounts = new Float64Array(w);

  for (let y = 4; y < h - 4; y++) {
    for (let x = 4; x < w - 4; x++) {
      if (gray[y * w + x] < threshold) {
        rowCounts[y]++;
        colCounts[x]++;
      }
    }
  }

  const variance = (arr: Float64Array): number => {
    let mean = 0;
    for (let i = 0; i < arr.length; i++) mean += arr[i];
    mean /= arr.length;
    let v = 0;
    for (let i = 0; i < arr.length; i++) {
      const d = arr[i] - mean;
      v += d * d;
    }
    return v / arr.length;
  };

  const horizVar = variance(rowCounts);
  const vertVar = variance(colCounts);
  releaseCanvas(probe);

  // Only auto-rotate 90deg when vertical line structure clearly dominates (>1.75x)
  return vertVar > horizVar * 1.75 && vertVar > 12 ? 90 : 0;
}

/**
 * Decodes, auto-orients, and prepares a crisp upright preview image for the ImageEditor.
 */
export async function decodeAndOrientPhoto(
  fileOrUrl: File | Blob | string
): Promise<DecodedPhoto> {
  const baseCanvas = await decodeSafelyToCanvas(fileOrUrl);
  const autoDeg = detectSidewaysOrientation(baseCanvas);
  const oriented = rotateCanvasRightAngles(baseCanvas, autoDeg);

  // Fit working preview up to 1600px max edge for fast editing without memory bloat
  const maxEdge = 1600;
  const scale = Math.min(1, maxEdge / Math.max(oriented.width, oriented.height));
  const outW = Math.round(oriented.width * scale);
  const outH = Math.round(oriented.height * scale);

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = outW;
  finalCanvas.height = outH;
  const ctx = finalCanvas.getContext('2d');
  if (!ctx) throw new Error('خطا در آماده‌سازی تصویر');
  ctx.drawImage(oriented, 0, 0, outW, outH);

  const dataUrl = finalCanvas.toDataURL('image/jpeg', 0.92);

  if (oriented !== baseCanvas) releaseCanvas(oriented);
  releaseCanvas(baseCanvas);
  releaseCanvas(finalCanvas);

  return {
    dataUrl,
    width: outW,
    height: outH,
    autoRotatedDeg: autoDeg,
  };
}

function estimateSkewAngle(sourceCanvas: HTMLCanvasElement): number {
  const probeW = 320;
  const scale = probeW / sourceCanvas.width;
  const probeH = Math.max(100, Math.round(sourceCanvas.height * scale));

  const probe = document.createElement('canvas');
  probe.width = probeW;
  probe.height = probeH;
  const pCtx = probe.getContext('2d');
  if (!pCtx) return 0;

  pCtx.drawImage(sourceCanvas, 0, 0, probeW, probeH);
  const imgData = pCtx.getImageData(0, 0, probeW, probeH).data;

  const gray = new Uint8Array(probeW * probeH);
  let sum = 0;
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const lum = (imgData[p] * 77 + imgData[p + 1] * 150 + imgData[p + 2] * 29) >> 8;
    gray[i] = lum;
    sum += lum;
  }
  const threshold = Math.max(40, (sum / gray.length) * 0.78);
  const ink = new Uint8Array(probeW * probeH);
  for (let i = 0; i < gray.length; i++) {
    ink[i] = gray[i] < threshold ? 1 : 0;
  }

  let bestAngle = 0;
  let bestScore = -1;
  const cx = probeW / 2;
  const cy = probeH / 2;

  for (let deg = -4.5; deg <= 4.5; deg += 0.5) {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const rowCounts = new Int32Array(probeH);

    for (let y = 8; y < probeH - 8; y += 2) {
      for (let x = 8; x < probeW - 8; x += 2) {
        if (!ink[y * probeW + x]) continue;
        const ry = Math.round((y - cy) * cosA - (x - cx) * sinA + cy);
        if (ry >= 0 && ry < probeH) {
          rowCounts[ry]++;
        }
      }
    }

    let variance = 0;
    for (let y = 0; y < probeH; y++) {
      const c = rowCounts[y];
      variance += c * c;
    }

    if (variance > bestScore) {
      bestScore = variance;
      bestAngle = deg;
    }
  }

  releaseCanvas(probe);
  return Math.abs(bestAngle) >= 0.8 ? -bestAngle : 0;
}

function rotateCanvasWhiteBg(source: HTMLCanvasElement, angleDeg: number): HTMLCanvasElement {
  if (Math.abs(angleDeg) < 0.5) return source;
  const out = document.createElement('canvas');
  out.width = source.width;
  out.height = source.height;
  const ctx = out.getContext('2d');
  if (!ctx) return source;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.translate(out.width / 2, out.height / 2);
  ctx.rotate((angleDeg * Math.PI) / 180);
  ctx.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}

/**
 * Applies user's rotate/crop/lighting edits, straightens tilt, removes speckle noise,
 * normalizes shadows, and outputs both the clean display image and high-contrast OCR canvas.
 */
export async function preprocessDocumentImage(
  sourceUrl: string,
  edits: ImageEditOptions = {}
): Promise<PreprocessedDocumentImage> {
  const img = await loadImageElement(sourceUrl);
  const rawW = img.naturalWidth || img.width;
  const rawH = img.naturalHeight || img.height;

  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = rawW;
  baseCanvas.height = rawH;
  const bCtx = baseCanvas.getContext('2d');
  if (!bCtx) throw new Error('خطا در ساخت بوم تصویر');
  bCtx.drawImage(img, 0, 0);

  await yieldToMainThread();

  // 1. Apply manual rotation
  const rotated = rotateCanvasRightAngles(baseCanvas, edits.rotateDeg ?? 0);
  if (rotated !== baseCanvas) releaseCanvas(baseCanvas);

  // 2. Apply crop if provided
  let cropped = rotated;
  if (edits.crop) {
    const cx = Math.max(0, Math.min(0.95, edits.crop.x));
    const cy = Math.max(0, Math.min(0.95, edits.crop.y));
    const cw = Math.max(0.05, Math.min(1 - cx, edits.crop.width));
    const ch = Math.max(0.05, Math.min(1 - cy, edits.crop.height));

    const sx = Math.round(cx * rotated.width);
    const sy = Math.round(cy * rotated.height);
    const sw = Math.max(40, Math.round(cw * rotated.width));
    const sh = Math.max(40, Math.round(ch * rotated.height));

    cropped = document.createElement('canvas');
    cropped.width = sw;
    cropped.height = sh;
    const cCtx = cropped.getContext('2d');
    if (cCtx) {
      cCtx.drawImage(rotated, sx, sy, sw, sh, 0, 0, sw, sh);
    }
    releaseCanvas(rotated);
  }

  // 3. Normalize display resolution (max 1500px width) + straighten minor skew
  const dispScale = Math.min(1, 1500 / cropped.width);
  const dispW = Math.round(cropped.width * dispScale);
  const dispH = Math.round(cropped.height * dispScale);

  const dispCanvas = document.createElement('canvas');
  dispCanvas.width = dispW;
  dispCanvas.height = dispH;
  const dCtx = dispCanvas.getContext('2d');
  if (!dCtx) throw new Error('خطا در آماده‌سازی نمایش تصویر');

  const preset = edits.enhancePreset ?? 'normal';
  if (preset === 'bright') {
    dCtx.filter = 'brightness(1.14) contrast(1.16)';
  } else if (preset === 'high-contrast') {
    dCtx.filter = 'brightness(1.18) contrast(1.38)';
  }
  dCtx.drawImage(cropped, 0, 0, dispW, dispH);
  dCtx.filter = 'none';
  releaseCanvas(cropped);

  await yieldToMainThread();

  const skewDegrees = estimateSkewAngle(dispCanvas);
  const straightened = rotateCanvasWhiteBg(dispCanvas, skewDegrees);
  if (straightened !== dispCanvas) releaseCanvas(dispCanvas);

  const displayDataUrl = straightened.toDataURL('image/jpeg', 0.9);

  // 4. Build OCR canvas (target ~1800px width for small Persian text & dots, capped height for memory safety)
  const targetOcrW = Math.min(2000, Math.max(1400, straightened.width));
  let ocrScale = targetOcrW / straightened.width;
  if (straightened.height * ocrScale > 2800) {
    ocrScale = 2800 / straightened.height;
  }
  const ocrW = Math.max(100, Math.round(straightened.width * ocrScale));
  const ocrH = Math.max(100, Math.round(straightened.height * ocrScale));

  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = ocrW;
  ocrCanvas.height = ocrH;
  const oCtx = ocrCanvas.getContext('2d', { willReadFrequently: true });
  if (!oCtx) throw new Error('خطا در پردازش متن تصویر');

  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(straightened, 0, 0, ocrW, ocrH);
  releaseCanvas(straightened);

  await yieldToMainThread();

  const imageData = oCtx.getImageData(0, 0, ocrW, ocrH);
  const data = imageData.data;
  const pixelCount = ocrW * ocrH;
  const lum = new Uint8Array(pixelCount);

  // Grayscale
  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    lum[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }

  // Light 3x3 speckle noise reduction (preserves edges while removing isolated grain)
  const denoised = new Uint8Array(pixelCount);
  for (let y = 0; y < ocrH; y++) {
    for (let x = 0; x < ocrW; x++) {
      const idx = y * ocrW + x;
      if (x === 0 || y === 0 || x === ocrW - 1 || y === ocrH - 1) {
        denoised[idx] = lum[idx];
        continue;
      }
      const center = lum[idx];
      const avg4 =
        (lum[idx - 1] + lum[idx + 1] + lum[idx - ocrW] + lum[idx + ocrW]) >> 2;
      denoised[idx] = Math.abs(center - avg4) > 38 ? (center + avg4) >> 1 : center;
    }
  }

  await yieldToMainThread();

  // Percentile contrast stretch (2%-98%)
  const hist = new Uint32Array(256);
  for (let i = 0; i < pixelCount; i++) hist[denoised[i]]++;

  let lowClip = 0;
  let highClip = 255;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= pixelCount * 0.02) {
      lowClip = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= pixelCount * 0.98) {
      highClip = v;
      break;
    }
  }

  const span = Math.max(24, highClip - lowClip);
  const gamma = preset === 'high-contrast' ? 0.78 : preset === 'bright' ? 0.85 : 0.92;
  const stretched = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const norm = ((denoised[i] - lowClip) * 255) / span;
    const clamped = norm < 0 ? 0 : norm > 255 ? 255 : norm;
    stretched[i] = Math.round(Math.pow(clamped / 255, gamma) * 255);
  }

  // Gentle unsharp mask for Persian dots & digits
  for (let y = 0; y < ocrH; y++) {
    for (let x = 0; x < ocrW; x++) {
      const idx = y * ocrW + x;
      let val = stretched[idx];
      if (x > 0 && y > 0 && x < ocrW - 1 && y < ocrH - 1) {
        const neighbors =
          stretched[idx - 1] +
          stretched[idx + 1] +
          stretched[idx - ocrW] +
          stretched[idx + ocrW];
        const blur = (val * 4 + neighbors) / 8;
        const sharp = val + (val - blur) * 0.7;
        val = sharp < 0 ? 0 : sharp > 255 ? 255 : Math.round(sharp);
      }
      const p = idx * 4;
      data[p] = val;
      data[p + 1] = val;
      data[p + 2] = val;
      data[p + 3] = 255;
    }
  }

  oCtx.putImageData(imageData, 0, 0);

  return {
    displayDataUrl,
    ocrCanvas,
    width: ocrW,
    height: ocrH,
    skewDegrees,
  };
}
