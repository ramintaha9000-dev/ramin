import { useState } from 'react';
import { Volume2, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import type { ParsedInvoiceItem, ParsedInvoiceResult } from '../utils/invoiceParser';
import { formatAmountLabel } from '../utils/invoiceParser';

interface InvoiceViewerProps {
  imageSrc: string;
  parsed: ParsedInvoiceResult;
  activeZoneId: string | null;
  onTouchItem: (item: ParsedInvoiceItem) => void;
  onTouchTotal: () => void;
}

export function InvoiceViewer({
  imageSrc,
  parsed,
  activeZoneId,
  onTouchItem,
  onTouchTotal,
}: InvoiceViewerProps) {
  const [zoom, setZoom] = useState(1);

  const handleZoomIn = () => setZoom((z) => Math.min(2.5, Number((z + 0.35).toFixed(2))));
  const handleZoomOut = () => setZoom((z) => Math.max(1, Number((z - 0.35).toFixed(2))));
  const handleZoomReset = () => setZoom(1);

  return (
    <div className="flex flex-col gap-3 w-full">
      {/* Zoom controls bar — large, simple icons */}
      <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl px-3 py-2 shadow-xs">
        <span className="text-sm sm:text-base font-bold text-slate-800 px-1">
          روی هر ردیف از عکس فاکتور بزنید تا خوانده شود
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleZoomOut}
            disabled={zoom <= 1}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-800 disabled:opacity-40 hover:bg-slate-200 active:scale-95 transition"
            aria-label="کوچک‌نمایی"
          >
            <ZoomOut className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={handleZoomReset}
            disabled={zoom === 1}
            className="flex h-11 px-2.5 items-center justify-center rounded-xl bg-slate-100 text-slate-700 disabled:opacity-40 hover:bg-slate-200 active:scale-95 transition"
            aria-label="اندازه اصلی"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={zoom >= 2.5}
            className="flex h-11 w-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800 border border-teal-200 disabled:opacity-40 hover:bg-teal-100 active:scale-95 transition"
            aria-label="بزرگ‌نمایی"
          >
            <ZoomIn className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Scrollable photo frame; overlay wrapper scales together with image so touch zones NEVER drift */}
      <div className="w-full overflow-auto rounded-3xl border-2 border-slate-200 bg-slate-100 shadow-sm max-h-[62vh]">
        <div
          className="relative mx-auto select-none"
          style={{
            width: `${zoom * 100}%`,
            minWidth: '100%',
          }}
        >
          <img
            src={imageSrc}
            alt="تصویر فاکتور"
            className="block w-full h-auto pointer-events-none"
            draggable={false}
          />

          {/* Item row touch zones */}
          {parsed.items.map((item) => {
            const isActive = activeZoneId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTouchItem(item)}
                aria-label={item.speechText}
                style={{
                  top: `${item.box.topPct}%`,
                  left: `${item.box.leftPct}%`,
                  width: `${item.box.widthPct}%`,
                  height: `${item.box.heightPct}%`,
                }}
                className={`absolute rounded-lg transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                  isActive
                    ? 'bg-amber-400/35 border-2 border-amber-500 shadow-md'
                    : 'bg-transparent hover:bg-teal-500/12 active:bg-amber-400/30 border border-teal-700/15'
                }`}
              >
                <span className="sr-only">{item.name}</span>
              </button>
            );
          })}

          {/* Grand Total touch zone */}
          {parsed.grandTotal && (
            <button
              type="button"
              onClick={onTouchTotal}
              aria-label={parsed.grandTotal.speechText}
              style={{
                top: `${parsed.grandTotal.box.topPct}%`,
                left: `${parsed.grandTotal.box.leftPct}%`,
                width: `${parsed.grandTotal.box.widthPct}%`,
                height: `${parsed.grandTotal.box.heightPct}%`,
              }}
              className={`absolute rounded-xl transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 ${
                activeZoneId === 'grand-total'
                  ? 'bg-amber-400/40 border-3 border-amber-600 shadow-lg'
                  : 'bg-emerald-600/15 hover:bg-emerald-600/25 active:bg-amber-400/35 border-2 border-emerald-700/55'
              }`}
            >
              <span className="sr-only">مبلغ کل فاکتور</span>
            </button>
          )}
        </div>
      </div>

      {/* Large accessible Grand Total quick-tap button when detected */}
      {parsed.grandTotal && (
        <button
          type="button"
          onClick={onTouchTotal}
          className={`flex min-h-[68px] w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 text-right shadow-sm border-2 transition active:scale-[0.98] ${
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
              <div className="text-base sm:text-lg font-extrabold">جمع کل فاکتور</div>
              <div className="text-xs sm:text-sm text-emerald-800">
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
  );
}
