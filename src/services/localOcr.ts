import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import {
  parseDocumentFromOcrWords,
  type OcrWordBox,
  type ParsedDocumentResult,
} from '../utils/documentParser';
import { releaseCanvas } from '../utils/imagePreprocessor';

export interface OcrProgressUpdate {
  progress: number;
  label: string;
}

let cachedWorker: Worker | null = null;
let workerInitPromise: Promise<Worker> | null = null;

function resolveLocalUrl(relativePath: string): string {
  const cleanPath = relativePath.replace(/^\/+/, '');
  return new URL(cleanPath, window.location.href).href;
}

export async function resetLocalOcrWorker(): Promise<void> {
  if (cachedWorker) {
    await cachedWorker.terminate().catch(() => {});
    cachedWorker = null;
  }
  workerInitPromise = null;
}

async function getOrCreateLocalWorker(
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<Worker> {
  if (cachedWorker) return cachedWorker;
  if (workerInitPromise) return workerInitPromise;

  workerInitPromise = (async () => {
    onProgress?.({ progress: 10, label: 'آماده‌سازی موتور تشخیص متن فارسی و انگلیسی...' });

    const workerPath = resolveLocalUrl('ocr/worker.min.js');
    const corePath = resolveLocalUrl('ocr/core');
    const langPath = resolveLocalUrl('ocr/tessdata');

    const worker = await createWorker(['fas', 'eng'], OEM.LSTM_ONLY, {
      workerPath,
      corePath,
      langPath,
      gzip: false,
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: (msg) => {
        if (msg.status === 'recognizing text') {
          const pct = Math.min(92, Math.max(25, Math.round(25 + msg.progress * 67)));
          onProgress?.({ progress: pct, label: 'در حال خواندن متن تصویر...' });
        } else if (msg.status === 'loading language traineddata') {
          onProgress?.({ progress: 18, label: 'بارگذاری مدل زبان فارسی و انگلیسی...' });
        }
      },
      errorHandler: () => {
        // Handled cleanly in recognize try/catch
      },
    });

    await worker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    });

    cachedWorker = worker;
    return worker;
  })();

  try {
    return await workerInitPromise;
  } catch (error) {
    workerInitPromise = null;
    cachedWorker = null;
    throw error;
  }
}

export async function runLocalDocumentOcr(
  ocrCanvas: HTMLCanvasElement,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<ParsedDocumentResult> {
  const imgW = ocrCanvas.width;
  const imgH = ocrCanvas.height;

  try {
    const worker = await getOrCreateLocalWorker(onProgress);

    onProgress?.({ progress: 25, label: 'در حال تشخیص خطوط و کلمات...' });

    const result = await worker.recognize(
      ocrCanvas,
      {},
      {
        blocks: true,
        text: true,
      }
    );

    onProgress?.({ progress: 95, label: 'در حال مرتب‌سازی متن و بخش‌ها...' });

    const words: OcrWordBox[] = [];
    const blocks = result.data.blocks ?? [];
    for (const block of blocks) {
      for (const para of block.paragraphs ?? []) {
        for (const line of para.lines ?? []) {
          for (const word of line.words ?? []) {
            if (word.text && word.bbox) {
              words.push({
                text: word.text,
                confidence: word.confidence ?? 0,
                bbox: {
                  x0: word.bbox.x0,
                  y0: word.bbox.y0,
                  x1: word.bbox.x1,
                  y1: word.bbox.y1,
                },
              });
            }
          }
        }
      }
    }

    const parsed = parseDocumentFromOcrWords(words, imgW, imgH);
    onProgress?.({ progress: 100, label: 'آماده شد' });
    return parsed;
  } catch (err) {
    await resetLocalOcrWorker();
    throw new Error(
      err instanceof Error && err.message
        ? `خطا در تشخیص متن: ${err.message}`
        : 'موتور تشخیص متن دچار خطا شد. لطفاً دوباره امتحان کنید.'
    );
  } finally {
    // Release offscreen OCR canvas memory immediately
    releaseCanvas(ocrCanvas);
  }
}
