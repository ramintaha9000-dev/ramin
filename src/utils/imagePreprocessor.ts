export interface PreprocessedInvoiceImage {
  displayDataUrl: string;
  ocrCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  skewDegrees: number;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('خطا در باز کردن تصویر فاکتور'));
    img.src = src;
  });
}

async function decodeUprightCanvas(fileOrUrl: File | Blob | string): Promise<HTMLCanvasElement> {
  if (typeof fileOrUrl !== 'string' && 'createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(fileOrUrl, { imageOrientation: 'from-image' });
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
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('خطا در پردازش تصویر');
  ctx.drawImage(img, 0, 0);
  return canvas;
}

/**
 * Estimates slight camera tilt (-4 to +4 deg) using horizontal projection variance
 * of dark ink pixels on a compact thumbnail.
 */
function estimateSkewAngle(sourceCanvas: HTMLCanvasElement): number {
  const probeW = 360;
  const scale = probeW / sourceCanvas.width;
  const probeH = Math.max(120, Math.round(sourceCanvas.height * scale));

  const probe = document.createElement('canvas');
  probe.width = probeW;
  probe.height = probeH;
  const pCtx = probe.getContext('2d');
  if (!pCtx) return 0;

  pCtx.drawImage(sourceCanvas, 0, 0, probeW, probeH);
  const imgData = pCtx.getImageData(0, 0, probeW, probeH).data;

  // Build binary ink mask (dark pixels relative to local average)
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

  for (let deg = -4; deg <= 4; deg += 0.5) {
    const rad = (deg * Math.PI) / 180;
    const sinA = Math.sin(rad);
    const cosA = Math.cos(rad);
    const rowCounts = new Int32Array(probeH);

    for (let y = 10; y < probeH - 10; y += 2) {
      for (let x = 10; x < probeW - 10; x += 2) {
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
 * Prepares both:
 * 1) A clean, upright, straightened color display image (so touch coordinates stay 1:1)
 * 2) A high-resolution contrast-normalized grayscale canvas optimized for Persian Tesseract OCR
 */
export async function preprocessInvoiceImage(
  fileOrUrl: File | Blob | string
): Promise<PreprocessedInvoiceImage> {
  const rawCanvas = await decodeUprightCanvas(fileOrUrl);

  // Normalize display dimensions (max 1600px width, preserving aspect ratio)
  const displayMaxW = 1600;
  const displayScale = rawCanvas.width > displayMaxW ? displayMaxW / rawCanvas.width : 1;
  const dispW = Math.round(rawCanvas.width * displayScale);
  const dispH = Math.round(rawCanvas.height * displayScale);

  const baseDisplayCanvas = document.createElement('canvas');
  baseDisplayCanvas.width = dispW;
  baseDisplayCanvas.height = dispH;
  const dCtx = baseDisplayCanvas.getContext('2d');
  if (!dCtx) throw new Error('خطا در آماده‌سازی تصویر');
  dCtx.drawImage(rawCanvas, 0, 0, dispW, dispH);

  // Straighten slight phone tilt on both display & OCR geometry
  const skewDegrees = estimateSkewAngle(baseDisplayCanvas);
  const straightenedDisplay = rotateCanvasWhiteBg(baseDisplayCanvas, skewDegrees);
  const displayDataUrl = straightenedDisplay.toDataURL('image/jpeg', 0.9);

  // Build OCR canvas (target ~1900px width for crisp small Persian characters & dots)
  const targetOcrW = Math.min(2200, Math.max(1600, straightenedDisplay.width));
  const ocrScale = targetOcrW / straightenedDisplay.width;
  const ocrW = Math.round(straightenedDisplay.width * ocrScale);
  const ocrH = Math.round(straightenedDisplay.height * ocrScale);

  const ocrCanvas = document.createElement('canvas');
  ocrCanvas.width = ocrW;
  ocrCanvas.height = ocrH;
  const oCtx = ocrCanvas.getContext('2d', { willReadFrequently: true });
  if (!oCtx) throw new Error('خطا در ساخت بوم پردازش متن');

  oCtx.imageSmoothingEnabled = true;
  oCtx.imageSmoothingQuality = 'high';
  oCtx.drawImage(straightenedDisplay, 0, 0, ocrW, ocrH);

  const imageData = oCtx.getImageData(0, 0, ocrW, ocrH);
  const data = imageData.data;
  const pixelCount = ocrW * ocrH;
  const lumArr = new Uint8Array(pixelCount);
  const hist = new Uint32Array(256);

  // 1. Grayscale conversion + histogram
  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    const lum = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    lumArr[i] = lum;
    hist[lum]++;
  }

  // 2. Robust 2%-98% percentile contrast stretch
  let lowClip = 0;
  let highClip = 255;
  let acc = 0;
  const lowTarget = pixelCount * 0.02;
  const highTarget = pixelCount * 0.98;

  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget) {
      lowClip = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highTarget) {
      highClip = v;
      break;
    }
  }

  const span = Math.max(24, highClip - lowClip);
  const stretched = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) {
    const norm = ((lumArr[i] - lowClip) * 255) / span;
    const clamped = norm < 0 ? 0 : norm > 255 ? 255 : norm;
    // Slight gamma curve to push paper background toward white while keeping ink sharp
    stretched[i] = Math.round(Math.pow(clamped / 255, 0.92) * 255);
  }

  // 3. Gentle unsharp mask (3x3) to sharpen Persian dots and digits without breaking strokes
  const out = new Uint8Array(pixelCount);
  for (let y = 0; y < ocrH; y++) {
    for (let x = 0; x < ocrW; x++) {
      const idx = y * ocrW + x;
      if (x === 0 || y === 0 || x === ocrW - 1 || y === ocrH - 1) {
        out[idx] = stretched[idx];
        continue;
      }
      const center = stretched[idx];
      const neighbors =
        stretched[idx - 1] +
        stretched[idx + 1] +
        stretched[idx - ocrW] +
        stretched[idx + ocrW];
      const blur = (center * 4 + neighbors) / 8;
      const sharp = center + (center - blur) * 0.65;
      out[idx] = sharp < 0 ? 0 : sharp > 255 ? 255 : Math.round(sharp);
    }
  }

  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    const v = out[i];
    data[p] = v;
    data[p + 1] = v;
    data[p + 2] = v;
    data[p + 3] = 255;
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
