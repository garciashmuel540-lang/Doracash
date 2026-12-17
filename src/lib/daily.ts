import type { MoneyLocation, Period } from "./finance.ts";
import { categoryDueDate, currentSundayReserve, dayAfterPeriod, todayInManagua } from "./finance.ts";
import { isDeferred, categoryPendingAmount, sundayBudget, totalBalance, currentBalances, dailyAllowance, availableAfterCount, sumMoney,
  subtractMoney, readAmount } from "./money.ts";
export { afterTransfer, paymentSources, balanceFlow, totalBalance, expectedBalances, expectedAtCheck, balanceComparison, currentBalances, reconciliationAdjustment,
  updatePaycheckChecks, updateCategoryChecks, updateTransferChecks, worsensOverdraft, depositToReview, dailyAllowance, exportRubroRows } from "./money.ts";

export type Movement = {
  id: string;
  kind: "expense" | "payment" | "transfer";
  name: string;
  date: string;
  amount: number;
  location: MoneyLocation;
  categoryId?: string;
  before?: number;
  deferredBefore?: boolean;
  after?: number;
};

export type Balances = Record<MoneyLocation, number>;
export type BalanceCheck = { date: string; counted: Balances; flow: Balances; incomeAtCount?: number; movementIds?: string[]; basis?: "book"; planExpected?: Balances };
export type Reconciliation = { first: BalanceCheck; last: BalanceCheck; earlierComparisons?: BalanceCheck[] };

export function hasComparison(record: Reconciliation) {
  if (record.last.basis === "book" || record.earlierComparisons !== undefined) return true;
  const { first, last } = record;
  return first.date !== last.date || first.counted.cash !== last.counted.cash ||
    first.counted.account !== last.counted.account || first.flow.cash !== last.flow.cash ||
    first.flow.account !== last.flow.account;
}
export function spendableSurplus(p: Period, reserve = currentSundayReserve(p)) { return availableAfterCount(p, reserve); }
export function savingsCapacity(p: Period) { return Math.max(0, Math.min(spendableSurplus(p), currentBalances(p).account)); }
export function inPeriod(date: string, p: Period) {
  return validDate(date) && date >= p.start.slice(0, 10) && date < dayAfterPeriod(p);
}

export { todayInManagua };

// A rubro stays payable until the user closes the period. Keep the actual
// payment date so a late payment is not applied to an earlier balance check.
export function canRecordPayment(p: Period, date: string, today = todayInManagua()) {
  return p.status === "open" && validDate(date) && date >= p.start.slice(0, 10) && date <= today;
}

export function validDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const timestamp = Date.parse(s);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === s;
}

export function parseExpense(text: string) {
  const match = /^(?:C\$\s*)?([\d.,]+)\s+(.+)$/i.exec(text.trim());
  const name = match?.[2].trim();
  if (!match || !name || name.length > 40) return null;
  const amount = readAmount(match[1]);
  if (amount === null || amount <= 0) return null;
  return { amount, name };
}

export function comparable(name: string) {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
}

export function repeatedCharges(entries: Movement[], name: string, amount: number, date: string) {
  const key = comparable(name);
  return entries.filter(m => m.kind !== "transfer" && m.date === date && m.amount === amount && comparable(m.name) === key);
}

/** Identify both entries in each group, including matches entered through the rubro editor. */
export function duplicateIds(entries: Movement[]) {
  const first = new Map<string, string>();
  const ids = new Set<string>();
  for (const entry of entries) {
    if (entry.kind === "transfer" || entry.amount <= 0) continue;
    const key = JSON.stringify([entry.date, entry.amount, comparable(entry.name)]);
    const previous = first.get(key);
    if (previous) { ids.add(previous); ids.add(entry.id); }
    else first.set(key, entry.id);
  }
  return ids;
}

const DAY = 86400000;

export function forecast(period: Period, today: string) {
  const end = period.end.slice(0, 10);
  const untilExclusive = dayAfterPeriod(period);
  const dueThrough = period.income > 0 ? end : (period.payday ?? end);
  const due = period.categories.flatMap(category => {
    const amount = isDeferred(category) ? 0 : categoryPendingAmount(category);
    const date = category.carriedDueDate ?? categoryDueDate(period.start, category.dueDay);
    return amount > 0 && date && date <= dueThrough ? [{ id: category.id, name: category.name, date, amount }] : [];
  }).sort((a, b) => a.date.localeCompare(b.date));
  const undated = sumMoney(period.categories.map(c => !isDeferred(c) && !c.dueDay && !c.carriedDueDate ? categoryPendingAmount(c) : 0));
  const start = today < period.start.slice(0, 10) ? period.start.slice(0, 10) : today;
  const days = Math.max(0, (Date.parse(untilExclusive) - Date.parse(start)) / DAY);
  const sundays = sundayBudget(period, start, untilExclusive);
  const available = availableAfterCount(period, sundays.reserve);
  let balance = totalBalance(currentBalances(period));
  const rows = due.map(entry => ({ ...entry, balance: balance = subtractMoney(balance, entry.amount) }));
  const daily = dailyAllowance(available, days);
  return { dueThrough, days, daily, rows, undated, sundays, available };
}
