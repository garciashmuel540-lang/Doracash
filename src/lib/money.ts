// JSON values remain in córdobas for compatibility. All arithmetic uses integer centavos.
import type { Category, Contribution, Goal, LineItem, MoneyLocation, Period, Role } from "./finance.ts";
import type { BalanceCheck, Balances, Movement, Reconciliation } from "./daily.ts";

export const INPUT_LIMIT = 100_000_000;

export function cents(value: number) {
  if (!Number.isFinite(value)) throw new RangeError("Monto inválido");
  const magnitude = Math.abs(value);
  if (magnitude < .005) return 0;
  const [whole, fraction = ""] = String(magnitude).split(".");
  const units = Number(whole) * 100 + Number(fraction.padEnd(2, "0").slice(0, 2)) +
    (Number(fraction[2] ?? 0) >= 5 ? 1 : 0);
  if (!Number.isSafeInteger(units)) throw new RangeError("Monto fuera de rango");
  return value < 0 ? -units : units;
}
export function fromCents(units: number) {
  if (!Number.isSafeInteger(units)) throw new RangeError("Centavos fuera de rango");
  return units === 0 ? 0 : units / 100;
}
export const roundMoney = (value: number) => fromCents(cents(value));
export const sumMoney = (values: readonly number[]) => fromCents(values.reduce((n, v) => n + cents(v), 0));
export const addMoney = (...values: number[]) => sumMoney(values);
export const subtractMoney = (amount: number, ...outflows: number[]) => fromCents(cents(amount) - outflows.reduce((n, v) => n + cents(v), 0));
export const multiplyMoney = (amount: number, count: number) => fromCents(cents(amount) * count);
export const floorShare = (amount: number, numerator: number, denominator: number) =>
  fromCents(Number(BigInt(cents(amount)) * BigInt(numerator) / BigInt(denominator)));
export function percent(amount: number, base: number) {
  return cents(base) > 0 ? cents(amount) / cents(base) * 100 : 0;
}
export function goalProgress(saved: number, target: number) {
  const base = cents(target);
  return base <= 0 ? 0 : Math.max(0, Math.min(100, Number(BigInt(cents(saved)) * 100n / BigInt(base))));
}
export function validAmount(value: unknown, signed = false): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= INPUT_LIMIT &&
    (signed || value >= 0) && roundMoney(value) === value;
}
export function readAmount(raw: string, signed = false): number | null {
  const input = raw.trim().replace(/^C\$\s*/i, "");
  const grouped = /^-?\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(input);
  const value = grouped ? input.replaceAll(",", "") : input.replace(",", ".");
  if (!/^-?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value)) return null;
  const amount = Number(value);
  return validAmount(amount, signed) ? amount : null;
}
export const formatPlain = (amount: number) => String(roundMoney(amount));
const formatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
export function formatMoney(amount: number) {
  const units = cents(amount);
  return (units < 0 ? "−C$" : "C$") + formatter.format(Math.abs(units) / 100);
}
export function spendingAdvice(income: number, free: number) {
  const available = Math.max(0, free);
  const ahorroSugerido = Math.min(available, floorShare(income, 1, 10));
  const rest = subtractMoney(available, ahorroSugerido);
  const reservaSugerida = floorShare(rest, 4, 5);
  return { ahorroSugerido, reservaSugerida, gustosSugeridos: subtractMoney(rest, reservaSugerida) };
}
export function budgetMargin(income: number, opening: number, expenses: number, debts: number, savings: number, reserve: number) {
  return subtractMoney(addMoney(income, opening), expenses, debts, savings, reserve);
}

export const categoryTotal = (c: Category) => sumMoney(c.items.map(i => i.amount));
export function categoryPaidAmount(c: Category) {
  const total = categoryTotal(c);
  return c.paidAmount === undefined ? (c.paid ? total : 0) : Math.min(total, c.paidAmount);
}
export const categoryPendingAmount = (c: Category) => subtractMoney(categoryTotal(c), categoryPaidAmount(c));

export function pendingMoneyLocations(period: Pick<Period, "categories">): Balances {
  const due = { cash: 0, account: 0 };
  for (const c of period.categories) {
    const location = c.moneyLocation ?? "account";
    if (!categoryPaidAmount(c)) due[location] = addMoney(due[location], categoryTotal(c));
  }
  return due;
}
export const deferredPaymentsTotal = (p: Pick<Period, "categories">) =>
  sumMoney(p.categories.map(c => categoryPaidAmount(c) > 0 ? categoryPendingAmount(c) : 0));
export function splitPayment(category: Category) {
  let remaining = categoryPaidAmount(category);
  return category.items.map(item => {
    const paid = Math.min(remaining, item.amount);
    remaining = subtractMoney(remaining, paid);
    return { item, paid, pending: subtractMoney(item.amount, paid) };
  });
}
export function budgetItems(category: Category): LineItem[] {
  if (!categoryPaidAmount(category) || !categoryPendingAmount(category)) return category.items;
  return splitPayment(category).map(({ item, paid }) => ({ ...item, amount: paid }));
}
export const paidRubrosTotal = (p: Pick<Period, "categories">) => sumMoney(p.categories.map(categoryPaidAmount));
export const periodFunds = (p: Period) => addMoney(p.income, p.openingBalance ?? 0);
// Book balance before the first physical count.
export const estimatedBankBalance = (p: Period) => subtractMoney(periodFunds(p), paidRubrosTotal(p), p.setAside);
export const unlinkedSavings = (p: Period) => Math.max(0, subtractMoney(p.setAside, sumMoney(p.contributions.map(c => c.amount))));
export function roleAmount(p: Period, role: Role) {
  return sumMoney(p.categories.flatMap(c => budgetItems(c).filter(i => (i.roleOverride ?? c.role) === role).map(i => i.amount)));
}
export const periodExpenses = (p: Period) => addMoney(roleAmount(p, "need"), roleAmount(p, "debt"));
export const budgetSurplus = (p: Period, reserve: number) => budgetMargin(p.income, p.openingBalance ?? 0,
  roleAmount(p, "need"), roleAmount(p, "debt"), addMoney(roleAmount(p, "life"), p.setAside), reserve);
export function savingsTotals(periods: Period[], goals: Goal[]) {
  const accounts = sumMoney(goals.map(g => g.saved));
  const rubros = sumMoney(periods.flatMap(p => p.categories.flatMap(c => splitPayment(c)
    .filter(({ item }) => (item.roleOverride ?? c.role) === "life").map(({ paid }) => paid))));
  const unlinked = sumMoney(periods.map(unlinkedSavings));
  return { accounts, rubros, unlinked, total: addMoney(accounts, rubros, unlinked) };
}
export function monthExpenseEstimate(period: Period, periods: Period[]) {
  const siblings = periods.filter(p => p.start.slice(0, 7) === period.start.slice(0, 7));
  return siblings.length >= 2 ? sumMoney(siblings.map(periodExpenses)) : multiplyMoney(periodExpenses(period), 2);
}

export function sundayBudget(period: Period, start: string, untilExclusive: string) {
  const dayMs = 86400000;
  const first = new Date(start);
  const offset = (7 - first.getUTCDay()) % 7;
  const firstSunday = first.getTime() + offset * dayMs;
  const count = Math.max(0, Math.ceil((Date.parse(untilExclusive) - firstSunday) / (7 * dayMs)));
  const excluded = new Set(period.sundays?.excluded ?? []);
  const skipped = [...excluded].filter(d => d >= start && d < untilExclusive && new Date(d).getUTCDay() === 0).length;
  const remaining = Math.max(0, count - skipped);
  const perSunday = addMoney(period.sundays?.fare ?? 0, period.sundays?.food ?? 0);
  return { remaining, reserve: multiplyMoney(perSunday, remaining), firstSunday, count };
}


export function suggestAllocation(aside: number, goals: Goal[]) {
  let left = Math.max(0, aside);
  const ordered = [...goals].sort((a, b) => {
    if (a.kind === b.kind) return 0;
    return a.kind === "emergency" ? -1 : 1;
  });
  const contributions: Contribution[] = [];
  for (const goal of ordered) {
    const room = Math.max(0, subtractMoney(goal.target, goal.saved));
    const amount = Math.min(left, room);
    if (amount > 0) contributions.push({ goalId: goal.id, amount });
    left = subtractMoney(left, amount);
    if (left <= 0) break;
  }
  return contributions;
}

export function normalizePlan(
  aside: number,
  contributions: Contribution[],
  surplus: number,
  goalIds: Set<string>,
) {
  const cap = Math.max(0, surplus);
  const nextAside = Math.min(Math.max(0, aside), cap);
  const cleaned = contributions
    .filter((item) => goalIds.has(item.goalId))
    .map((item) => ({ goalId: item.goalId, amount: Math.max(0, item.amount) }))
    .filter((item) => item.amount > 0);
  const sum = sumMoney(cleaned.map(item => item.amount));
  if (sum <= nextAside) return { setAside: nextAside, contributions: cleaned };
  if (sum <= 0 || nextAside <= 0) return { setAside: nextAside, contributions: [] };
  let left = nextAside;
  let remaining = sum;
  const scaled = cleaned.map(item => {
    const amount = floorShare(left, cents(item.amount), cents(remaining));
    remaining = subtractMoney(remaining, item.amount);
    left = subtractMoney(left, amount);
    return { ...item, amount };
  }).filter(item => item.amount > 0);
  return { setAside: nextAside, contributions: scaled };
}


export function afterTransfer(balances: Balances, from: MoneyLocation, amount: number): Balances {
  const toCash = from === "account" ? amount : -amount;
  return { cash: addMoney(balances.cash, toCash), account: subtractMoney(balances.account, toCash) };
}

export function paymentSources(category: Category, entries: Movement[]): Balances {
  const current = category.moneyLocation ?? "account";
  const parts: { location: MoneyLocation; amount: number }[] = [];
  let total = 0;
  function settle(target: number, location: MoneyLocation) {
    let change = subtractMoney(target, total);
    if (change > 0) parts.push({ location, amount: change });
    // Refund the latest installments first, preserving their original funding sources.
    while (change < 0 && parts.length) {
      const last = parts[parts.length - 1];
      const removed = Math.min(-change, last.amount);
      last.amount = subtractMoney(last.amount, removed);
      change = addMoney(change, removed);
      if (!last.amount) parts.pop();
    }
    total = target;
  }
  const legacy = category.legacyPaidLocation ?? entries[0]?.location ?? current;
  settle(entries[0]?.before ?? 0, legacy);
  for (const m of entries) {
    settle(m.before ?? 0, m.location);
    settle(m.after ?? m.amount, m.location);
  }
  settle(categoryPaidAmount(category), entries.length ? current : legacy);
  const sources = { cash: 0, account: 0 };
  for (const part of parts) sources[part.location] = addMoney(sources[part.location], part.amount);
  return sources;
}

export function balanceFlow(period: Period): Balances {
  const cash = period.openingCash ?? 0;
  let flow = { cash, account: subtractMoney(periodFunds(period), period.setAside, cash) };
  const byCategory = new Map<string, Movement[]>();
  for (const m of period.movements ?? []) {
    if (m.kind === "transfer") flow = afterTransfer(flow, m.location, m.amount);
    else if (m.categoryId) {
      const group = byCategory.get(m.categoryId) ?? [];
      group.push(m);
      byCategory.set(m.categoryId, group);
    }
  }
  for (const c of period.categories) {
    const sources = paymentSources(c, byCategory.get(c.id) ?? []);
    flow.cash = subtractMoney(flow.cash, sources.cash);
    flow.account = subtractMoney(flow.account, sources.account);
  }
  return flow;
}
export const totalBalance = (b: Balances) => addMoney(b.cash, b.account);

export function expectedBalances(first: BalanceCheck, flow: Balances): Balances {
  return {
    account: addMoney(first.counted.account, flow.account, -first.flow.account),
    cash: addMoney(first.counted.cash, flow.cash, -first.flow.cash),
  };
}

export function currentBalances(period: Period): Balances {
  const flow = balanceFlow(period);
  return period.reconciliation ? expectedBalances(period.reconciliation.first, flow) : flow;
}

// Older counts only recorded the day. New counts also distinguish transfers on the same day.
function includedMovement(check: BalanceCheck, movement: Movement) {
  return movement.date === check.date ? Boolean(check.movementIds?.includes(movement.id)) : movement.date < check.date;
}

function mapChecks(record: Reconciliation, adjust: (check: BalanceCheck) => BalanceCheck): Reconciliation {
  return { ...record, first: adjust(record.first), last: adjust(record.last),
    ...(record.earlierComparisons && { earlierComparisons: record.earlierComparisons.map(adjust) }) };
}

export function updatePaycheckChecks(period: Period, amount: number, receivedOn?: string) {
  if (!period.reconciliation) return undefined;
  return mapChecks(period.reconciliation, check => {
    const previous = check.incomeAtCount ?? (period.incomeReceivedOn && period.incomeReceivedOn < check.date ? period.income : 0);
    const included = receivedOn && receivedOn !== check.date ? receivedOn < check.date : previous > 0;
    const incomeAtCount = included ? amount : 0;
    return { ...check, incomeAtCount, flow: { ...check.flow, account: addMoney(check.flow.account, incomeAtCount, -previous) } };
  });
}

// Replay only this rubro's installments that belong before a count. Later abonos
// can use a different source, and a refund reverses the latest installments first.
function categoryFlowAt(period: Period, categoryId: string, check: BalanceCheck): Balances {
  const category = period.categories.find(c => c.id === categoryId);
  if (!category) return { cash: 0, account: 0 };
  const entries = (period.movements ?? []).filter(m => m.categoryId === categoryId);
  const included = entries.filter(m => includedMovement(check, m));
  const first = included[0] ?? entries[0];
  // The first included snapshot can already contain installments that were
  // later redated past the count. Remove those deltas before replaying it.
  const preceding = included.length ? entries.slice(0, entries.indexOf(first)) : [];
  let paid = first?.before !== undefined
    ? Math.max(0, subtractMoney(first.before, sumMoney(preceding.map(m => m.amount))))
    : entries.length ? entries[0].before ?? 0 : categoryPaidAmount(category);
  const movements = included.map(m => {
    const before = paid;
    paid = Math.max(0, addMoney(paid, m.amount));
    return { ...m, before, after: paid };
  });
  const historical = { ...category, paidAmount: paid, legacyPaidLocation: category.legacyPaidLocation ?? first?.location ?? entries[0]?.location };
  return balanceFlow({ ...period, income: 0, openingBalance: 0, openingCash: 0, setAside: 0, categories: [historical], movements });
}

export function updateCategoryChecks(previous: Period, next: Period, categoryId: string) {
  if (!previous.reconciliation) return next;
  const reconciliation = mapChecks(previous.reconciliation, check => {
    const before = categoryFlowAt(previous, categoryId, check);
    const after = categoryFlowAt(next, categoryId, check);
    return { ...check, flow: { cash: addMoney(check.flow.cash, after.cash, -before.cash),
      account: addMoney(check.flow.account, after.account, -before.account) } };
  });
  return { ...next, reconciliation };
}

export function updateTransferChecks(record: Reconciliation | undefined, original?: Movement, replacement?: Movement) {
  if (!record) return record;
  function adjust(check: BalanceCheck) {
    let flow = check.flow;
    if (original && includedMovement(check, original)) flow = afterTransfer(flow, original.location, -original.amount);
    if (replacement && includedMovement(check, replacement)) flow = afterTransfer(flow, replacement.location, replacement.amount);
    return { ...check, flow };
  }
  return mapChecks(record, adjust);
}

export function worsensOverdraft(before: Balances, after: Balances) {
  return after.cash < Math.min(0, before.cash) || after.account < Math.min(0, before.account);
}

/** Offer a repair only when the deposit is outside every saved count and can explain the cash deficit. */
export function depositToReview(period: Period, balances = currentBalances(period)) {
  if (balances.cash >= 0) return null;
  const movement = period.movements?.filter(m => m.kind === "transfer").at(-1);
  if (!movement || movement.location !== "cash" ||
      (period.reconciliation && (includedMovement(period.reconciliation.last, movement) ||
        (!period.reconciliation.last.movementIds && movement.date === period.reconciliation.last.date)))) return null;
  const before = afterTransfer(balances, "account", movement.amount);
  if (before.cash < 0 || before.account < movement.amount) return null;
  return { movement, corrected: afterTransfer(before, "account", movement.amount) };
}


export function dailyAllowance(available: number, days: number) {
  return Number.isSafeInteger(days) && days > 0 ? floorShare(Math.max(0, available), 1, days) : null;
}


export const reconciliationAdjustment = (p: Period) => subtractMoney(totalBalance(currentBalances(p)), estimatedBankBalance(p));
export const availableAfterCount = (p: Period, reserve: number) => addMoney(budgetSurplus(p, reserve), Math.min(0, reconciliationAdjustment(p)));
export function exportRubroRows(period: Period): (string | number)[][] {
  return [
    ["Inicio", "Fin", "Rubro", "Monto C$", "Pagado C$", "Pendiente C$", "Origen previsto", "Nota", "Pagado en efectivo C$", "Pagado desde cuenta C$"],
    ...period.categories.map(c => {
      const sources = paymentSources(c, (period.movements ?? []).filter(m => m.categoryId === c.id));
      return [period.start, period.end, c.name, categoryTotal(c), categoryPaidAmount(c), categoryPendingAmount(c),
        c.moneyLocation === "cash" ? "Efectivo" : "Cuenta", c.note ?? "", sources.cash, sources.account];
    }),
  ];
}
