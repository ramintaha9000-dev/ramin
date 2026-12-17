export type TxType = "expense" | "income" | "transfer";
export type Tx = {
  id: string; type: TxType; amount: number; category: string; note: string;
  account: string; date: string; essential: "essential" | "reducible" | "optional" | "unknown";
  source: "manual" | "sms"; rawSms?: string;
};
export type Budget = { category: string; limit: number };
export const CATEGORIES = [
  { id: "food", label: "خوراک و رستوران", icon: "Utensils" },
  { id: "home", label: "خانه و قبض", icon: "House" },
  { id: "transport", label: "خودرو و رفت‌وآمد", icon: "Car" },
  { id: "shopping", label: "خرید شخصی", icon: "ShoppingBag" },
  { id: "health", label: "درمان و سلامت", icon: "HeartPulse" },
  { id: "fun", label: "تفریح", icon: "Ticket" },
  { id: "business", label: "مغازه و کار", icon: "BriefcaseBusiness" },
  { id: "education", label: "آموزش", icon: "GraduationCap" },
  { id: "debt", label: "قسط و بدهی", icon: "CreditCard" },
  { id: "other", label: "سایر", icon: "Ellipsis" }
] as const;
export const ACCOUNTS = ["شخصی", "مغازه", "نقدی", "پس‌انداز"];
export const money = (n: number) => new Intl.NumberFormat("fa-IR").format(Math.round(n)) + " تومان";
export const digits = (s: string) => s.replace(/[۰-۹]/g, d => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g, d => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
export function parseBankSms(body: string): Omit<Tx,"id"|"category"|"note"|"account"|"essential"|"source"> | null {
  const text = digits(body).replace(/[,،٬]/g, "").replace(/\s+/g, " ");
  const amountMatch = text.match(/(?:مبلغ|برداشت|واریز|خرید|انتقال)[^0-9]{0,20}([0-9]{4,})|([0-9]{4,})\s*(?:ریال|تومان)/i);
  if (!amountMatch) return null;
  let amount = Number(amountMatch[1] || amountMatch[2]);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  if (/ریال/.test(text) && !/تومان/.test(text)) amount = Math.round(amount / 10);
  let type: TxType = "expense";
  if (/واریز|دریافت|افزایش موجودی/.test(text)) type = "income";
  if (/انتقال|کارت به کارت/.test(text)) type = "transfer";
  if (/برداشت|خرید|پرداخت|خروج/.test(text)) type = "expense";
  return { type, amount, date: new Date().toISOString(), rawSms: body };
}
export function summarize(txs: Tx[]) {
  const expenses = txs.filter(t => t.type === "expense").reduce((s,t)=>s+t.amount,0);
  const income = txs.filter(t => t.type === "income").reduce((s,t)=>s+t.amount,0);
  const transfers = txs.filter(t => t.type === "transfer").reduce((s,t)=>s+t.amount,0);
  const optional = txs.filter(t => t.type === "expense" && t.essential === "optional").reduce((s,t)=>s+t.amount,0);
  return { expenses, income, transfers, balance: income-expenses, optional };
}