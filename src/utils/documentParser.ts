import {
  normalizePersianText,
  numberToPersianWords,
  parseStrictNumericToken,
  toPersianDigits,
} from './persianNumbers';

export interface OcrWordBox {
  text: string;
  confidence: number;
  bbox: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  };
}

export interface BoundingBoxPct {
  topPct: number;
  leftPct: number;
  widthPct: number;
  heightPct: number;
}

export interface ParsedInvoiceItem {
  id: string;
  rowIndex: number;
  name: string;
  quantity: number | null;
  unitLabel: string;
  unitPrice: number | null;
  totalPrice: number | null;
  currency: 'تومان' | 'ریال';
  confidence: number;
  box: BoundingBoxPct;
  speechText: string;
  rawLine: string;
}

export interface ParsedInvoiceSummaryField {
  label: string;
  amount: number;
  currency: 'تومان' | 'ریال';
  confidence: number;
  box: BoundingBoxPct;
  speechText: string;
}

export interface ParsedParagraph {
  id: string;
  index: number;
  text: string;
  sentences: string[];
  box: BoundingBoxPct;
  confidence: number;
  hasPersian: boolean;
  hasEnglish: boolean;
}

export type DocumentKind = 'invoice' | 'text';

export interface ParsedDocumentResult {
  documentType: DocumentKind;
  hasText: boolean;
  isClear: boolean;
  isLikelyHandwritten: boolean;
  averageConfidence: number;
  qualityWarning: string | null;
  unclearReason: string | null;
  currency: 'تومان' | 'ریال';
  // Invoice fields
  items: ParsedInvoiceItem[];
  discount: ParsedInvoiceSummaryField | null;
  tax: ParsedInvoiceSummaryField | null;
  grandTotal: ParsedInvoiceSummaryField | null;
  // General document fields
  paragraphs: ParsedParagraph[];
  fullSentences: string[];
  fullText: string;
}

interface RowCluster {
  words: OcrWordBox[];
  y0: number;
  y1: number;
  cy: number;
}

interface ColumnAnchors {
  nameX?: number;
  qtyX?: number;
  unitPriceX?: number;
  totalPriceX?: number;
}

const UNIT_WORDS = [
  'کیسه',
  'عدد',
  'بسته',
  'کارتن',
  'کیلو',
  'کیلوگرم',
  'گرم',
  'بطری',
  'لیتر',
  'متر',
  'جفت',
  'دست',
  'شاخه',
  'ورق',
  'قوطی',
  'شیشه',
  'تخته',
  'رول',
  'جعبه',
  'گونی',
  'دانه',
  'حبه',
  'پیمانه',
  'شانه',
];

const HEADER_KEYWORDS = [
  'شرح',
  'کالا',
  'نام',
  'ردیف',
  'تعداد',
  'مقدار',
  'واحد',
  'فی',
  'قیمت',
  'مبلغ',
  'جمع',
];

const TOTAL_KEYWORDS = [
  'جمع کل',
  'مبلغ کل',
  'قابل پرداخت',
  'جمع فاکتور',
  'جمع نهایی',
  'مجموع کل',
  'مجموع فاکتور',
  'کل فاکتور',
  'مبلغ نهایی',
  'خالص پرداختی',
];

const DISCOUNT_KEYWORDS = ['تخفیف', 'کسورات', 'کسر'];
const TAX_KEYWORDS = ['مالیات', 'ارزش افزوده', 'عوارض'];

const INVOICE_HINT_KEYWORDS = [
  'فاکتور',
  'صورتحساب',
  'تعداد',
  'فی',
  'جمع کل',
  'مبلغ کل',
  'قابل پرداخت',
  'تومان',
  'ریال',
  'شرح کالا',
  'نام کالا',
  'تخفیف',
  'مالیات',
];

const NON_ITEM_NOISE_KEYWORDS = [
  'تلفن',
  'موبایل',
  'آدرس',
  'نشانی',
  'تاریخ',
  'شماره فاکتور',
  'خریدار',
  'فروشنده',
  'مشتری',
  'کد ملی',
  'کد اقتصادی',
  'امضا',
  'مهر',
  'حساب',
  'کارت',
  'شبا',
];

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function hasMeaningfulLetters(text: string): boolean {
  return /[\u0600-\u06FFa-zA-Z0-9]/.test(text);
}

function buildRowClusters(words: OcrWordBox[]): RowCluster[] {
  const validWords = words.filter((w) => {
    const clean = normalizePersianText(w.text);
    if (!clean || !hasMeaningfulLetters(clean)) return false;
    const h = w.bbox.y1 - w.bbox.y0;
    const width = w.bbox.x1 - w.bbox.x0;
    return h >= 6 && width >= 3 && w.confidence >= 15;
  });

  if (validWords.length === 0) return [];

  const heights = validWords.map((w) => w.bbox.y1 - w.bbox.y0);
  const medHeight = Math.max(12, median(heights));
  const rowMergeThreshold = medHeight * 0.62;

  const sortedByY = [...validWords].sort(
    (a, b) => (a.bbox.y0 + a.bbox.y1) / 2 - (b.bbox.y0 + b.bbox.y1) / 2
  );

  const clusters: RowCluster[] = [];

  for (const word of sortedByY) {
    const wCy = (word.bbox.y0 + word.bbox.y1) / 2;
    let bestCluster: RowCluster | null = null;
    let bestDist = Infinity;

    for (const cluster of clusters) {
      const dist = Math.abs(wCy - cluster.cy);
      if (dist <= rowMergeThreshold && dist < bestDist) {
        bestDist = dist;
        bestCluster = cluster;
      }
    }

    if (bestCluster) {
      bestCluster.words.push(word);
      bestCluster.y0 = Math.min(bestCluster.y0, word.bbox.y0);
      bestCluster.y1 = Math.max(bestCluster.y1, word.bbox.y1);
      bestCluster.cy =
        bestCluster.words.reduce((sum, item) => sum + (item.bbox.y0 + item.bbox.y1) / 2, 0) /
        bestCluster.words.length;
    } else {
      clusters.push({
        words: [word],
        y0: word.bbox.y0,
        y1: word.bbox.y1,
        cy: wCy,
      });
    }
  }

  clusters.sort((a, b) => a.cy - b.cy);
  for (const c of clusters) {
    const lineJoined = c.words.map((w) => w.text).join(' ');
    const hasPersian = /[\u0600-\u06FF]/.test(lineJoined);
    // RTL for Persian/mixed lines; LTR for pure English lines
    c.words.sort((a, b) => {
      const ax = (a.bbox.x0 + a.bbox.x1) / 2;
      const bx = (b.bbox.x0 + b.bbox.x1) / 2;
      return hasPersian ? bx - ax : ax - bx;
    });
  }

  return clusters;
}

function detectCurrency(clusters: RowCluster[]): 'تومان' | 'ریال' {
  let rialHits = 0;
  let tomanHits = 0;
  for (const c of clusters) {
    const text = normalizePersianText(c.words.map((w) => w.text).join(' '));
    if (text.includes('ریال')) rialHits++;
    if (text.includes('تومان') || text.includes('تومن')) tomanHits++;
  }
  return rialHits > tomanHits ? 'ریال' : 'تومان';
}

function detectHeaderAnchors(clusters: RowCluster[]): {
  headerIndex: number;
  anchors: ColumnAnchors;
} {
  let bestIdx = -1;
  let bestHits = 0;
  const anchors: ColumnAnchors = {};

  clusters.forEach((cluster, idx) => {
    const rowWords = cluster.words.map((w) => normalizePersianText(w.text));
    const hits = rowWords.filter((wt) =>
      HEADER_KEYWORDS.some((kw) => wt.includes(kw))
    ).length;

    if (hits >= 2 && hits > bestHits) {
      bestHits = hits;
      bestIdx = idx;
    }
  });

  if (bestIdx >= 0) {
    for (const w of clusters[bestIdx].words) {
      const t = normalizePersianText(w.text);
      const cx = (w.bbox.x0 + w.bbox.x1) / 2;
      if (t.includes('شرح') || t.includes('نام') || t.includes('کالا')) {
        anchors.nameX = cx;
      } else if (t.includes('تعداد') || t.includes('مقدار')) {
        anchors.qtyX = cx;
      } else if (t.includes('فی') || t.includes('واحد') || t.includes('قیمت')) {
        anchors.unitPriceX = cx;
      } else if (t.includes('جمع') || t.includes('مبلغ') || t.includes('کل')) {
        anchors.totalPriceX = cx;
      }
    }
  }

  return { headerIndex: bestIdx, anchors };
}

function clusterToBox(
  words: OcrWordBox[],
  imgW: number,
  imgH: number
): BoundingBoxPct {
  const x0 = Math.min(...words.map((w) => w.bbox.x0));
  const y0 = Math.min(...words.map((w) => w.bbox.y0));
  const x1 = Math.max(...words.map((w) => w.bbox.x1));
  const y1 = Math.max(...words.map((w) => w.bbox.y1));

  const padX = imgW * 0.015;
  const padY = Math.max(4, (y1 - y0) * 0.18);

  const clampedLeft = Math.max(0, x0 - padX);
  const clampedTop = Math.max(0, y0 - padY);
  const clampedRight = Math.min(imgW, x1 + padX);
  const clampedBottom = Math.min(imgH, y1 + padY);

  return {
    leftPct: (clampedLeft / imgW) * 100,
    topPct: (clampedTop / imgH) * 100,
    widthPct: Math.max(8, ((clampedRight - clampedLeft) / imgW) * 100),
    heightPct: Math.max(3.2, ((clampedBottom - clampedTop) / imgH) * 100),
  };
}

function buildItemSpeech(
  name: string,
  quantity: number | null,
  unitLabel: string,
  unitPrice: number | null,
  totalPrice: number | null,
  currency: 'تومان' | 'ریال'
): string {
  const parts: string[] = [`نام کالا ${name}`];

  if (quantity !== null) {
    const unitWord = unitLabel || 'عدد';
    parts.push(`تعداد ${numberToPersianWords(quantity)} ${unitWord}`);
  }

  if (unitPrice !== null) {
    parts.push(`قیمت واحد ${numberToPersianWords(unitPrice)} ${currency}`);
  }

  if (totalPrice !== null) {
    parts.push(`مبلغ کل ${numberToPersianWords(totalPrice)} ${currency}`);
  }

  return parts.join('، ') + '.';
}

function isTotalRowText(normalizedLine: string, rowIdx: number, totalRows: number): boolean {
  if (TOTAL_KEYWORDS.some((kw) => normalizedLine.includes(kw))) {
    return true;
  }
  if (
    rowIdx >= Math.floor(totalRows * 0.55) &&
    (normalizedLine.includes('جمع') || normalizedLine.includes('مجموع')) &&
    !normalizedLine.includes('جمع ردیف')
  ) {
    return true;
  }
  return false;
}

function buildParagraphs(
  clusters: RowCluster[],
  imgW: number,
  imgH: number
): ParsedParagraph[] {
  if (clusters.length === 0) return [];

  const lineHeights = clusters.map((c) => c.y1 - c.y0);
  const medLineH = Math.max(14, median(lineHeights));
  const paraGapThreshold = medLineH * 1.15;

  const groups: RowCluster[][] = [];
  let currentGroup: RowCluster[] = [clusters[0]];

  for (let i = 1; i < clusters.length; i++) {
    const prev = clusters[i - 1];
    const curr = clusters[i];
    const verticalGap = curr.y0 - prev.y1;

    if (verticalGap > paraGapThreshold) {
      groups.push(currentGroup);
      currentGroup = [curr];
    } else {
      currentGroup.push(curr);
    }
  }
  groups.push(currentGroup);

  const paragraphs: ParsedParagraph[] = [];

  groups.forEach((group, idx) => {
    const lines = group.map((cluster) =>
      cluster.words
        .map((w) => w.text.trim())
        .filter(Boolean)
        .join(' ')
    );
    const text = lines.join(' ').replace(/\s+/g, ' ').trim();
    if (!text || !hasMeaningfulLetters(text)) return;

    const allWords = group.flatMap((g) => g.words);
    const avgConf =
      allWords.reduce((s, w) => s + w.confidence, 0) / Math.max(1, allWords.length);

    const sentences = text
      .split(/(?<=[.!؟؛\n])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    paragraphs.push({
      id: `para-${idx + 1}`,
      index: paragraphs.length + 1,
      text,
      sentences: sentences.length > 0 ? sentences : [text],
      box: clusterToBox(allWords, imgW, imgH),
      confidence: avgConf,
      hasPersian: /[\u0600-\u06FF]/.test(text),
      hasEnglish: /[a-zA-Z]/.test(text),
    });
  });

  return paragraphs;
}

export function parseDocumentFromOcrWords(
  words: OcrWordBox[],
  imgW: number,
  imgH: number
): ParsedDocumentResult {
  const clusters = buildRowClusters(words);
  const currency = detectCurrency(clusters);

  if (clusters.length === 0 || imgW <= 0 || imgH <= 0) {
    return {
      documentType: 'text',
      hasText: false,
      isClear: false,
      isLikelyHandwritten: false,
      averageConfidence: 0,
      qualityWarning: null,
      unclearReason:
        'هیچ نوشته‌ای در تصویر پیدا نشد. لطفاً مطمئن شوید صفحه نوشته داخل کادر است و نور کافی دارد.',
      currency,
      items: [],
      discount: null,
      tax: null,
      grandTotal: null,
      paragraphs: [],
      fullSentences: [],
      fullText: '',
    };
  }

  const allValidWords = clusters.flatMap((c) => c.words);
  const averageConfidence =
    allValidWords.reduce((sum, w) => sum + w.confidence, 0) /
    Math.max(1, allValidWords.length);

  // Build general paragraphs first so every readable document works
  const paragraphs = buildParagraphs(clusters, imgW, imgH);
  const fullText = paragraphs.map((p) => p.text).join('\n');
  const fullSentences = paragraphs.flatMap((p) => p.sentences);

  // Handwriting / low-quality detection heuristics
  const wordHeights = allValidWords.map((w) => w.bbox.y1 - w.bbox.y0);
  const medH = median(wordHeights);
  const heightVarianceRatio =
    medH > 0
      ? wordHeights.filter((h) => Math.abs(h - medH) > medH * 0.55).length /
        wordHeights.length
      : 0;

  const isLikelyHandwritten =
    (averageConfidence >= 25 && averageConfidence < 58 && heightVarianceRatio > 0.35) ||
    (averageConfidence >= 25 && averageConfidence < 48);

  // Extract invoice structures
  const { headerIndex, anchors } = detectHeaderAnchors(clusters);
  const items: ParsedInvoiceItem[] = [];
  let discount: ParsedInvoiceSummaryField | null = null;
  let tax: ParsedInvoiceSummaryField | null = null;
  let grandTotal: ParsedInvoiceSummaryField | null = null;

  for (let idx = 0; idx < clusters.length; idx++) {
    if (idx <= headerIndex) continue;

    const cluster = clusters[idx];
    const rowWordsNorm = cluster.words.map((w) => ({
      word: w,
      norm: normalizePersianText(w.text),
      cx: (w.bbox.x0 + w.bbox.x1) / 2,
    }));

    const fullLine = rowWordsNorm.map((x) => x.norm).join(' ').trim();
    if (!fullLine) continue;

    const isTotal = isTotalRowText(fullLine, idx, clusters.length);
    const isDiscount = DISCOUNT_KEYWORDS.some((kw) => fullLine.includes(kw));
    const isTax = TAX_KEYWORDS.some((kw) => fullLine.includes(kw));

    if (
      !isTotal &&
      !isDiscount &&
      !isTax &&
      NON_ITEM_NOISE_KEYWORDS.some((kw) => fullLine.includes(kw))
    ) {
      continue;
    }

    const numericTokens: { value: number; cx: number; conf: number }[] = [];
    const textTokens: { text: string; cx: number; conf: number }[] = [];
    let detectedUnit = '';

    for (const item of rowWordsNorm) {
      const parsedNum = parseStrictNumericToken(item.norm);
      if (parsedNum !== null) {
        numericTokens.push({
          value: parsedNum,
          cx: item.cx,
          conf: item.word.confidence,
        });
      } else {
        const cleanedWord = item.norm
          .replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, '')
          .trim();
        if (!cleanedWord) continue;

        if (UNIT_WORDS.includes(cleanedWord) && !detectedUnit) {
          detectedUnit = cleanedWord;
          continue;
        }
        if (cleanedWord === 'تومان' || cleanedWord === 'ریال' || cleanedWord === 'تومن') {
          continue;
        }
        textTokens.push({
          text: cleanedWord,
          cx: item.cx,
          conf: item.word.confidence,
        });
      }
    }

    const avgRowConf =
      cluster.words.reduce((sum, w) => sum + w.confidence, 0) / cluster.words.length;

    const pickMonetary = () => {
      const candidates = numericTokens.filter((n) => n.value >= 100);
      return candidates.length > 0
        ? candidates.reduce((best, cur) => (cur.value > best.value ? cur : best))
        : numericTokens[numericTokens.length - 1];
    };

    if (isDiscount && numericTokens.length > 0 && !isTotal) {
      const chosen = pickMonetary();
      if (chosen.conf >= 30 && chosen.value > 0) {
        discount = {
          label: 'تخفیف',
          amount: chosen.value,
          currency,
          confidence: chosen.conf,
          box: clusterToBox(cluster.words, imgW, imgH),
          speechText: `تخفیف فاکتور: ${numberToPersianWords(chosen.value)} ${currency}.`,
        };
      }
      continue;
    }

    if (isTax && numericTokens.length > 0 && !isTotal) {
      const chosen = pickMonetary();
      if (chosen.conf >= 30 && chosen.value > 0) {
        tax = {
          label: 'مالیات',
          amount: chosen.value,
          currency,
          confidence: chosen.conf,
          box: clusterToBox(cluster.words, imgW, imgH),
          speechText: `مالیات: ${numberToPersianWords(chosen.value)} ${currency}.`,
        };
      }
      continue;
    }

    if (isTotal && numericTokens.length > 0) {
      const chosen = pickMonetary();
      if (chosen.conf >= 32 && chosen.value > 0) {
        grandTotal = {
          label: 'جمع کل فاکتور',
          amount: chosen.value,
          currency,
          confidence: chosen.conf,
          box: clusterToBox(cluster.words, imgW, imgH),
          speechText: `مبلغ کل فاکتور: ${numberToPersianWords(chosen.value)} ${currency}.`,
        };
      }
      continue;
    }

    // Item row candidate
    const nameWords = textTokens
      .filter((t) => /[\u0600-\u06FFa-zA-Z]/.test(t.text))
      .map((t) => t.text);

    if (nameWords.length === 0 || numericTokens.length === 0) {
      continue;
    }

    let workingNums = [...numericTokens];
    if (
      workingNums.length >= 3 &&
      workingNums[0].cx > imgW * 0.72 &&
      Number.isInteger(workingNums[0].value) &&
      workingNums[0].value >= 1 &&
      workingNums[0].value <= 50 &&
      workingNums[0].value === items.length + 1
    ) {
      workingNums = workingNums.slice(1);
    }

    let quantity: number | null = null;
    let unitPrice: number | null = null;
    let totalPrice: number | null = null;

    if (
      anchors.qtyX !== undefined &&
      anchors.unitPriceX !== undefined &&
      anchors.totalPriceX !== undefined &&
      workingNums.length >= 2
    ) {
      for (const n of workingNums) {
        const dQty = Math.abs(n.cx - anchors.qtyX);
        const dUnit = Math.abs(n.cx - anchors.unitPriceX);
        const dTot = Math.abs(n.cx - anchors.totalPriceX);
        const minD = Math.min(dQty, dUnit, dTot);
        if (minD === dTot && totalPrice === null) totalPrice = n.value;
        else if (minD === dUnit && unitPrice === null) unitPrice = n.value;
        else if (minD === dQty && quantity === null && n.value <= 10000) quantity = n.value;
      }
    }

    if (totalPrice === null && unitPrice === null && quantity === null) {
      if (workingNums.length >= 3) {
        const last = workingNums[workingNums.length - 1].value;
        const mid = workingNums[workingNums.length - 2].value;
        const first = workingNums[workingNums.length - 3].value;
        if (first <= 10000) {
          quantity = first;
          unitPrice = mid;
          totalPrice = last;
        } else {
          unitPrice = mid;
          totalPrice = last;
        }
      } else if (workingNums.length === 2) {
        const rightNum = workingNums[0].value;
        const leftNum = workingNums[1].value;
        if (rightNum <= 500 && leftNum >= 500 && rightNum < leftNum) {
          quantity = rightNum;
          totalPrice = leftNum;
        } else if (rightNum >= 500 && leftNum >= rightNum) {
          unitPrice = rightNum;
          totalPrice = leftNum;
        } else {
          totalPrice = leftNum;
        }
      } else if (workingNums.length === 1 && workingNums[0].value >= 100) {
        totalPrice = workingNums[0].value;
      }
    }

    const hasReliableMoney =
      (totalPrice !== null && totalPrice >= 50) ||
      (unitPrice !== null && unitPrice >= 50);

    if (!hasReliableMoney || avgRowConf < 30) {
      continue;
    }

    const itemName = nameWords.join(' ').trim();
    if (itemName.length < 2) continue;

    const rowIdx = items.length + 1;
    items.push({
      id: `row-${rowIdx}`,
      rowIndex: rowIdx,
      name: itemName,
      quantity,
      unitLabel: detectedUnit,
      unitPrice,
      totalPrice,
      currency,
      confidence: avgRowConf,
      box: clusterToBox(cluster.words, imgW, imgH),
      speechText: buildItemSpeech(
        itemName,
        quantity,
        detectedUnit,
        unitPrice,
        totalPrice,
        currency
      ),
      rawLine: fullLine,
    });
  }

  // Determine if document is an invoice vs general text
  const normalizedFull = normalizePersianText(fullText);
  const invoiceKeywordHits = INVOICE_HINT_KEYWORDS.filter((kw) =>
    normalizedFull.includes(kw)
  ).length;

  const isInvoice =
    (items.length >= 2) ||
    (items.length >= 1 && (grandTotal !== null || headerIndex >= 0 || invoiceKeywordHits >= 2)) ||
    (grandTotal !== null && invoiceKeywordHits >= 2);

  // Overall image quality gate
  const hasAnyReadableContent =
    paragraphs.length > 0 && fullText.replace(/\s+/g, '').length >= 2;

  if (!hasAnyReadableContent || averageConfidence < 24) {
    return {
      documentType: isInvoice ? 'invoice' : 'text',
      hasText: hasAnyReadableContent,
      isClear: false,
      isLikelyHandwritten: false,
      averageConfidence,
      qualityWarning: null,
      unclearReason:
        'عکس تار یا کم‌نور است و متن با اطمینان خوانده نشد. لطفاً عکس صاف‌تر و روشن‌تری بگیرید.',
      currency,
      items: [],
      discount: null,
      tax: null,
      grandTotal: null,
      paragraphs: [],
      fullSentences: [],
      fullText: '',
    };
  }

  const qualityWarning = isLikelyHandwritten
    ? 'توجه: این نوشته شبیه دست‌خط یا تصویر کم‌کیفیت است. تشخیص دست‌خط محدود است و احتمال اشتباه در برخی کلمات وجود دارد.'
    : null;

  return {
    documentType: isInvoice ? 'invoice' : 'text',
    hasText: true,
    isClear: true,
    isLikelyHandwritten,
    averageConfidence,
    qualityWarning,
    unclearReason: null,
    currency,
    items,
    discount,
    tax,
    grandTotal,
    paragraphs,
    fullSentences,
    fullText,
  };
}

export function buildFullInvoiceSpeechList(doc: ParsedDocumentResult): string[] {
  const lines: string[] = [];
  for (const item of doc.items) {
    lines.push(item.speechText);
  }
  if (doc.discount) lines.push(doc.discount.speechText);
  if (doc.tax) lines.push(doc.tax.speechText);
  if (doc.grandTotal) lines.push(doc.grandTotal.speechText);
  return lines;
}

export function formatAmountLabel(
  amount: number | null,
  currency: 'تومان' | 'ریال'
): string {
  if (amount === null) return 'نامشخص';
  return `${toPersianDigits(amount)} ${currency}`;
}
