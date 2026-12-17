export type Tx = {
  id:string; type:"expense"|"income"|"transfer"; amount:number; category:string;
  note:string; account:string; date:string;
  essential:"unknown"|"essential"|"reducible"|"optional";
  source:"manual"|"sms"; rawSms?:string; pending?:boolean;
  sourceAddress?:string; smsKey?:string; balanceAfter?:number; balanceEffect?:"debit"|"credit";
};
export type Category={id:string;label:string};
export type BalanceSnapshot={account:string;address:string;balance:number;date:string};
export const DEFAULT_CATEGORIES:Category[]=[
 {id:"food",label:"خوراک و رستوران"},{id:"home",label:"خانه و قبوض"},
 {id:"transport",label:"حمل‌ونقل و خودرو"},{id:"shopping",label:"خرید شخصی"},
 {id:"health",label:"سلامت"},{id:"fun",label:"تفریح"},{id:"business",label:"مغازه و کار"},
 {id:"education",label:"آموزش"},{id:"debt",label:"قسط و بدهی"},
 {id:"savings",label:"پس‌انداز"},{id:"other",label:"سایر"}
];
export const CATEGORIES=DEFAULT_CATEGORIES;
export const ACCOUNTS=["نقدی","شخصی","مغازه","پس‌انداز"];
export const digits=(s:string)=>s.replace(/[۰-۹]/g,d=>"۰۱۲۳۴۵۶۷۸۹".indexOf(d).toString()).replace(/[٠-٩]/g,d=>"٠١٢٣٤٥٦٧٨٩".indexOf(d).toString());
export const money=(n:number)=>new Intl.NumberFormat("fa-IR",{maximumFractionDigits:0}).format(Math.round(n))+" تومان";
const numeric=(s:string)=>Number(digits(s).replace(/[,.،٬\s]/g,""));
const rialToToman=(n:number,body:string)=>/ریال/.test(body)&&!/تومان/.test(body)?Math.round(n/10):n;
export function parseBankBalance(body:string):number|null{
 const text=digits(body).replace(/[،٬]/g,",");
 const m=text.match(/(?:موجودی|مانده)(?:\\s*(?:قابل\\s*برداشت|حساب|کارت|شما|فعلی))*\\s*[:：]?\\s*([0-9][0-9,\\.\\s]*)/i);
 if(!m)return null;
 const n=numeric(m[1]);
 return Number.isFinite(n)&&n>=0?rialToToman(n,body):null;
}
export function parseBankSms(body:string):Omit<Tx,"id"|"date"|"source"|"category"|"note"|"account"|"essential">|null{
 const text=digits(body).replace(/[،٬]/g,",");
 if(!/(برداشت|خرید|واریز|دریافت|انتقال|کارت به کارت|پرداخت|کسر|وصول)/i.test(text))return null;
 const patterns=[
  /(?:مبلغ|به مبلغ)\s*[:：]?\s*([0-9][0-9,]{3,})/i,
  /(?:برداشت|خرید|واریز|دریافت|انتقال|پرداخت|کسر|وصول)[^0-9]{0,18}([0-9][0-9,]{3,})/i,
  /([0-9][0-9,]{3,})\s*(?:ریال|تومان)/i
 ];
 let amount:number|undefined;
 for(const p of patterns){const m=text.match(p);if(m){const n=numeric(m[1]);if(Number.isFinite(n)&&n>0){amount=n;break}}}
 if(!amount)return null;
 const isIncome=/(واریز|دریافت|وصول)/.test(text);
 const isTransfer=/(انتقال|کارت به کارت)/.test(text);
 const balanceAfter=parseBankBalance(body)??undefined;
 return {type:isTransfer?"transfer":isIncome?"income":"expense",amount:rialToToman(amount,body),rawSms:body,balanceAfter,balanceEffect:isIncome?"credit":"debit"};
}
export function summarize(txs:Tx[]){
 const confirmed=txs.filter(t=>!t.pending);
 const income=confirmed.filter(t=>t.type==="income").reduce((s,t)=>s+t.amount,0);
 const expenses=confirmed.filter(t=>t.type==="expense").reduce((s,t)=>s+t.amount,0);
 const optional=confirmed.filter(t=>t.type==="expense"&&t.essential==="optional").reduce((s,t)=>s+t.amount,0);
 return {income,expenses,optional,balance:income-expenses,count:confirmed.length};
}
