import { FileText, History, Receipt, Trash2, Volume2, X } from 'lucide-react';
import type { HistoryEntry } from '../services/historyStorage';
import { toPersianDigits } from '../utils/persianNumbers';

interface HistoryDrawerProps {
  entries: HistoryEntry[];
  onSelect: (entry: HistoryEntry) => void;
  onDeleteOne: (id: string) => void;
  onClearAll: () => void;
  onClose: () => void;
  onSpeakGuide: (text: string) => void;
}

function formatDateFa(ts: number): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function HistoryDrawer({
  entries,
  onSelect,
  onDeleteOne,
  onClearAll,
  onClose,
  onSpeakGuide,
}: HistoryDrawerProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/60 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-800">
              <History className="h-7 w-7" />
            </div>
            <div>
              <h2 id="history-title" className="text-xl font-black text-slate-900">
                تاریخچه نوشته‌ها و فاکتورها
              </h2>
              <p className="text-sm text-slate-600">
                {toPersianDigits(entries.length)} مورد ذخیره شده روی گوشی شما
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                onSpeakGuide(
                  'در این بخش فاکتورها و متن‌های قبلی ذخیره شده‌اند. روی هر مورد بزنید تا دوباره باز و خوانده شود.'
                )
              }
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-100 text-amber-900 hover:bg-amber-200 transition"
              aria-label="راهنمای صوتی تاریخچه"
            >
              <Volume2 className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
              aria-label="بستن تاریخچه"
            >
              <X className="h-6 w-6" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {entries.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-slate-600 text-lg font-bold">
              هنوز هیچ فاکتور یا متنی در تاریخچه ذخیره نشده است.
            </div>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between gap-3 rounded-2xl border-2 border-slate-200 bg-white p-3.5 shadow-xs"
              >
                <button
                  type="button"
                  onClick={() => onSelect(entry)}
                  className="flex flex-1 items-center gap-3 text-right min-w-0"
                >
                  {entry.imageDataUrl ? (
                    <img
                      src={entry.imageDataUrl}
                      alt=""
                      className="h-16 w-16 rounded-xl object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-800 border border-teal-100">
                      {entry.documentType === 'invoice' ? (
                        <Receipt className="h-8 w-8" />
                      ) : (
                        <FileText className="h-8 w-8" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="text-lg font-black text-slate-900 truncate">
                      {entry.title}
                    </div>
                    <div className="text-xs sm:text-sm text-slate-500 mt-1">
                      {entry.documentType === 'invoice' ? 'فاکتور' : 'متن عادی'}
                      {' · '}
                      {formatDateFa(entry.createdAt)}
                      {!entry.imageDataUrl && ' · عکس پاک شده'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onDeleteOne(entry.id)}
                  className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700 hover:bg-red-100 transition"
                  aria-label="حذف این مورد"
                >
                  <Trash2 className="h-5 w-5" />
                </button>
              </div>
            ))
          )}
        </div>

        {entries.length > 0 && (
          <div className="border-t border-slate-200 p-4 bg-slate-50">
            <button
              type="button"
              onClick={onClearAll}
              className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-2xl bg-red-600 px-5 py-3 text-lg font-black text-white hover:bg-red-700 active:scale-[0.98] transition"
            >
              <Trash2 className="h-6 w-6" />
              <span>حذف کل تاریخچه</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
