export type Tx = { id:string; type:"expense"|"income"|"transfer"; amount:number; category:string; note:string; account:string; date:string; essential:"unknown"|"essential"|"reducible"|"optional"; source:"manual"|"sms"; rawSms?:string; pending?:boolean };
export const CATEGORIES = [
{id:"food",label:"خوراک و رستوران"},{id:"home",label:"خانه و قبوض"},{id:"transport",label:"حمل‌ونقل و خودرو"},{id:"shopping",label:"خرید شخصی"},{id:"health",label:"سلامت"},{id:"fun",label:"تفریح"},{id:"business",label:"مغازه و کار"},{id:"education",label:"آموزش"},{id:"debt",label:"قسط و بدهی"},{id:"other",label:"سایر"}
];
export const ACCOUNTS=["شخصی","مغازه","نقدی","پس‌انداز","بانک اول","بانک دوم"];
export const digits=(s:string)=>s.replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d).toString()).replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d).toString());
export const money=(n:number)=>new Intl.NumberFormat("fa-IR",{maximumFractionDigits:0}).format(n)+" تومان";
export function summarize(txs:Tx[]) { const confirmed=txs.filter(t=>!t.pending); const income=confirmed.filter(t=>t.type==="income").reduce((s,t)=>s+t.amount,0); const expenses=confirmed.filter(t=>t.type==="expense").reduce((s,t)=>s+t.amount,0); const optional=confirmed.filter(t=>t.type==="expense"&&t.essential==="optional").reduce((s,t)=>s+t.amount,0); return {income,expenses,optional,balance:income-expenses}; }
export function parseBankSms(body:string):Omit<Tx,"id"|"date"|"source"|"category"|"note"|"account"|"essential"> & {rawSms:string}|null {
 const text=digits(body).replace(/[,،٬]/g,""); const amountMatch=text.match(/(?:مبلغ|برداشت|خرید|واریز|انتقال)[^0-9]{0,20}([0-9]{4,})|([0-9]{4,})\s*(?:ریال|تومان)/i);
 if(!amountMatch) return null;
 const amount=Number(amountMatch[1]||amountMatch[2]); if(!Number.isFinite(amount)||amount<=0) return null;
 const isIncome=/واریز|دریافت|وصول/.test(body); const isTransfer=/انتقال|کارت به کارت/.test(body);
 return {type:isTransfer?"transfer":isIncome?"income":"expense",amount: /ریال/.test(body)&&!/تومان/.test(body)?Math.round(amount/10):amount,rawSms:body};
}
