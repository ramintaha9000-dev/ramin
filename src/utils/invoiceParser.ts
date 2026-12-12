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

export interface ParsedInvoiceTotal {
  amount: number;
  currency: 'تومان' | 'ریال';
  confidence: number;
  box: BoundingBoxPct;
  speechText: string;
  rawLine: string;
}

export interface ParsedInvoiceResult {
  isClear: boolean;
  unclearReason: string | null;
  currency: 'تومان' | 'ریال';
  items: ParsedInvoiceItem[];
  grandTotal: ParsedInvoiceTotal | null;
  rawTextPreview: string;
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
  'تخفیف',
  'مالیات',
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

function buildRowClusters(words: OcrWordBox[]): RowCluster[] {
  const validWords = words.filter((w) => {
    const clean = normalizePersianText(w.text);
    if (!clean) return false;
    const h = w.bbox.y1 - w.bbox.y0;
    const width = w.bbox.x1 - w.bbox.x0;
    return h >= 6 && width >= 3 && w.confidence >= 18;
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

  // Sort clusters top-to-bottom; sort words inside each cluster RTL (right-to-left)
  clusters.sort((a, b) => a.cy - b.cy);
  for (const c of clusters) {
    c.words.sort((a, b) => (b.bbox.x0 + b.bbox.x1) / 2 - (a.bbox.x0 + a.bbox.x1) / 2);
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
  cluster: RowCluster,
  imgW: number,
  imgH: number
): BoundingBoxPct {
  const x0 = Math.min(...cluster.words.map((w) => w.bbox.x0));
  const x1 = Math.max(...cluster.words.map((w) => w.bbox.x1));
  const padX = imgW * 0.015;
  const padY = Math.max(4, (cluster.y1 - cluster.y0) * 0.18);

  const clampedLeft = Math.max(0, x0 - padX);
  const clampedTop = Math.max(0, cluster.y0 - padY);
  const clampedRight = Math.min(imgW, x1 + padX);
  const clampedBottom = Math.min(imgH, cluster.y1 + padY);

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
  const sentences: string[] = [`نام کالا: ${name}.`];

  if (quantity !== null) {
    const unitWord = unitLabel || 'عدد';
    sentences.push(`تعداد: ${numberToPersianWords(quantity)} ${unitWord}.`);
  }

  if (unitPrice !== null) {
    const perUnit = unitLabel ? `هر ${unitLabel}` : 'هر واحد';
    sentences.push(
      `قیمت ${perUnit}: ${numberToPersianWords(unitPrice)} ${currency}.`
    );
  }

  if (totalPrice !== null) {
    sentences.push(
      `جمع این کالا: ${numberToPersianWords(totalPrice)} ${currency}.`
    );
  }

  return sentences.join(' ');
}

function isTotalRowText(normalizedLine: string, rowIdx: number, totalRows: number): boolean {
  if (TOTAL_KEYWORDS.some((kw) => normalizedLine.includes(kw))) {
    return true;
  }
  // Bottom third "جمع" or "مجموع" without "جمع ردیف"
  if (
    rowIdx >= Math.floor(totalRows * 0.55) &&
    (normalizedLine.includes('جمع') || normalizedLine.includes('مجموع')) &&
    !normalizedLine.includes('جمع ردیف')
  ) {
    return true;
  }
  return false;
}

export function parseInvoiceFromOcrWords(
  words: OcrWordBox[],
  imgW: number,
  imgH: number,
  rawText: string
): ParsedInvoiceResult {
  const clusters = buildRowClusters(words);
  const currency = detectCurrency(clusters);

  if (clusters.length === 0 || imgW <= 0 || imgH <= 0) {
    return {
      isClear: false,
      unclearReason: 'متن واضحی در عکس پیدا نشد. لطفاً در نور کافی و بدون لرزش دوباره عکس بگیرید.',
      currency,
      items: [],
      grandTotal: null,
      rawTextPreview: rawText.trim(),
    };
  }

  const { headerIndex, anchors } = detectHeaderAnchors(clusters);
  const items: ParsedInvoiceItem[] = [];
  let grandTotal: ParsedInvoiceTotal | null = null;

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

    // Skip obvious invoice metadata/header/footer noise lines unless they are total lines
    const isTotal = isTotalRowText(fullLine, idx, clusters.length);

    if (!isTotal && NON_ITEM_NOISE_KEYWORDS.some((kw) => fullLine.includes(kw))) {
      continue;
    }

    // Separate numeric tokens from Persian text tokens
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
        // Check if token contains a clean unit word
        const cleanedWord = item.norm.replace(/[^\u0600-\u06FFa-zA-Z0-9\s]/g, '').trim();
        if (!cleanedWord || cleanedWord.length < 1) continue;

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

    // 1) Handle Grand Total Row
    if (isTotal && numericTokens.length > 0) {
      // Pick the largest plausible monetary value (usually leftmost on RTL invoice)
      const monetaryCandidates = numericTokens.filter((n) => n.value >= 100);
      const chosen =
        monetaryCandidates.length > 0
          ? monetaryCandidates.reduce((best, cur) => (cur.value > best.value ? cur : best))
          : numericTokens[numericTokens.length - 1];

      if (chosen.conf >= 35 && chosen.value > 0) {
        const box = clusterToBox(cluster, imgW, imgH);
        const speechText = `مبلغ کل فاکتور: ${numberToPersianWords(chosen.value)} ${currency}.`;
        grandTotal = {
          amount: chosen.value,
          currency,
          confidence: chosen.conf,
          box,
          speechText,
          rawLine: fullLine,
        };
      }
      continue;
    }

    // 2) Handle Item Row
    // Need at least one descriptive Persian word and at least one clear price/amount
    const persianNameWords = textTokens
      .filter((t) => /[\u0600-\u06FF]/.test(t.text))
      .map((t) => t.text);

    if (persianNameWords.length === 0 || numericTokens.length === 0) {
      continue;
    }

    // Numeric tokens are sorted RTL (rightmost first -> leftmost last)
    let workingNums = [...numericTokens];

    // Drop leading row index (ردیف ۱، ۲، ۳...) on the far right if >= 2 numbers remain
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
      // Assign using learned column X positions
      for (const n of workingNums) {
        const dQty = Math.abs(n.cx - anchors.qtyX);
        const dUnit = Math.abs(n.cx - anchors.unitPriceX);
        const dTot = Math.abs(n.cx - anchors.totalPriceX);
        const minD = Math.min(dQty, dUnit, dTot);
        if (minD === dTot && totalPrice === null) {
          totalPrice = n.value;
        } else if (minD === dUnit && unitPrice === null) {
          unitPrice = n.value;
        } else if (minD === dQty && quantity === null && n.value <= 10000) {
          quantity = n.value;
        }
      }
    }

    // Fallback or fill using standard RTL invoice column order: [qty, unitPrice, totalPrice]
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
      } else if (workingNums.length === 1) {
        if (workingNums[0].value >= 100) {
          totalPrice = workingNums[0].value;
        }
      }
    }

    // Strict confidence & anti-guessing validation:
    // Never invent an unread price; require at least one clear monetary figure with acceptable OCR confidence
    const hasReliableMoney =
      (totalPrice !== null && totalPrice >= 50) || (unitPrice !== null && unitPrice >= 50);

    if (!hasReliableMoney || avgRowConf < 32) {
      continue;
    }

    // Cross-check arithmetic if all three exist; if wildly inconsistent and low-conf, reject rather than guess!
    if (quantity !== null && unitPrice !== null && totalPrice !== null) {
      const expected = quantity * unitPrice;
      const ratio = expected > 0 ? totalPrice / expected : 1;
      if ((ratio < 0.8 || ratio > 1.2) && avgRowConf < 50) {
        continue;
      }
    }

    const itemName = persianNameWords.join(' ').trim();
    if (itemName.length < 2) continue;

    const rowIdx = items.length + 1;
    const speechText = buildItemSpeech(
      itemName,
      quantity,
      detectedUnit,
      unitPrice,
      totalPrice,
      currency
    );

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
      box: clusterToBox(cluster, imgW, imgH),
      speechText,
      rawLine: fullLine,
    });
  }

  // Overall clarity validation:
  // If we found neither valid item rows nor a reliable grand total, tell the user photo is unclear
  if (items.length === 0 && !grandTotal) {
    return {
      isClear: false,
      unclearReason:
        'عکس واضح نیست و قیمت ردیف‌ها با اطمینان خوانده نشد. لطفاً عکس صاف‌تر و پرنورتری از فاکتور بگیرید.',
      currency,
      items: [],
      grandTotal: null,
      rawTextPreview: rawText.trim(),
    };
  }

  // If items exist but average confidence across matched rows is too shaky
  if (items.length > 0) {
    const overallConf =
      items.reduce((sum, item) => sum + item.confidence, 0) / items.length;
    if (overallConf < 36) {
      return {
        isClear: false,
        unclearReason:
          'کیفیت متن در عکس کافی نیست. برای جلوگیری از خواندن عدد اشتباه، لطفاً دوباره عکس واضح‌تری بگیرید.',
        currency,
        items: [],
        grandTotal: null,
        rawTextPreview: rawText.trim(),
      };
    }
  }

  return {
    isClear: true,
    unclearReason: null,
    currency,
    items,
    grandTotal,
    rawTextPreview: rawText.trim(),
  };
}

export function formatAmountLabel(
  amount: number | null,
  currency: 'تومان' | 'ریال'
): string {
  if (amount === null) return 'نامشخص';
  return `${toPersianDigits(amount)} ${currency}`;
}
