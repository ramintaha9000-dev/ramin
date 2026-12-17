import type {Tx} from "../lib/finance";
const KEY="moneyyar.transactions.v1";
export function loadTransactions():Tx[]{try{return JSON.parse(localStorage.getItem(KEY)||"[]") as Tx[]}catch{return []}}
export function saveTransactions(txs:Tx[]){localStorage.setItem(KEY,JSON.stringify(txs))}
export function exportBackup(txs:Tx[],extra:unknown[]){const blob=new Blob([JSON.stringify({app:"پول‌یار",version:2,exportedAt:new Date().toISOString(),transactions:txs,extra,profile:JSON.parse(localStorage.getItem("moneyyar.profile.v1")||"{}")},null,2)],{type:"application/json"});const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download="moneyyar-backup.json";a.click();URL.revokeObjectURL(url)}
