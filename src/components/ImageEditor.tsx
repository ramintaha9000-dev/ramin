import { useRef, useState } from 'react';
import {
  Check,
  Crop,
  RotateCcw,
  RotateCw,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CropRectNorm,
  EnhancePreset,
  ImageEditOptions,
} from '../utils/imagePreprocessor';

interface ImageEditorProps {
  sourceUrl: string;
  autoRotatedDeg: number;
  onConfirm: (editedSourceUrl: string, edits: ImageEditOptions) => void;
  onRepick: () => void;
  onSpeakGuide: (guideText: string) => void;
}

type DragHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se' | null;

const DEFAULT_CROP: CropRectNorm = {
  x: 0.06,
  y: 0.06,
  width: 0.88,
  height: 0.88,
};

async function rotateDataUrl90CW(src: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalHeight || img.height;
      canvas.height = img.naturalWidth || img.width;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('خطا در چرخاندن تصویر'));
        return;
      }
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      const out = canvas.toDataURL('image/jpeg', 0.92);
      canvas.width = 0;
      canvas.height = 0;
      resolve(out);
    };
    img.onerror = () => reject(new Error('خطا در بارگذاری تصویر'));
    img.src = src;
  });
}

export function ImageEditor({
  sourceUrl,
  autoRotatedDeg,
  onConfirm,
  onRepick,
  onSpeakGuide,
}: ImageEditorProps) {
  const [workingUrl, setWorkingUrl] = useState(sourceUrl);
  const [cropEnabled, setCropEnabled] = useState(false);
  const [crop, setCrop] = useState<CropRectNorm>(DEFAULT_CROP);
  const [enhancePreset, setEnhancePreset] = useState<EnhancePreset>('normal');
  const [isRotating, setIsRotating] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragState = useRef<{
    handle: DragHandle;
    startX: number;
    startY: number;
    startCrop: CropRectNorm;
  }>({
    handle: null,
    startX: 0,
    startY: 0,
    startCrop: DEFAULT_CROP,
  });

  const handleRotate = async () => {
    if (isRotating) return;
    setIsRotating(true);
    try {
      const rotated = await rotateDataUrl90CW(workingUrl);
      setWorkingUrl(rotated);
      setCrop(DEFAULT_CROP);
    } finally {
      setIsRotating(false);
    }
  };

  const handlePointerDown = (e: React.PointerEvent, handle: DragHandle) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragState.current = {
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const { handle, startX, startY, startCrop } = dragState.current;
    if (!handle || !containerRef.current) return;

    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const dx = (e.clientX - startX) / rect.width;
    const dy = (e.clientY - startY) / rect.height;
    const minSize = 0.16;

    let { x, y, width, height } = startCrop;

    if (handle === 'move') {
      x = Math.max(0, Math.min(1 - width, x + dx));
      y = Math.max(0, Math.min(1 - height, y + dy));
    } else {
      if (handle.includes('w')) {
        const nextX = Math.max(0, Math.min(x + width - minSize, x + dx));
        width += x - nextX;
        x = nextX;
      }
      if (handle.includes('e')) {
        width = Math.max(minSize, Math.min(1 - x, width + dx));
      }
      if (handle.includes('n')) {
        const nextY = Math.max(0, Math.min(y + height - minSize, y + dy));
        height += y - nextY;
        y = nextY;
      }
      if (handle.includes('s')) {
        height = Math.max(minSize, Math.min(1 - y, height + dy));
      }
    }

    setCrop({ x, y, width, height });
  };

  const handlePointerUp = () => {
    dragState.current.handle = null;
  };

  const filterCss =
    enhancePreset === 'bright'
      ? 'brightness(1.14) contrast(1.16)'
      : enhancePreset === 'high-contrast'
        ? 'brightness(1.18) contrast(1.38)'
        : 'none';

  return (
    <section className="flex flex-col gap-4">
      <div className="rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xl font-black text-slate-900">
              آماده‌سازی عکس پیش از خواندن
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              {autoRotatedDeg !== 0
                ? 'جهت عکس به‌صورت خودکار اصلاح شد. در صورت نیاز بچرخانید یا برش بزنید.'
                : 'اگر عکس کج است بچرخانید یا کادر متن را برش بزنید.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              onSpeakGuide(
                'اگر عکس کج است دکمه چرخاندن را بزنید. اگر حاشیه اضافه دارد دکمه برش تصویر را بزنید. سپس دکمه سبز شروع خواندن متن را لمس کنید.'
              )
            }
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-900 hover:bg-amber-200 active:scale-95 transition"
            aria-label="راهنمای صوتی تنظیم عکس"
          >
            <Volume2 className="h-6 w-6" />
          </button>
        </div>

        {/* Preview Stage */}
        <div className="flex items-center justify-center rounded-2xl bg-slate-100 border border-slate-200 p-3 min-h-[260px] max-h-[52vh] overflow-hidden">
          <div
            ref={containerRef}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative inline-block max-w-full max-h-[48vh] select-none touch-none"
          >
            <img
              src={workingUrl}
              alt="پیش‌نمایش عکس انتخاب‌شده"
              style={{ filter: filterCss }}
              className="max-h-[46vh] w-auto max-w-full rounded-xl object-contain pointer-events-none"
              draggable={false}
            />

            {cropEnabled && (
              <div className="absolute inset-0">
                <div
                  style={{
                    top: `${crop.y * 100}%`,
                    left: `${crop.x * 100}%`,
                    width: `${crop.width * 100}%`,
                    height: `${crop.height * 100}%`,
                    boxShadow: '0 0 0 9999px rgba(15, 23, 42, 0.55)',
                  }}
                  onPointerDown={(e) => handlePointerDown(e, 'move')}
                  className="absolute border-3 border-amber-400 cursor-move"
                >
                  <button
                    type="button"
                    onPointerDown={(e) => handlePointerDown(e, 'nw')}
                    aria-label="گوشه بالا چپ"
                    className="absolute -top-4 -left-4 h-9 w-9 rounded-full bg-amber-400 border-2 border-white shadow-md"
                  />
                  <button
                    type="button"
                    onPointerDown={(e) => handlePointerDown(e, 'ne')}
                    aria-label="گوشه بالا راست"
                    className="absolute -top-4 -right-4 h-9 w-9 rounded-full bg-amber-400 border-2 border-white shadow-md"
                  />
                  <button
                    type="button"
                    onPointerDown={(e) => handlePointerDown(e, 'sw')}
                    aria-label="گوشه پایین چپ"
                    className="absolute -bottom-4 -left-4 h-9 w-9 rounded-full bg-amber-400 border-2 border-white shadow-md"
                  />
                  <button
                    type="button"
                    onPointerDown={(e) => handlePointerDown(e, 'se')}
                    aria-label="گوشه پایین راست"
                    className="absolute -bottom-4 -right-4 h-9 w-9 rounded-full bg-amber-400 border-2 border-white shadow-md"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Big Tool Buttons: Rotate, Crop, Lighting */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <button
            type="button"
            onClick={() => void handleRotate()}
            disabled={isRotating}
            className="flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-3 py-2.5 text-base font-extrabold text-slate-900 hover:bg-slate-50 active:scale-95 transition disabled:opacity-60"
          >
            <RotateCw className="h-6 w-6 text-teal-700 shrink-0" />
            <span>چرخاندن</span>
          </button>

          <button
            type="button"
            onClick={() => setCropEnabled((prev) => !prev)}
            className={`flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 px-3 py-2.5 text-base font-extrabold active:scale-95 transition ${
              cropEnabled
                ? 'border-amber-500 bg-amber-100 text-slate-950'
                : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Crop className="h-6 w-6 text-teal-700 shrink-0" />
            <span>{cropEnabled ? 'حذف برش' : 'برش تصویر'}</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setEnhancePreset((p) =>
                p === 'normal' ? 'bright' : p === 'bright' ? 'high-contrast' : 'normal'
              )
            }
            className={`col-span-2 flex min-h-[60px] items-center justify-center gap-2 rounded-2xl border-2 px-3 py-2.5 text-base font-extrabold active:scale-95 transition ${
              enhancePreset !== 'normal'
                ? 'border-teal-600 bg-teal-50 text-teal-950'
                : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Sun className="h-6 w-6 text-amber-600 shrink-0" />
            <span>
              نور و وضوح:{' '}
              {enhancePreset === 'normal'
                ? 'عادی'
                : enhancePreset === 'bright'
                  ? 'روشن‌تر'
                  : 'کنتراست بالا'}
            </span>
          </button>
        </div>

        {/* Confirm / Repick */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          <button
            type="button"
            onClick={() =>
              onConfirm(workingUrl, {
                rotateDeg: 0,
                crop: cropEnabled ? crop : null,
                enhancePreset,
              })
            }
            className="sm:col-span-2 flex min-h-[76px] items-center justify-center gap-3 rounded-2xl bg-teal-700 px-5 py-4 text-xl font-black text-white shadow-md hover:bg-teal-800 active:scale-[0.98] transition"
          >
            <Check className="h-7 w-7 shrink-0" />
            <span>شروع خواندن متن</span>
          </button>

          <button
            type="button"
            onClick={onRepick}
            className="flex min-h-[68px] items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-slate-50 px-4 py-3 text-lg font-extrabold text-slate-800 hover:bg-slate-100 active:scale-[0.98] transition"
          >
            {cropEnabled ? <RotateCcw className="h-5 w-5 shrink-0" /> : <X className="h-6 w-6 shrink-0" />}
            <span>انتخاب عکس دیگر</span>
          </button>
        </div>
      </div>
    </section>
  );
}
