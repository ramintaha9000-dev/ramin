const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
const ARABIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

export function normalizePersianText(input: string): string {
  let out = input
    .replace(/ي/g, 'ی')
    .replace(/ى/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/ۀ/g, 'ه')
    .replace(/أ|إ|آ/g, (m) => (m === 'آ' ? 'آ' : 'ا'))
    .replace(/\u200c+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (let i = 0; i < 10; i++) {
    out = out.replaceAll(PERSIAN_DIGITS[i], String(i));
    out = out.replaceAll(ARABIC_DIGITS[i], String(i));
  }
  return out;
}

export function normalizeDigitsOnly(input: string): string {
  let out = input;
  for (let i = 0; i < 10; i++) {
    out = out.replaceAll(PERSIAN_DIGITS[i], String(i));
    out = out.replaceAll(ARABIC_DIGITS[i], String(i));
  }
  return out;
}

export function toPersianDigits(value: number | string): string {
  const formatted =
    typeof value === 'number'
      ? value.toLocaleString('en-US')
      : value;
  return formatted.replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

/**
 * Extracts a clean positive numeric value from an OCR token if and only if
 * the token clearly represents a number/price/quantity without ambiguous noise.
 */
export function parseStrictNumericToken(rawToken: string): number | null {
  const normalized = normalizeDigitsOnly(rawToken)
    .replace(/[،,٬\s]/g, ',')
    .replace(/[٫.]/g, '.')
    .replace(/^[()\[\]:\-]+|[()\[\]:\-]+$/g, '');

  if (!normalized || !/\d/.test(normalized)) {
    return null;
  }

  // Reject tokens with mixed Persian/Latin letters inside numbers (OCR garbage)
  if (/[^\d.,]/.test(normalized)) {
    return null;
  }

  // Handle Persian invoice thousand separators written with dot (e.g. 1.500.000) or comma (1,500,000)
  const partsByDot = normalized.split('.');
  let cleanNumeric = normalized;

  if (partsByDot.length > 2 && partsByDot.slice(1).every((p) => p.length === 3)) {
    cleanNumeric = partsByDot.join('');
  } else if (
    partsByDot.length === 2 &&
    partsByDot[1].length === 3 &&
    !normalized.includes(',')
  ) {
    // e.g. "25.000" on Iranian invoices means 25,000
    cleanNumeric = partsByDot[0] + partsByDot[1];
  }

  cleanNumeric = cleanNumeric.replace(/,/g, '');

  if (!/^\d+(\.\d+)?$/.test(cleanNumeric)) {
    return null;
  }

  const parsed = Number(cleanNumeric);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
}

const ONES = [
  '',
  'یک',
  'دو',
  'سه',
  'چهار',
  'پنج',
  'شش',
  'هفت',
  'هشت',
  'نه',
];

const TEENS = [
  'ده',
  'یازده',
  'دوازده',
  'سیزده',
  'چهارده',
  'پانزده',
  'شانزده',
  'هفده',
  'هجده',
  'نوزده',
];

const TENS = [
  '',
  '',
  'بیست',
  'سی',
  'چهل',
  'پنجاه',
  'شصت',
  'هفتاد',
  'هشتاد',
  'نود',
];

const HUNDREDS = [
  '',
  'صد',
  'دویست',
  'سیصد',
  'چهارصد',
  'پانصد',
  'ششصد',
  'هفتصد',
  'هشتصد',
  'نهصد',
];

const SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون'];

function threeDigitsToPersian(n: number): string {
  if (n === 0) return '';
  const parts: string[] = [];
  const h = Math.floor(n / 100);
  const rem = n % 100;

  if (h > 0) parts.push(HUNDREDS[h]);

  if (rem >= 10 && rem < 20) {
    parts.push(TEENS[rem - 10]);
  } else {
    const t = Math.floor(rem / 10);
    const o = rem % 10;
    if (t > 0) parts.push(TENS[t]);
    if (o > 0) parts.push(ONES[o]);
  }

  return parts.join(' و ');
}

export function numberToPersianWords(num: number): string {
  if (!Number.isFinite(num)) return '';
  if (num === 0) return 'صفر';

  const rounded = Math.round(num);
  if (rounded === 0) return 'صفر';

  // Handle decimals like 1.5 or 2.5
  if (Math.abs(num - rounded) >= 0.05) {
    const intPart = Math.floor(num);
    const fracStr = num.toFixed(2).replace(/0+$/, '').split('.')[1];
    if (fracStr === '5') {
      const base = intPart === 0 ? 'نیم' : `${numberToPersianWords(intPart)} و نیم`;
      return base;
    }
  }

  let n = Math.abs(rounded);
  const chunks: string[] = [];
  let scaleIdx = 0;

  while (n > 0 && scaleIdx < SCALES.length) {
    const chunk = n % 1000;
    if (chunk > 0) {
      const words = threeDigitsToPersian(chunk);
      const scale = SCALES[scaleIdx];
      chunks.unshift(scale ? `${words} ${scale}` : words);
    }
    n = Math.floor(n / 1000);
    scaleIdx++;
  }

  return (num < 0 ? 'منفی ' : '') + chunks.join(' و ');
}
