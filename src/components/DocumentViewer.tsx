import { useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  FileText,
  Play,
  Receipt,
  RotateCcw,
  Trash2,
  Volume2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  DocumentKind,
  ParsedDocumentResult,
  ParsedInvoiceItem,
  ParsedParagraph,
} from '../utils/documentParser';
import { formatAmountLabel } from '../utils/documentParser';
import { toPersianDigits } from '../utils/persianNumbers';

interface DocumentViewerProps {
  imageSrc: string | null;
  parsed: ParsedDocumentResult;
  activeZoneId: string | null;
  activeSentenceIndex: number;
  isSpeaking: boolean;
  onSpeakSingle: (text: string, zoneId: string | null) => void;
  onReadAllInvoice: () => void;
  onReadAllText: (startIndex?: number) => void;
  onClearImageOnly: () => void;
  onSpeakGuide: (guideText: string) => void;
}

export function DocumentViewer({
  imageSrc,
  parsed,
  activeZoneId,
  activeSentenceIndex,
  isSpeaking,
  onSpeakSingle,
  onReadAllInvoice,
  onReadAllText,
  onClearImageOnly,
  onSpeakGuide,
}: DocumentViewerProps) {
  const [viewMode, setViewMode] = useState<DocumentKind>(parsed.documentType);
  const [zoom, setZoom] = useState(1);

  const handleZoomIn = () => setZoom((z) => Math.min(2.5, Number((z + 0.35).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))));

  const handleTouchItem = (item: ParsedInvoiceItem) => {
    onSpeakSingle(item.speechText, item.id);
  };

  const handleTouchParagraph = (para: ParsedParagraph) => {
    onSpeakSingle(para.text, para.id);
  };

  const totalSentences = parsed.fullSentences.length;

  return (
    <div className="flex flex-col gap-4 w-full">
      {/* Honest warning for handwriting / low quality */}
      {parsed.qualityWarning && (
        <div className="flex items-start gap-3 rounded-2xl border-2 border-amber-400 bg-amber-50 p-4 text-amber-950">
          <AlertTriangle className="h-7 w-7 shrink-0 text-amber-700 mt-0.5" />
          <div className="flex-1 space-y-2">
            <p className="text-base font-extrabold leading-relaxed">
              {parsed.qualityWarning}
            </p>
            <button
              type="button"
              onClick={() => onSpeakSingle(parsed.qualityWarning || '', null)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-amber-200 px-3.5 py-2 text-sm font-bold text-amber-950 hover:bg-amber-300 transition"
            >
              <Volume2 className="h-5 w-5" />
              <span>شنیدن این هشدار</span>
            </button>
          </div>
        </div>
      )}

      {/* Mode switcher if invoice items AND paragraphs exist */}
      {parsed.items.length > 0 && parsed.paragraphs.length > 0 && (
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-200 p-1.5">
          <button
            type="button"
            onClick={() => setViewMode('invoice')}
            className={`flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-base font-extrabold transition ${
              viewMode === 'invoice'
                ? 'bg-white text-teal-900 shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <Receipt className="h-5 w-5 shrink-0" />
            <span>حالت فاکتور</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('text')}
            className={`flex min-h-[52px] items-center justify-center gap-2 rounded-xl px-3 py-2 text-base font-extrabold transition ${
              viewMode === 'text'
                ? 'bg-white text-teal-900 shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            <FileText className="h-5 w-5 shrink-0" />
            <span>حالت متن کامل</span>
          </button>
        </div>
      )}

      {/* Photo viewer with aligned touch zones (hidden if user cleared image for privacy) */}
      {imageSrc && (
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl px-3 py-2 shadow-xs">
            <span className="text-sm sm:text-base font-bold text-slate-800 px-1">
              {viewMode === 'invoice'
                ? 'روی هر ردیف کالا در عکس بزنید'
                : 'روی هر بند از نوشته در عکس بزنید'}
            </span>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoom <= 1}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-800 disabled:opacity-40 hover:bg-slate-200 transition"
                aria-label="کوچک‌نمایی"
              >
                <ZoomOut className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                disabled={zoom === 1}
                className="flex h-11 px-2.5 items-center justify-center rounded-xl bg-slate-100 text-slate-700 disabled:opacity-40 hover:bg-slate-200 transition"
                aria-label="اندازه اصلی"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoom >= 2.5}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800 border border-teal-200 disabled:opacity-40 hover:bg-teal-100 transition"
                aria-label="بزرگ‌نمایی"
              >
                <ZoomIn className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={onClearImageOnly}
                className="flex h-11 items-center gap-1.5 rounded-xl bg-red-50 border border-red-200 px-3 text-xs sm:text-sm font-bold text-red-800 hover:bg-red-100 transition"
                aria-label="پاک کردن تصویر پس از پردازش"
              >
                <Trash2 className="h-4 w-4 shrink-0" />
                <span>حذف عکس</span>
              </button>
            </div>
          </div>

          <div className="w-full overflow-auto rounded-3xl border-2 border-slate-200 bg-slate-100 shadow-sm max-h-[48vh]">
            <div
              className="relative mx-auto select-none"
              style={{
                width: `${zoom * 100}%`,
                minWidth: '100%',
              }}
            >
              <img
                src={imageSrc}
                alt="تصویر اسکن‌شده"
                className="block w-full h-auto pointer-events-none"
                draggable={false}
              />

              {viewMode === 'invoice' &&
                parsed.items.map((item) => {
                  const isActive = activeZoneId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleTouchItem(item)}
                      aria-label={item.speechText}
                      style={{
                        top: `${item.box.topPct}%`,
                        left: `${item.box.leftPct}%`,
                        width: `${item.box.widthPct}%`,
                        height: `${item.box.heightPct}%`,
                      }}
                      className={`absolute rounded-lg transition-all cursor-pointer ${
                        isActive
                          ? 'bg-amber-400/35 border-2 border-amber-500 shadow-md'
                          : 'bg-transparent hover:bg-teal-500/12 active:bg-amber-400/30 border border-teal-700/20'
                      }`}
                    >
                      <span className="sr-only">{item.name}</span>
                    </button>
                  );
                })}

              {viewMode === 'invoice' && parsed.grandTotal && (
                <button
                  type="button"
                  onClick={() =>
                    onSpeakSingle(parsed.grandTotal!.speechText, 'grand-total')
                  }
                  aria-label={parsed.grandTotal.speechText}
                  style={{
                    top: `${parsed.grandTotal.box.topPct}%`,
                    left: `${parsed.grandTotal.box.leftPct}%`,
                    width: `${parsed.grandTotal.box.widthPct}%`,
                    height: `${parsed.grandTotal.box.heightPct}%`,
                  }}
                  className={`absolute rounded-xl transition-all cursor-pointer ${
                    activeZoneId === 'grand-total'
                      ? 'bg-amber-400/40 border-3 border-amber-600 shadow-lg'
                      : 'bg-emerald-600/15 hover:bg-emerald-600/25 border-2 border-emerald-700/55'
                  }`}
                >
                  <span className="sr-only">جمع کل فاکتور</span>
                </button>
              )}

              {viewMode === 'text' &&
                parsed.paragraphs.map((para) => {
                  const isActive = activeZoneId === para.id;
                  return (
                    <button
                      key={para.id}
                      type="button"
                      onClick={() => handleTouchParagraph(para)}
                      aria-label={para.text}
                      style={{
                        top: `${para.box.topPct}%`,
                        left: `${para.box.leftPct}%`,
                        width: `${para.box.widthPct}%`,
                        height: `${para.box.heightPct}%`,
                      }}
                      className={`absolute rounded-lg transition-all cursor-pointer ${
                        isActive
                          ? 'bg-amber-400/35 border-2 border-amber-500 shadow-md'
                          : 'bg-transparent hover:bg-teal-500/12 active:bg-amber-400/30 border border-teal-700/20'
                      }`}
                    >
                      <span className="sr-only">{para.text}</span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* INVOICE MODE CONTROLS & INDEPENDENT ROW BUTTONS */}
      {viewMode === 'invoice' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReadAllInvoice}
              className="flex min-h-[68px] flex-1 items-center justify-center gap-3 rounded-2xl bg-teal-700 px-5 py-4 text-xl font-black text-white shadow-md hover:bg-teal-800 active:scale-[0.98] transition"
            >
              <Play className="h-7 w-7 shrink-0 fill-current" />
              <span>خواندن کل فاکتور</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onSpeakGuide(
                  'دکمه سبز کل فاکتور را از ابتدا تا انتها می‌خواند. همچنین می‌توانید روی دکمه هر کالا بزنید تا فقط همان کالا خوانده شود.'
                )
              }
              className="flex h-[68px] w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-900 hover:bg-amber-200 transition"
              aria-label="راهنمای صوتی فاکتور"
            >
              <Volume2 className="h-6 w-6" />
            </button>
          </div>

          {/* Independent Touch Button for Every Invoice Row */}
          {parsed.items.length > 0 && (
            <div className="flex flex-col gap-2.5">
              {parsed.items.map((item) => {
                const isActive = activeZoneId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleTouchItem(item)}
                    className={`flex min-h-[76px] w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-right shadow-xs transition active:scale-[0.98] ${
                      isActive
                        ? 'bg-amber-100 border-amber-500 text-slate-950'
                        : 'bg-white border-slate-200 text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white">
                        <Volume2 className="h-6 w-6" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-lg font-black text-slate-900 truncate">
                          {toPersianDigits(item.rowIndex)}. {item.name}
                        </div>
                        <div className="text-sm font-semibold text-slate-600 mt-0.5">
                          {item.quantity !== null
                            ? `تعداد: ${toPersianDigits(item.quantity)} ${item.unitLabel || 'عدد'}`
                            : 'تعداد: نامشخص'}
                          {item.unitPrice !== null &&
                            ` · فی: ${formatAmountLabel(item.unitPrice, item.currency)}`}
                        </div>
                      </div>
                    </div>
                    <div className="text-base sm:text-lg font-black tabular-nums text-teal-900 shrink-0">
                      {formatAmountLabel(item.totalPrice, item.currency)}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* Discount / Tax / Grand Total Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {parsed.discount && (
              <button
                type="button"
                onClick={() => onSpeakSingle(parsed.discount!.speechText, 'discount')}
                className={`flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-right transition ${
                  activeZoneId === 'discount'
                    ? 'bg-amber-100 border-amber-500'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="text-base font-extrabold text-slate-800">تخفیف</span>
                <span className="text-lg font-black tabular-nums text-slate-900">
                  {formatAmountLabel(parsed.discount.amount, parsed.discount.currency)}
                </span>
              </button>
            )}

            {parsed.tax && (
              <button
                type="button"
                onClick={() => onSpeakSingle(parsed.tax!.speechText, 'tax')}
                className={`flex min-h-[64px] items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-right transition ${
                  activeZoneId === 'tax'
                    ? 'bg-amber-100 border-amber-500'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="text-base font-extrabold text-slate-800">مالیات</span>
                <span className="text-lg font-black tabular-nums text-slate-900">
                  {formatAmountLabel(parsed.tax.amount, parsed.tax.currency)}
                </span>
              </button>
            )}
          </div>

          {parsed.grandTotal && (
            <button
              type="button"
              onClick={() => onSpeakSingle(parsed.grandTotal!.speechText, 'grand-total')}
              className={`flex min-h-[76px] w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 text-right shadow-sm border-2 transition active:scale-[0.98] ${
                activeZoneId === 'grand-total'
                  ? 'bg-amber-100 border-amber-500 text-slate-950'
                  : 'bg-emerald-50 border-emerald-600/40 text-emerald-950 hover:bg-emerald-100'
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white">
                  <Volume2 className="h-7 w-7" />
                </div>
                <div>
                  <div className="text-lg font-black">جمع کل فاکتور</div>
                  <div className="text-sm text-emerald-800">
                    برای شنیدن مبلغ نهایی لمس کنید
                  </div>
                </div>
              </div>
              <div className="text-xl sm:text-2xl font-black tabular-nums text-emerald-900">
                {formatAmountLabel(parsed.grandTotal.amount, parsed.grandTotal.currency)}
              </div>
            </button>
          )}
        </div>
      )}

      {/* GENERAL TEXT MODE CONTROLS & TOUCHABLE PARAGRAPHS / SENTENCES */}
      {viewMode === 'text' && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onReadAllText(0)}
              className="flex min-h-[68px] flex-1 items-center justify-center gap-3 rounded-2xl bg-teal-700 px-5 py-4 text-xl font-black text-white shadow-md hover:bg-teal-800 active:scale-[0.98] transition"
            >
              <Play className="h-7 w-7 shrink-0 fill-current" />
              <span>خواندن کل متن</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onSpeakGuide(
                  'دکمه سبز کل متن را جمله به جمله می‌خواند. همچنین می‌توانید هر بند یا جمله را لمس کنید تا همان بخش خوانده شود.'
                )
              }
              className="flex h-[68px] w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-900 hover:bg-amber-200 transition"
              aria-label="راهنمای صوتی خواندن متن"
            >
              <Volume2 className="h-6 w-6" />
            </button>
          </div>

          {/* Sentence-by-sentence navigation */}
          {totalSentences > 1 && (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() =>
                  onReadAllText(Math.max(0, activeSentenceIndex - 1))
                }
                className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-4 py-3 text-base font-extrabold text-slate-900 hover:bg-slate-50 active:scale-95 transition"
              >
                <ChevronRight className="h-6 w-6 text-teal-700" />
                <span>جمله قبلی</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onReadAllText(
                    Math.min(totalSentences - 1, activeSentenceIndex + (isSpeaking ? 1 : 0))
                  )
                }
                className="flex min-h-[56px] items-center justify-center gap-2 rounded-2xl border-2 border-slate-300 bg-white px-4 py-3 text-base font-extrabold text-slate-900 hover:bg-slate-50 active:scale-95 transition"
              >
                <span>جمله بعدی</span>
                <ChevronLeft className="h-6 w-6 text-teal-700" />
              </button>
            </div>
          )}

          {/* Paragraphs & Touchable Sentences */}
          <div className="flex flex-col gap-3">
            {parsed.paragraphs.map((para) => {
              const isActive = activeZoneId === para.id;
              return (
                <div
                  key={para.id}
                  dir={para.hasPersian ? 'rtl' : 'ltr'}
                  className={`rounded-2xl border-2 p-4 shadow-xs transition ${
                    isActive
                      ? 'bg-amber-50 border-amber-500'
                      : 'bg-white border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <button
                      type="button"
                      onClick={() => handleTouchParagraph(para)}
                      className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-base font-extrabold text-white hover:bg-teal-800 active:scale-95 transition"
                    >
                      <Volume2 className="h-5 w-5 shrink-0" />
                      <span>خواندن بند {toPersianDigits(para.index)}</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5 leading-loose text-lg font-semibold text-slate-900">
                    {para.sentences.map((sentence, sIdx) => (
                      <button
                        key={`${para.id}-s-${sIdx}`}
                        type="button"
                        onClick={() => onSpeakSingle(sentence, `${para.id}-s-${sIdx}`)}
                        className={`rounded-xl px-2 py-1 text-start transition ${
                          activeZoneId === `${para.id}-s-${sIdx}`
                            ? 'bg-amber-200 text-slate-950'
                            : 'hover:bg-slate-100 active:bg-amber-100'
                        }`}
                      >
                        {sentence}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
