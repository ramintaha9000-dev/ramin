import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  Camera,
  Download,
  Gauge,
  HelpCircle,
  History,
  Image as ImageIcon,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { DocumentViewer } from './components/DocumentViewer';
import { HistoryDrawer } from './components/HistoryDrawer';
import { ImageEditor } from './components/ImageEditor';
import { TtsSetupGuide } from './components/TtsSetupGuide';
import {
  buildHistoryTitle,
  clearAllHistory,
  deleteHistoryEntry,
  listHistoryEntries,
  saveHistoryEntry,
  updateHistoryEntryImage,
  type HistoryEntry,
} from './services/historyStorage';
import {
  captureInvoiceFromNativeCamera,
  pickInvoiceFromNativeGallery,
} from './services/imagePicker';
import { runLocalDocumentOcr, type OcrProgressUpdate } from './services/localOcr';
import {
  checkPersianTtsSupport,
  openAndroidTtsInstallSettings,
  speechController,
  type PersianVoiceStatus,
  type SpeechQueueState,
} from './services/persianTts';
import {
  buildFullInvoiceSpeechList,
  type ParsedDocumentResult,
} from './utils/documentParser';
import {
  decodeAndOrientPhoto,
  preprocessDocumentImage,
  type DecodedPhoto,
  type ImageEditOptions,
} from './utils/imagePreprocessor';

export default function App() {
  const isNative = Capacitor.isNativePlatform();

  const [voiceStatus, setVoiceStatus] = useState<PersianVoiceStatus>('checking');
  const [voiceReason, setVoiceReason] = useState<string | undefined>(undefined);
  const [showTtsGuide, setShowTtsGuide] = useState(false);

  const [pendingPhoto, setPendingPhoto] = useState<DecodedPhoto | null>(null);
  const [currentHistoryId, setCurrentHistoryId] = useState<string | null>(null);
  const [documentImageSrc, setDocumentImageSrc] = useState<string | null>(null);
  const [parsedDoc, setParsedDoc] = useState<ParsedDocumentResult | null>(null);
  const [autoDeletePhotoAfterOcr, setAutoDeletePhotoAfterOcr] = useState(false);

  const [isProcessing, setIsProcessing] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate>({
    progress: 0,
    label: '',
  });
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [speechState, setSpeechState] = useState<SpeechQueueState>(() =>
    speechController.getState()
  );
  const [rate, setRate] = useState<number>(() => speechController.getSettings().rate);
  const [volume, setVolume] = useState<number>(() => speechController.getSettings().volume);
  const [activeZoneId, setActiveZoneId] = useState<string | null>(null);
  const [spokenCaption, setSpokenCaption] = useState<string | null>(null);

  const [historyEntries, setHistoryEntries] = useState<HistoryEntry[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const welcomePlayedRef = useRef(false);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return speechController.subscribe((next) => {
      setSpeechState(next);
      if (next.currentText) {
        setSpokenCaption(next.currentText);
      }
      if (next.status === 'idle') {
        setActiveZoneId(null);
      }
    });
  }, []);

  const refreshHistory = useCallback(async () => {
    const items = await listHistoryEntries();
    setHistoryEntries(items);
  }, []);

  const refreshTtsStatus = useCallback(async () => {
    setVoiceStatus('checking');
    const result = await checkPersianTtsSupport();
    setVoiceStatus(result.status);
    setVoiceReason(result.reason);
    if (result.status === 'ready') {
      setShowTtsGuide(false);
    }
    return result;
  }, []);

  useEffect(() => {
    void refreshHistory();
    void (async () => {
      const ttsCheck = await refreshTtsStatus();
      if (ttsCheck.status === 'ready' && !welcomePlayedRef.current) {
        welcomePlayedRef.current = true;
        const welcome =
          'سلام! به برنامه خواندن متن خوش آمدید. دکمه سبز دوربین یا دکمه گالری را بزنید تا نوشته یا فاکتور را بخوانم.';
        const res = await speechController.speakSingle(welcome);
        if (res.ok) {
          setSpokenCaption(welcome);
        }
      }
    })();
  }, [refreshHistory, refreshTtsStatus]);

  const speakSafe = useCallback(
    async (text: string, zoneId: string | null = null) => {
      setActiveZoneId(zoneId);
      setSpokenCaption(text);
      const res = await speechController.speakSingle(text);
      if (!res.ok) {
        setActiveZoneId(null);
        if (res.missingVoice) {
          setShowTtsGuide(true);
        } else if (res.error) {
          setErrorMessage(res.error);
        }
      }
    },
    []
  );

  const speakListSafe = useCallback(
    async (sentences: string[], startIndex = 0) => {
      const res = await speechController.speakSentences(sentences, startIndex);
      if (!res.ok) {
        if (res.missingVoice) {
          setShowTtsGuide(true);
        } else if (res.error) {
          setErrorMessage(res.error);
        }
      }
    },
    []
  );

  const announceError = useCallback(
    async (message: string) => {
      setErrorMessage(message);
      setSpokenCaption(message);
      if (voiceStatus === 'ready') {
        await speechController.speakSingle(message);
      }
    },
    [voiceStatus]
  );

  const loadSelectedSourceForEditing = useCallback(
    async (source: File | string) => {
      await speechController.stop();
      setErrorMessage(null);
      setSpokenCaption(null);
      setIsProcessing(true);
      setOcrProgress({ progress: 15, label: 'در حال آماده‌سازی تصویر...' });

      try {
        const decoded = await decodeAndOrientPhoto(source);
        setPendingPhoto(decoded);
        setParsedDoc(null);
        setDocumentImageSrc(null);
        setCurrentHistoryId(null);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'خطا در باز کردن عکس. لطفاً عکس دیگری انتخاب کنید.';
        await announceError(msg);
      } finally {
        setIsProcessing(false);
      }
    },
    [announceError]
  );

  const handleConfirmImageEdits = useCallback(
    async (editedUrl: string, edits: ImageEditOptions) => {
      await speechController.stop();
      setErrorMessage(null);
      setPendingPhoto(null);
      setParsedDoc(null);
      setSpokenCaption(null);
      setIsProcessing(true);
      setOcrProgress({ progress: 8, label: 'حذف نویز و بهبود وضوح متن...' });

      try {
        const preprocessed = await preprocessDocumentImage(editedUrl, edits);
        const keptDisplayUrl = autoDeletePhotoAfterOcr ? null : preprocessed.displayDataUrl;
        setDocumentImageSrc(keptDisplayUrl);

        const parsed = await runLocalDocumentOcr(preprocessed.ocrCanvas, (update) => {
          setOcrProgress(update);
        });

        setParsedDoc(parsed);

        if (!parsed.hasText || !parsed.isClear) {
          const warn =
            parsed.unclearReason ||
            'متن داخل عکس واضح نیست. لطفاً دوباره در نور خوب عکس بگیرید.';
          await announceError(warn);
          return;
        }

        const entryId = `scan-${Date.now()}`;
        setCurrentHistoryId(entryId);
        await saveHistoryEntry({
          id: entryId,
          createdAt: Date.now(),
          title: buildHistoryTitle(parsed),
          documentType: parsed.documentType,
          imageDataUrl: keptDisplayUrl,
          parsed,
        });
        await refreshHistory();

        if (parsed.qualityWarning && voiceStatus === 'ready') {
          await speakSafe(parsed.qualityWarning, null);
        }
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'خطا در خواندن عکس. لطفاً دوباره امتحان کنید.';
        await announceError(msg);
      } finally {
        setIsProcessing(false);
      }
    },
    [announceError, autoDeletePhotoAfterOcr, refreshHistory, speakSafe, voiceStatus]
  );

  const handleTakePhoto = async () => {
    setErrorMessage(null);
    if (isNative) {
      try {
        const dataUrl = await captureInvoiceFromNativeCamera();
        if (dataUrl) {
          await loadSelectedSourceForEditing(dataUrl);
        }
      } catch (err) {
        await announceError(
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
          await loadSelectedSourceForEditing(dataUrl);
        }
      } catch (err) {
        await announceError(
          err instanceof Error ? err.message : 'امکان باز کردن گالری وجود ندارد.'
        );
      }
      return;
    }
    galleryInputRef.current?.click();
  };

  const handleFileInputChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    await loadSelectedSourceForEditing(file);
  };

  const handleClearImageOnly = async () => {
    setDocumentImageSrc(null);
    if (currentHistoryId) {
      await updateHistoryEntryImage(currentHistoryId, null);
      await refreshHistory();
    }
    await speakSafe('عکس از صفحه پاک شد اما متن آن برای شنیدن باقی ماند.');
  };

  const handleChangeRate = (nextRate: number) => {
    setRate(nextRate);
    speechController.setSettings({ rate: nextRate });
  };

  const handleChangeVolume = (nextVol: number) => {
    setVolume(nextVol);
    speechController.setSettings({ volume: nextVol });
  };

  const handleReadAllInvoice = () => {
    if (!parsedDoc) return;
    const list = buildFullInvoiceSpeechList(parsedDoc);
    if (list.length === 0) {
      void speakSafe(parsedDoc.fullText, null);
      return;
    }
    void speakListSafe(list, 0);
  };

  const handleReadAllText = (startIndex = 0) => {
    if (!parsedDoc) return;
    const list =
      parsedDoc.fullSentences.length > 0
        ? parsedDoc.fullSentences
        : [parsedDoc.fullText];
    void speakListSafe(list, startIndex);
  };

  const handleOpenScreenGuide = () => {
    if (pendingPhoto) {
      void speakSafe(
        'الان می‌توانید عکس را بچرخانید، برش بزنید و سپس دکمه سبز شروع خواندن متن را بزنید.'
      );
    } else if (parsedDoc) {
      void speakSafe(
        parsedDoc.documentType === 'invoice'
          ? 'فاکتور آماده است. روی هر ردیف کالا بزنید تا قیمت و نام آن خوانده شود، یا دکمه سبز خواندن کل فاکتور را لمس کنید.'
          : 'متن آماده است. روی هر بند یا جمله بزنید تا خوانده شود، یا دکمه سبز خواندن کل متن را بزنید.'
      );
    } else {
      void speakSafe(
        'برای خواندن نوشته یا فاکتور، دکمه بزرگ دوربین یا دکمه گالری را بزنید. تمام متن‌ها با صدای فارسی برای شما خوانده می‌شود.'
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-slate-900">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        capture="environment"
        className="hidden"
        onChange={handleFileInputChange}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        className="hidden"
        onChange={handleFileInputChange}
      />

      {/* Clean RTL Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-4 py-3">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="./icon.svg"
              alt="نشان برنامه"
              className="h-10 w-10 rounded-xl shrink-0"
            />
            <h1 className="text-lg sm:text-2xl font-black tracking-tight text-slate-900 truncate">
              متن‌خوان گویا
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleOpenScreenGuide}
              className="flex min-h-[46px] items-center gap-1.5 rounded-xl bg-amber-100 border border-amber-300 px-3 py-2 text-sm font-extrabold text-amber-950 hover:bg-amber-200 active:scale-95 transition"
              aria-label="راهنمای صوتی این صفحه"
            >
              <HelpCircle className="h-5 w-5 shrink-0" />
              <span className="hidden xs:inline">راهنما</span>
            </button>

            <button
              type="button"
              onClick={() => setShowHistory(true)}
              className="flex min-h-[46px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-extrabold text-slate-900 hover:bg-slate-50 active:scale-95 transition"
              aria-label="تاریخچه نوشته‌های قبلی"
            >
              <History className="h-5 w-5 text-teal-700 shrink-0" />
              <span>تاریخچه</span>
            </button>

            {(voiceStatus === 'missing' || voiceStatus === 'unsupported') && (
              <button
                type="button"
                onClick={() => setShowTtsGuide(true)}
                className="flex min-h-[46px] items-center gap-1.5 rounded-xl bg-red-100 border border-red-300 px-3 py-2 text-sm font-extrabold text-red-900 hover:bg-red-200 transition"
              >
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="hidden sm:inline">صدای فارسی</span>
              </button>
            )}

            {!isNative && (
              <a
                href="/invoice-reader-android.zip"
                download="invoice-reader-android.zip"
                className="hidden md:inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-sm font-bold text-slate-800 hover:bg-slate-100 transition"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>پروژه اندروید</span>
              </a>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-4 px-3.5 sm:px-4 py-4 pb-36">
        {(voiceStatus === 'missing' || voiceStatus === 'unsupported') && !showTtsGuide && (
          <button
            type="button"
            onClick={() => setShowTtsGuide(true)}
            className="flex w-full items-center justify-between gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-right text-amber-950 shadow-xs hover:bg-amber-100 transition"
          >
            <div className="flex items-center gap-3">
              <Volume2 className="h-7 w-7 shrink-0 text-amber-700" />
              <div>
                <div className="text-base font-extrabold">
                  {voiceStatus === 'unsupported'
                    ? 'موتور گفتار فارسی روی دستگاه فعال نیست'
                    : 'صدای فارسی گوشی نصب نیست'}
                </div>
                <div className="text-sm text-amber-900">
                  برای راهنمای نصب رایگان صدای فارسی، اینجا را لمس کنید
                </div>
              </div>
            </div>
          </button>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-center justify-between gap-3 rounded-2xl border-2 border-red-300 bg-red-50 p-4 text-red-900"
          >
            <div className="flex items-center gap-3">
              <AlertTriangle className="h-7 w-7 shrink-0 text-red-700" />
              <p className="text-base font-bold leading-relaxed">{errorMessage}</p>
            </div>
            <button
              type="button"
              onClick={() => void speakSafe(errorMessage)}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-800 hover:bg-red-200 transition"
              aria-label="شنیدن پیام خطا"
            >
              <Volume2 className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Start Screen */}
        {!pendingPhoto && !parsedDoc && !isProcessing && (
          <section className="flex flex-1 flex-col justify-center gap-4 py-2">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-xs">
              <div className="mx-auto mb-4 flex h-24 w-24 items-center justify-center rounded-3xl bg-teal-50 text-teal-700 border border-teal-100">
                <Camera className="h-14 w-14" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 mb-2">
                از هر نوشته یا فاکتور عکس بگیرید
              </h2>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-lg mx-auto">
                برنامه نوشته فارسی، فاکتور فروشگاه، برگه یا نامه را بدون نیاز به اینترنت می‌خواند و با صدای فارسی برایتان می‌گوید.
              </p>
            </div>

            {/* Huge Camera Button + Integrated Audio Guide */}
            <div className="flex items-stretch gap-2">
              <button
                type="button"
                onClick={handleTakePhoto}
                className="flex min-h-[88px] flex-1 items-center justify-center gap-3 rounded-3xl bg-teal-700 px-5 py-5 text-xl sm:text-2xl font-black text-white shadow-md hover:bg-teal-800 active:scale-[0.98] transition"
              >
                <Camera className="h-9 w-9 shrink-0" />
                <span>عکس گرفتن با دوربین</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void speakSafe(
                    'دکمه سبز دوربین را بزنید تا مستقیم از فاکتور یا برگه نوشته عکس بگیرید.'
                  )
                }
                className="flex w-16 shrink-0 items-center justify-center rounded-3xl bg-amber-100 border-2 border-amber-300 text-amber-900 hover:bg-amber-200 active:scale-95 transition"
                aria-label="راهنمای صوتی دکمه دوربین"
              >
                <Volume2 className="h-7 w-7" />
              </button>
            </div>

            {/* Huge Gallery Button + Integrated Audio Guide */}
            <div className="flex items-stretch gap-2">
              <button
                type="button"
                onClick={handlePickFromGallery}
                className="flex min-h-[78px] flex-1 items-center justify-center gap-3 rounded-3xl border-2 border-slate-300 bg-white px-5 py-4 text-xl font-extrabold text-slate-900 shadow-xs hover:bg-slate-50 active:scale-[0.98] transition"
              >
                <ImageIcon className="h-8 w-8 shrink-0 text-teal-700" />
                <span>انتخاب عکس از گالری</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void speakSafe(
                    'دکمه گالری را بزنید تا یک عکس ذخیره‌شده در گوشی را انتخاب کنید.'
                  )
                }
                className="flex w-16 shrink-0 items-center justify-center rounded-3xl bg-amber-100 border-2 border-amber-300 text-amber-900 hover:bg-amber-200 active:scale-95 transition"
                aria-label="راهنمای صوتی دکمه گالری"
              >
                <Volume2 className="h-7 w-7" />
              </button>
            </div>

            {/* Simple Privacy Toggle */}
            <button
              type="button"
              onClick={() => setAutoDeletePhotoAfterOcr((v) => !v)}
              className={`flex min-h-[56px] w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-right transition ${
                autoDeletePhotoAfterOcr
                  ? 'border-emerald-500 bg-emerald-50 text-emerald-950'
                  : 'border-slate-200 bg-white text-slate-700'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-6 w-6 shrink-0 text-emerald-700" />
                <span className="text-sm sm:text-base font-bold">
                  پاک کردن خودکار عکس بلافاصله بعد از خواندن متن
                </span>
              </div>
              <span className="text-sm font-black shrink-0">
                {autoDeletePhotoAfterOcr ? 'روشن' : 'خاموش'}
              </span>
            </button>

            {!isNative && (
              <a
                href="/invoice-reader-android.zip"
                download="invoice-reader-android.zip"
                className="md:hidden flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border border-slate-300 bg-slate-100 px-4 py-3 text-base font-bold text-slate-800"
              >
                <Download className="h-5 w-5 shrink-0" />
                <span>دانلود پروژه اندروید (ZIP)</span>
              </a>
            )}
          </section>
        )}

        {/* Pre-OCR Crop / Rotate / Enhance Step */}
        {pendingPhoto && !isProcessing && (
          <ImageEditor
            sourceUrl={pendingPhoto.dataUrl}
            autoRotatedDeg={pendingPhoto.autoRotatedDeg}
            onConfirm={(url, edits) => void handleConfirmImageEdits(url, edits)}
            onRepick={() => {
              setPendingPhoto(null);
            }}
            onSpeakGuide={(txt) => void speakSafe(txt)}
          />
        )}

        {/* OCR Progress Screen */}
        {isProcessing && (
          <section className="flex flex-col items-center justify-center gap-5 rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
            <Loader2 className="h-16 w-16 animate-spin text-teal-700" />
            <div className="space-y-2 w-full max-w-md">
              <h2 className="text-xl sm:text-2xl font-black text-slate-900">
                {ocrProgress.label || 'در حال خواندن متن...'}
              </h2>
              <div className="h-4 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full rounded-full bg-teal-700 transition-all duration-300"
                  style={{ width: `${ocrProgress.progress}%` }}
                />
              </div>
              <p className="text-sm text-slate-500">
                پردازش به‌صورت کامل داخل گوشی و بدون اینترنت انجام می‌شود
              </p>
            </div>
          </section>
        )}

        {/* Live Spoken Caption + Speech Controls (Speed, Volume, Pause/Resume, Repeat) */}
        {parsedDoc && !isProcessing && (
          <section className="flex flex-col gap-3">
            {spokenCaption && (
              <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-3 shadow-xs">
                <div className="flex items-start gap-2.5">
                  <Volume2
                    className={`h-6 w-6 shrink-0 mt-0.5 ${
                      speechState.status === 'speaking'
                        ? 'text-amber-700 animate-pulse'
                        : 'text-amber-800'
                    }`}
                  />
                  <p className="text-base sm:text-lg font-bold leading-relaxed text-slate-900">
                    {spokenCaption}
                  </p>
                </div>
              </div>
            )}

            {/* Audio Playback & Speed/Volume Control Panel */}
            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-xs space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {speechState.status === 'speaking' ? (
                  <button
                    type="button"
                    onClick={() => void speechController.pause()}
                    className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-amber-500 px-3 py-2 text-base font-black text-slate-950 hover:bg-amber-400 active:scale-95 transition"
                  >
                    <Pause className="h-5 w-5 shrink-0" />
                    <span>مکث</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void speechController.resume()}
                    disabled={speechState.sentences.length === 0}
                    className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-teal-700 px-3 py-2 text-base font-black text-white disabled:opacity-40 hover:bg-teal-800 active:scale-95 transition"
                  >
                    <Play className="h-5 w-5 shrink-0 fill-current" />
                    <span>ادامه</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void speechController.repeat()}
                  disabled={speechState.sentences.length === 0}
                  className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-base font-extrabold text-slate-900 disabled:opacity-40 hover:bg-slate-50 active:scale-95 transition"
                >
                  <RotateCcw className="h-5 w-5 shrink-0 text-teal-700" />
                  <span>تکرار</span>
                </button>

                <button
                  type="button"
                  onClick={() => void speechController.stop()}
                  className="flex min-h-[54px] items-center justify-center gap-2 rounded-xl bg-red-600 px-3 py-2 text-base font-black text-white hover:bg-red-700 active:scale-95 transition"
                >
                  <Square className="h-5 w-5 shrink-0 fill-current" />
                  <span>توقف</span>
                </button>
              </div>

              {/* Speed & Volume row */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <div className="flex items-center gap-1.5">
                  <Gauge className="h-5 w-5 text-slate-600 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-slate-700">سرعت:</span>
                  {[
                    { label: 'آهسته', val: 0.75 },
                    { label: 'معمولی', val: 0.95 },
                    { label: 'تند', val: 1.2 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => handleChangeRate(opt.val)}
                      className={`min-h-[40px] rounded-xl px-2.5 py-1 text-xs sm:text-sm font-extrabold transition ${
                        Math.abs(rate - opt.val) < 0.05
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  <Volume2 className="h-5 w-5 text-slate-600 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-slate-700">صدا:</span>
                  {[
                    { label: 'کم', val: 0.45 },
                    { label: 'متوسط', val: 0.75 },
                    { label: 'بلند', val: 1.0 },
                  ].map((opt) => (
                    <button
                      key={opt.val}
                      type="button"
                      onClick={() => handleChangeVolume(opt.val)}
                      className={`min-h-[40px] rounded-xl px-2.5 py-1 text-xs sm:text-sm font-extrabold transition ${
                        Math.abs(volume - opt.val) < 0.05
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Unclear/Empty Image Retry Card */}
            {!parsedDoc.isClear ? (
              <div className="rounded-3xl border-2 border-red-400 bg-red-50 p-5 text-center shadow-xs space-y-4">
                <AlertTriangle className="h-12 w-12 text-red-700 mx-auto" />
                <h2 className="text-xl sm:text-2xl font-black text-red-950">
                  {parsedDoc.hasText ? 'عکس واضح نیست' : 'متنی پیدا نشد'}
                </h2>
                <p className="text-base font-bold text-red-900 leading-relaxed">
                  {parsedDoc.unclearReason}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleTakePhoto}
                    className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl bg-teal-700 px-4 py-3 text-lg font-black text-white hover:bg-teal-800 transition"
                  >
                    <Camera className="h-6 w-6" />
                    <span>گرفتن عکس جدید</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePickFromGallery}
                    className="flex min-h-[64px] items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-4 py-3 text-lg font-extrabold text-slate-900 hover:bg-slate-50 transition"
                  >
                    <ImageIcon className="h-6 w-6 text-teal-700" />
                    <span>انتخاب عکس دیگر</span>
                  </button>
                </div>
              </div>
            ) : (
              <DocumentViewer
                imageSrc={documentImageSrc}
                parsed={parsedDoc}
                activeZoneId={activeZoneId}
                activeSentenceIndex={speechState.currentIndex}
                isSpeaking={speechState.status === 'speaking'}
                onSpeakSingle={(txt, zId) => void speakSafe(txt, zId)}
                onReadAllInvoice={handleReadAllInvoice}
                onReadAllText={handleReadAllText}
                onClearImageOnly={() => void handleClearImageOnly()}
                onSpeakGuide={(txt) => void speakSafe(txt)}
              />
            )}
          </section>
        )}
      </main>

      {/* Always-Accessible Bottom Thumb Zone */}
      <footer className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md px-3 py-3 shadow-[0_-4px_20px_rgba(15,23,42,0.08)]">
        <div className="mx-auto grid max-w-4xl grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => void speechController.stop()}
            className={`flex min-h-[64px] items-center justify-center gap-2 rounded-2xl px-3 py-3 text-base sm:text-lg font-black transition active:scale-[0.97] ${
              speechState.status === 'speaking'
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
            <Camera className="h-7 w-7 shrink-0" />
            <span>{parsedDoc || pendingPhoto ? 'عکس جدید' : 'دوربین'}</span>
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
          status={voiceStatus}
          reason={voiceReason}
          isNativeAndroid={isNative}
          onOpenInstall={() => void openAndroidTtsInstallSettings()}
          onRecheck={() => void refreshTtsStatus()}
          onClose={() => setShowTtsGuide(false)}
        />
      )}

      {showHistory && (
        <HistoryDrawer
          entries={historyEntries}
          onSelect={(entry) => {
            setShowHistory(false);
            setPendingPhoto(null);
            setCurrentHistoryId(entry.id);
            setDocumentImageSrc(entry.imageDataUrl);
            setParsedDoc(entry.parsed);
            setErrorMessage(null);
            void speakSafe(entry.title);
          }}
          onDeleteOne={(id) => {
            void deleteHistoryEntry(id).then(refreshHistory);
          }}
          onClearAll={() => {
            void clearAllHistory().then(refreshHistory);
          }}
          onClose={() => setShowHistory(false)}
          onSpeakGuide={(txt) => void speakSafe(txt)}
        />
      )}
    </div>
  );
}
