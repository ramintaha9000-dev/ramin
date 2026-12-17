import type {Tx} from "../lib/finance";
const KEY="moneyyar.transactions.v1";
const readLocal=(key:string)=>{try{return JSON.parse(localStorage.getItem(key)||"null")}catch{return null}};
export function loadTransactions():Tx[]{try{return JSON.parse(localStorage.getItem(KEY)||"[]") as Tx[]}catch{return []}}
export function saveTransactions(txs:Tx[]){localStorage.setItem(KEY,JSON.stringify(txs))}
export function exportBackup(txs:Tx[],balances:unknown[]){
 const payload={
  app:"MoneyYar",legacyApp:"پول‌یار",version:3,exportedAt:new Date().toISOString(),
  transactions:txs,balances,extra:balances,
  profile:readLocal("moneyyar.profile.v1")||{},
  smsSources:readLocal("moneyyar.sms.sources.v1")||[],
  categories:readLocal("moneyyar.categories.v1")||[],
  selectedAccount:localStorage.getItem("moneyyar.selected.account.v1")||"همه حساب‌ها"
 };
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:"application/json"});
 const url=URL.createObjectURL(blob),a=document.createElement("a");
 a.href=url;a.download="moneyyar-backup.json";a.click();URL.revokeObjectURL(url);
}
