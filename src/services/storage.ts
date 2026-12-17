import type { Budget, Tx } from "../lib/finance";
const TX_KEY = "moneyyar.transactions.v1";
const BUDGET_KEY = "moneyyar.budgets.v1";
export function loadTransactions(): Tx[] {
  try { return JSON.parse(localStorage.getItem(TX_KEY) || "[]") as Tx[]; } catch { return []; }
}
export function saveTransactions(items: Tx[]) { localStorage.setItem(TX_KEY, JSON.stringify(items)); }
export function loadBudgets(): Budget[] {
  try { return JSON.parse(localStorage.getItem(BUDGET_KEY) || "[]") as Budget[]; } catch { return []; }
}
export function saveBudgets(items: Budget[]) { localStorage.setItem(BUDGET_KEY, JSON.stringify(items)); }
export function exportBackup(txs: Tx[], budgets: Budget[]) {
  const blob = new Blob([JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), transactions: txs, budgets }, null, 2)], {type:"application/json"});
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = "moneyyar-backup.json"; a.click(); URL.revokeObjectURL(url);
}