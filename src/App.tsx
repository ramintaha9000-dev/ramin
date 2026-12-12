import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  Camera,
  Download,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { InvoiceViewer } from './components/InvoiceViewer';
import { TtsSetupGuide } from './components/TtsSetupGuide';
import {
  captureInvoiceFromNativeCamera,
  pickInvoiceFromNativeGallery,
} from './services/imagePicker';
import { runLocalInvoiceOcr, type OcrProgressUpdate } from './services/localOcr';
import {
  checkPersianTtsSupport,
  openAndroidTtsInstallSettings,
  speakPersianText,
  stopPersianSpeech,
  type PersianVoiceStatus,
} from './services/persianTts';
import { preprocessInvoiceImage } from './utils/imagePreprocessor';
import type { ParsedInvoiceItem, ParsedInvoiceResult } from './utils/invoiceParser';

export default function App() {
  const isNative = Capacitor.isNativePlatform();

  const [voiceStatus, setVoiceStatus] = useState<PersianVoiceStatus>('checking');
  const [showTtsGuide, setShowTtsGuide] = useState(false);

  const [invoiceImageSrc, setInvoiceImageSrc] = useState<string | null>(null);
  const [parsedInvoice, setParsedInvoice] = useState<ParsedInvoiceResult | null>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate>({
    progress: 0,
    label: '',
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const [spokenCaption, setSpokenCaption] = useState<string | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const refreshTtsStatus = useCallback(async () => {
    setVoiceStatus('checking');
    const result = await checkPersianTtsSupport();
    setVoiceStatus(result.status);
    if (result.status === 'ready') {
      setShowTtsGuide(false);
    }
    return result.status;
  }, []);

  useEffect(() => {
    void refreshTtsStatus();
  }, [refreshTtsStatus]);

  const handleStopVoice = useCallback(async () => {
    await stopPersianSpeech();
    setIsSpeaking(false);
    setActiveZoneId(null);
  }, []);

  const speakWithGuard = useCallback(
    async (text: string, zoneId: string | null) => {
      const currentStatus =
        voiceStatus === 'ready' ? 'ready' : await refreshTtsStatus();

      if (currentStatus !== 'ready') {
        setShowTtsGuide(true);
        setSpokenCaption(text);
        setActiveZoneId(zoneId);
        return;
      }

      setActiveZoneId(zoneId);
      setSpokenCaption(text);

      await speakPersianText(text, {
        onStart: () => setIsSpeaking(true),
        onEnd: () => {
          setIsSpeaking(false);
        },
        onError: () => {
          setIsSpeaking(false);
          setShowTtsGuide(true);
        },
      });
    },
    [refreshTtsStatus, voiceStatus]
  );

  const processSelectedImage = useCallback(
    async (source: File | string) => {
      await handleStopVoice();
      setErrorMessage(null);
      setParsedInvoice(null);
      setSpokenCaption(null);
      setIsProcessing(true);
      setOcrProgress({ progress: 5, label: 'در حال بهبود وضوح عکس فاکتور...' });

      try {
        const preprocessed = await preprocessInvoiceImage(source);
        setInvoiceImageSrc(preprocessed.displayDataUrl);

        const parsed = await runLocalInvoiceOcr(preprocessed.ocrCanvas, (update) => {
          setOcrProgress(update);
        });

        setParsedInvoice(parsed);

        if (!parsed.isClear) {
          const warningSpeech =
            'عکس واضح نیست. لطفاً در نور خوب و بدون لرزش دوباره از فاکتور عکس بگیرید.';
          setSpokenCaption(parsed.unclearReason || warningSpeech);
          // Inform user audibly if Persian voice is available (never falls back to English)
          if (voiceStatus === 'ready') {
            await speakPersianText(warningSpeech, {
              onStart: () => setIsSpeaking(true),
              onEnd: () => setIsSpeaking(false),
              onError: () => setIsSpeaking(false),
            });
          }
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'خطا در پردازش عکس فاکتور. لطفاً دوباره تلاش کنید.';
        setErrorMessage(msg);
      } finally {
        setIsProcessing(false);
      }
    },
    [handleStopVoice, voiceStatus]
  );

  const handleTakePhoto = async () => {
    setErrorMessage(null);
    if (isNative) {
      try {
        const dataUrl = await captureInvoiceFromNativeCamera();
        if (dataUrl) {
          await processSelectedImage(dataUrl);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'امکان باز کردن دوربین وجود ندارد.'
        );
      }
      return;
    }
    cameraInputRef.current?.click();
  };

  const handlePickFromGallery = async () => {
    setErrorMessage(null);
    if (isNative) {
      try {
        const dataUrl = await pickInvoiceFromNativeGallery();
        if (dataUrl) {
          await processSelectedImage(dataUrl);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'امکان باز کردن گالری وجود ندارد.'
        );
      }
      return;
    }
    galleryInputRef.current?.click();
  };

  const handleFileInputChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await processSelectedImage(file);
  };

  const handleTouchItem = (item: ParsedInvoiceItem) => {
    void speakWithGuard(item.speechText, item.id);
  };

  const handleTouchTotal = () => {
    if (!parsedInvoice?.grandTotal) return;
    void speakWithGuard(parsedInvoice.grandTotal.speechText, 'grand-total');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      {/* Hidden web fallback file inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={handleFileInputChange}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Simple accessible top header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="./icon.svg"
              alt="نشان فاکتورخوان گویا"
              className="h-10 w-10 rounded-xl shrink-0"
            />
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 truncate">
              فاکتورخوان گویا
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {voiceStatus === 'missing' && (
              <button
                type="button"
                onClick={() => setShowTtsGuide(true)}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-100 border border-amber-300 px-3 py-2 text-sm font-bold text-amber-950 hover:bg-amber-200 active:scale-95 transition whitespace-nowrap"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>نصب صدای فارسی</span>
              </button>
            )}

            {!isNative && (
              <a
                href="/invoice-reader-android.zip"
                download="invoice-reader-android.zip"
                className="hidden sm:inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-100 transition whitespace-nowrap"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>دریافت پروژه اندروید</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5 px-4 py-5 pb-32">
        {/* Missing Persian Voice Alert Banner */}
        {voiceStatus === 'missing' && !showTtsGuide && (
          <button
            type="button"
            onClick={() => setShowTtsGuide(true)}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-right text-amber-950 shadow-xs hover:bg-amber-100 transition"
          >
            <div className="flex items-center gap-3">
              <Volume2 className="h-7 w-7 shrink-0 text-amber-700" />
              <div>
                <div className="text-base font-extrabold">
                  صدای فارسی گوشی نصب نیست
                </div>
                <div className="text-sm text-amber-900">
                  برای شنیدن فاکتور، اینجا را لمس کنید و صدای فارسی را نصب کنید
                </div>
              </div>
            </div>
          </button>
        )}

        {/* Error Box */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-center gap-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-red-900"
          >
            <AlertTriangle className="h-7 w-7 shrink-0 text-red-700" />
            <p className="text-base font-bold">{errorMessage}</p>
          </div>
        )}

        {/* Empty / Start Screen */}
        {!invoiceImageSrc && !isProcessing && (
          <section className="flex flex-1 flex-col justify-center gap-5 py-4">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8 text-center shadow-xs">
              <div className="mx-auto mb-5 flex h-24 w-24 items-center justify-center rounded-3xl bg-teal-50 text-teal-700 border border-teal-100">
                <Camera className="h-14 w-14" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 mb-3">
                از فاکتور عکس بگیرید
              </h2>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-md mx-auto">
                بعد از گرفتن عکس، روی هر ردیف کالا بزنید تا برنامه نام و قیمت آن را با صدای بلند بخواند.
              </p>
            </div>

            <button
              type="button"
              onClick={handleTakePhoto}
              className="flex min-h-[88px] w-full items-center justify-center gap-4 rounded-3xl bg-teal-700 px-6 py-5 text-2xl font-black text-white shadow-md hover:bg-teal-800 active:scale-[0.98] transition"
            >
              <Camera className="h-9 w-9 shrink-0" />
              <span>عکس گرفتن از فاکتور</span>
            </button>

            <button
              type="button"
              onClick={handlePickFromGallery}
              className="flex min-h-[76px] w-full items-center justify-center gap-4 rounded-3xl border-2 border-slate-300 bg-white px-6 py-4 text-xl font-extrabold text-slate-900 shadow-xs hover:bg-slate-50 active:scale-[0.98] transition"
            >
              <ImageIcon className="h-8 w-8 shrink-0 text-teal-700" />
              <span>انتخاب عکس از گالری</span>
            </button>

            {!isNative && (
              <a
                href="/invoice-reader-android.zip"
                download="invoice-reader-android.zip"
                className="sm:hidden flex min-h-[56px] w-full items-center justify-center gap-3 rounded-2xl border border-slate-300 bg-slate-100 px-5 py-3 text-base font-bold text-slate-800"
              >
                <Download className="h-5 w-5 shrink-0" />
                <span>دانلود پروژه اندروید (ZIP)</span>
              </a>
            )}
          </section>
        )}

        {/* Processing Overlay / Progress */}
        {isProcessing && (
          <section className="flex flex-col items-center justify-center gap-5 rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <Loader2 className="h-16 w-16 animate-spin text-teal-700" />
            <div className="space-y-2 w-full max-w-md">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                {ocrProgress.label || 'در حال خواندن فاکتور...'}
              </h2>
              <div className="h-4 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-teal-700 transition-all duration-300"
                  style={{ width: `${ocrProgress.progress}%` }}
                />
              </div>
              <p className="text-sm text-slate-500">
                تمام پردازش داخل گوشی و بدون اینترنت انجام می‌شود
              </p>
            </div>
          </section>
        )}

        {/* Invoice Photo + Touch Zones */}
        {invoiceImageSrc && !isProcessing && parsedInvoice && (
          <section className="flex flex-col gap-4">
            {/* Unclear photo warning — never guess prices */}
            {!parsedInvoice.isClear && (
              <div className="rounded-3xl border-2 border-red-400 bg-red-50 p-5 text-center shadow-xs space-y-4">
                <div className="flex flex-col items-center gap-2">
                  <AlertTriangle className="h-12 w-12 text-red-700" />
                  <h2 className="text-xl sm:text-2xl font-black text-red-950">
                    عکس واضح نیست
                  </h2>
                  <p className="text-base font-semibold text-red-900 leading-relaxed">
                    {parsedInvoice.unclearReason}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      void speakWithGuard(
                        'عکس واضح نیست. لطفاً در نور خوب و بدون لرزش دوباره از فاکتور عکس بگیرید.',
                        null
                      )
                    }
                    className="flex min-h-[60px] items-center justify-center gap-2 rounded-2xl bg-amber-500 px-4 py-3 text-lg font-extrabold text-slate-950 hover:bg-amber-400 active:scale-[0.98] transition"
                  >
                    <Volume2 className="h-6 w-6 shrink-0" />
                    <span>شنیدن پیام راهنما</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTakePhoto}
                    className="flex min-h-[60px] items-center justify-center gap-2 rounded-2xl bg-teal-700 px-4 py-3 text-lg font-extrabold text-white hover:bg-teal-800 active:scale-[0.98] transition"
                  >
                    <Camera className="h-6 w-6 shrink-0" />
                    <span>گرفتن عکس جدید</span>
                  </button>
                </div>
              </div>
            )}

            {/* Spoken Caption Banner */}
            {spokenCaption && (
              <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3.5 shadow-xs">
                <div className="flex items-start gap-3">
                  <Volume2
                    className={`h-6 w-6 shrink-0 mt-0.5 ${
                      isSpeaking ? 'text-amber-700 animate-pulse' : 'text-amber-800'
                    }`}
                  />
                  <p className="text-base sm:text-lg font-bold leading-relaxed text-slate-900">
                    {spokenCaption}
                  </p>
                </div>
              </div>
            )}

            {/* Center Invoice Photo with Touch Overlays */}
            <InvoiceViewer
              imageSrc={invoiceImageSrc}
              parsed={parsedInvoice}
              activeZoneId={activeZoneId}
              onTouchItem={handleTouchItem}
              onTouchTotal={handleTouchTotal}
            />
          </section>
        )}
      </main>

      {/* Always-accessible bottom thumb-zone controls */}
      <footer className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md px-3 py-3 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]">
        <div className="mx-auto grid max-w-4xl grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleStopVoice}
            className={`flex min-h-[64px] items-center justify-center gap-2 rounded-2xl px-3 py-3 text-base sm:text-lg font-black transition active:scale-[0.97] ${
              isSpeaking
                ? 'bg-red-600 text-white shadow-md hover:bg-red-700'
                : 'bg-red-100 text-red-900 border border-red-300 hover:bg-red-200'
            }`}
          >
            <VolumeX className="h-7 w-7 shrink-0" />
            <span>توقف صدا</span>
          </button>

          <button
            type="button"
            onClick={handleTakePhoto}
            className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl bg-teal-700 px-3 py-3 text-base sm:text-lg font-black text-white shadow-sm hover:bg-teal-800 active:scale-[0.97] transition"
          >
            {invoiceImageSrc ? (
              <>
                <RotateCcw className="h-6 w-6 shrink-0" />
                <span>عکس جدید</span>
              </>
            ) : (
              <>
                <Camera className="h-7 w-7 shrink-0" />
                <span>دوربین</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handlePickFromGallery}
            className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-3 py-3 text-base sm:text-lg font-extrabold text-slate-900 hover:bg-slate-50 active:scale-[0.97] transition"
          >
            <ImageIcon className="h-6 w-6 shrink-0 text-teal-700" />
            <span>گالری</span>
          </button>
        </div>
      </footer>

      {showTtsGuide && (
        <TtsSetupGuide
          isNativeAndroid={isNative}
          onOpenInstall={() => void openAndroidTtsInstallSettings()}
          onRecheck={() => void refreshTtsStatus()}
          onClose={() => setShowTtsGuide(false)}
        />
      )}
    </div>
  );
}
