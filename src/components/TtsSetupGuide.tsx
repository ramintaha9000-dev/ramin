import { Download, RefreshCw, Settings, Volume2, X } from 'lucide-react';

interface TtsSetupGuideProps {
  isNativeAndroid: boolean;
  onOpenInstall: () => void;
  onRecheck: () => void;
  onClose?: () => void;
}

export function TtsSetupGuide({
  isNativeAndroid,
  onOpenInstall,
  onRecheck,
  onClose,
}: TtsSetupGuideProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tts-guide-title"
    >
      <div className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl border border-slate-200">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
              <Volume2 className="h-8 w-8" />
            </div>
            <div>
              <h2 id="tts-guide-title" className="text-xl font-bold text-slate-900">
                نصب صدای فارسی گوشی
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                صدای فارسی روی این دستگاه پیدا نشد
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 active:scale-95 transition"
              aria-label="بستن راهنما"
            >
              <X className="h-6 w-6" />
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-base leading-8 text-slate-800 space-y-2 mb-5">
          <p className="font-semibold text-slate-900">
            برای اینکه برنامه با صدای فارسی فاکتور را بخواند، این مراحل رایگان را انجام دهید:
          </p>
          <ol className="list-decimal pr-5 space-y-1.5 text-sm sm:text-base">
            <li>دکمه «باز کردن تنظیمات صدای فارسی» را لمس کنید.</li>
            <li>
              در بخش داده‌های صوتی (Speech Services by Google)، زبان{' '}
              <strong className="text-teal-800">فارسی (ایران)</strong> را دانلود کنید.
            </li>
            <li>سپس به برنامه برگردید و دکمه «بررسی دوباره» را بزنید.</li>
          </ol>
          {!isNativeAndroid && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 mt-2">
              شما در پیش‌نمایش مرورگر هستید. در نسخه اندروید، با زدن دکمه زیر صفحه نصب صدای فارسی گوشی مستقیماً باز می‌شود.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3">
          {isNativeAndroid && (
            <button
              type="button"
              onClick={onOpenInstall}
              className="flex min-h-[60px] w-full items-center justify-center gap-3 rounded-2xl bg-teal-700 px-5 py-4 text-lg font-bold text-white shadow-sm hover:bg-teal-800 active:scale-[0.98] transition"
            >
              <Download className="h-6 w-6 shrink-0" />
              <span>باز کردن تنظیمات صدای فارسی</span>
            </button>
          )}

          <button
            type="button"
            onClick={onRecheck}
            className="flex min-h-[56px] w-full items-center justify-center gap-3 rounded-2xl bg-amber-500 px-5 py-3.5 text-lg font-bold text-slate-950 hover:bg-amber-400 active:scale-[0.98] transition"
          >
            <RefreshCw className="h-6 w-6 shrink-0" />
            <span>بررسی دوباره صدا</span>
          </button>

          {!isNativeAndroid && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-white px-5 py-3 text-base font-semibold text-slate-700 hover:bg-slate-50 active:scale-[0.98] transition"
            >
              <Settings className="h-5 w-5 shrink-0" />
              <span>ادامه در مرورگر</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
