import { addMoney, subtractMoney, validAmount, cents, floorShare, INPUT_LIMIT, emptyLafiseRule, postLafiseSavings, lafisePaid, lafiseSource, quincenaCashPlan } from "./money.ts";
import { readSnapshot } from "./snapshot.ts";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import {
  currentSundayReserve, normalizePlan,
  categoryTotal,

  categoryPaidAmount,
  categoryPendingAmount,
  categoriesForNextPeriod,
  allPaymentsComplete,
  nextQuincena,
  previousClosed,
  currentQuincena,

  type Category,
  openPeriod,
  uid,
  unlinkedSavings,
  type Contribution,
  type Data,
  type Goal,
  type GoalKind,
  type LineItem,
  type MoneyLocation,
  type Period,
  type Role,
} from "./finance.ts";
import { balanceFlow, currentBalances, totalBalance, canRecordPayment, inPeriod, savingsCapacity, spendableSurplus, updateCategoryChecks, updatePaycheckChecks, updateTransferChecks, worsensOverdraft, depositToReview, hasComparison, repeatedCharges, todayInManagua, validDate, type Balances, type Movement } from "./daily.ts";

type Undo = () => boolean;

type ExpenseInput = { name: string; amount: number; date: string; location: MoneyLocation; categoryId?: string };
type Store = {
  backupNeedsReview: boolean;
  recordExpense: (periodId: string, entry: ExpenseInput, allowDuplicate: boolean) => "duplicate" | "invalid" | Movement;
  editMovement: (periodId: string, original: Movement, edit: Pick<Movement, "name" | "amount" | "date"> & { location?: MoneyLocation }) => string | null;
  setSundayPlan: (periodId: string, plan: NonNullable<Period["sundays"]>) => void;
  restoreMovement: (periodId: string, id: string) => boolean;
  undoMovement: (periodId: string, id: string) => boolean;
  correctDepositToWithdrawal: (periodId: string, movement: Movement) => boolean;
  recordTransfer: (periodId: string, from: MoneyLocation, amount: number) => Movement | null;
  checkBalances: (periodId: string, counted: Balances, edit?: "first" | "last", basis?: "book" | "legacy" | "plan") => boolean;
  removeLastCheck: (periodId: string) => boolean;
  setPayday: (periodId: string, date: string) => boolean;
  periods: Period[];
  goals: Goal[];
  theme: Data["theme"];
  introDismissed: boolean;
  intent: "apartar" | null;
  setTheme: (theme: Data["theme"]) => void;
  savePaycheck: (periodId: string, amount: number, receivedOn?: string) => boolean;
  setItemAmount: (itemId: string, amount: number) => boolean;
  setItemRole: (itemId: string, role: Role) => void;
  renameItem: (itemId: string, name: string) => void;
  addItem: (categoryId: string, name: string, amount: number) => boolean;
  removeItem: (itemId: string) => boolean;
  addCategory: (name: string, role: Role) => string | null;
  renameCategory: (categoryId: string, name: string) => void;
  setCategoryNote: (categoryId: string, note: string) => void;
  setCategoryRole: (categoryId: string, role: Role) => void;
  setCategoryMoneyLocation: (categoryId: string, moneyLocation: MoneyLocation) => void;
  setDeferred: (id: string, defer: boolean) => void;
  setCategoryPayment: (categoryId: string, payment: number | "full") => Undo | null;
  setCategorySchedule: (categoryId: string, schedule: Pick<Category, "dueDay" | "recurring">) => void;
  removeCategory: (categoryId: string) => void;
  savePlan: (setAside: number, contributions: Contribution[]) => void;
  addGoal: (input: { name: string; target: number; saved: number; kind: GoalKind }) => void;
  updateGoal: (id: string, patch: Partial<Goal>) => void;
  removeGoal: (id: string) => void;
  addToGoal: (id: string, amount: number) => void;
  transferToSavings: (name: string, amount: number) => Undo | null;
  enableLafiseSavings: (periodId: string, boxGoalId: string, accountGoalId: string) => boolean;
  recoverUnlinkedSavings: (amount: number) => boolean;
  closePeriod: () => void;
  openNext: (copyRecurring?: boolean, archiveOpen?: boolean, completedPeriodId?: string, carry?: number) => void;
  dismissIntro: () => void;
  requestApartar: () => void;
  clearIntent: () => void;
  importFinance: (data: unknown) => boolean;
  reset: () => void;
};

function mapOpen(state: Store, updater: (period: Period) => Period): Partial<Store> {
  let goals = state.goals;
  const periods = state.periods.map(period => {
    if (period.status !== "open") return period;
    let next = updater(period);
    if (next.categories !== period.categories && next.categories.some(c => c.deferRemainder && (!categoryPaidAmount(c) || !categoryPendingAmount(c)))) {
      next = { ...next, categories: next.categories.map(c => c.deferRemainder && (!categoryPaidAmount(c) || !categoryPendingAmount(c)) ? { ...c, deferRemainder: false } : c) };
    }
    // Changes unrelated to this rubro must not create or retry automatic postings.
    if (!next.lafiseSavings || lafisePaid(period) === lafisePaid(next)) return next;
    const posted = postLafiseSavings(next, goals);
    goals = posted.goals;
    return posted.period;
  });
  return goals === state.goals ? { periods } : { periods, goals };
}

function withItems(period: Period, itemId: string, updater: (item: LineItem) => LineItem): Period {
  return {
    ...period,
    categories: period.categories.map((category) => ({
      ...category,
      items: category.items.map((item) => (item.id === itemId ? updater(item) : item)),
    })),
  };
}

function returnContribution(period: Period, goalId: string, decrease: number): Period {
  const contributions = period.contributions ?? [];
  const linked = contributions.find((entry) => entry.goalId === goalId);
  if (!linked || decrease <= 0) return period;
  const returned = Math.min(decrease, linked.amount, period.setAside || 0);
  const remaining = subtractMoney(linked.amount, returned);
  return {
    ...period,
    setAside: subtractMoney(period.setAside, returned),
    contributions: contributions.flatMap((entry) =>
      entry.goalId !== goalId ? [entry] : remaining > 0 ? [{ ...entry, amount: remaining }] : [],
    ),
  };
}

// Once closed, the unpaid part belongs to the next period only.
function archiveCategories(p: Period) {
  return p.categories.map(c => categoryPaidAmount(c) && categoryPendingAmount(c)
    ? { ...c, deferRemainder: true } : c);
}

const initialState: Pick<Store, "periods" | "goals" | "theme" | "introDismissed" | "intent"> = {
  periods: [] as Period[],
  goals: [] as Goal[],
  theme: "dark",
  introDismissed: false,
  intent: null,
};

// Keep an unreadable backup available for export until the user explicitly restores one.
let protectedBackup = false;
function persistedFields({ periods, goals, theme, introDismissed }: Store) {
  return { periods, goals, theme, introDismissed };
}
const storage = createJSONStorage<ReturnType<typeof persistedFields>>(() => {
  const device = window.localStorage;
  return {
    getItem(key) {
      const raw = device.getItem(key);
      if (raw === null) { protectedBackup = false; return null; }
      try {
        const envelope = JSON.parse(raw);
        if (envelope?.state && (envelope.version ?? 0) === 0) return raw;
      } catch { /* Keep original bytes in storage for recovery. */ }
      return JSON.stringify({ state: null, version: 0 });
    },
    setItem(key, value) { if (!protectedBackup) device.setItem(key, value); },
    removeItem(key) { if (!protectedBackup) device.removeItem(key); },
  };
});

export const useFinance = create<Store>()(
  persist<Store, [], [], ReturnType<typeof persistedFields>>(
    (set, get) => ({
      ...initialState,
      backupNeedsReview: false,
      dismissIntro: () => set({ introDismissed: true }),
      setTheme: (theme) => set({ theme }),
      requestApartar: () => set({ intent: "apartar" }),
      clearIntent: () => set({ intent: null }),

      savePaycheck: (periodId, amount, receivedOn) => {
        const state = get();
        const period = openPeriod(state);
        if (period?.id !== periodId || !validAmount(amount)) return false;
        if (receivedOn && (!validDate(receivedOn) || receivedOn > todayInManagua())) return false;
        if (amount > 0 && !period.income && !receivedOn) return false;
        set(mapOpen(state, current => ({ ...current, income: amount, incomeReceivedOn: amount > 0 ? receivedOn : undefined,
          reconciliation: updatePaycheckChecks(current, amount, receivedOn) })));
        return true;
      },
      
      setItemRole: (itemId, role) =>
        set((state) =>
          mapOpen(state, (period) => ({
            ...period,
            categories: period.categories.map((c) => ({
              ...c,
              items: c.items.map((item) =>
                item.id === itemId ? { ...item, roleOverride: role } : item
              ),
            })),
          }))
        ),

      setItemAmount: (id, amount) => changeBudgetItem(id, amount),

      renameItem: (itemId, name) =>
        set((state) =>
          mapOpen(state, (period) =>
            withItems(period, itemId, (item) => ({ ...item, name: name.trim().slice(0, 40) }))
          )
        ),

      addItem: (id, name, amount) => validAmount(amount) && changeBudget(id, c => [...c.items, {
        id: uid("item"), name: name.trim(), amount, max: Math.max(amount, 100),
      }]),
      removeItem: id => changeBudgetItem(id, null),

      addCategory: (name, role) => {
        const trimmed = name.trim().slice(0, 30);
        if (!trimmed) return null;
        const id = uid("cat");
        set((state) =>
          mapOpen(state, (period) => ({
            ...period,
            categories: [...period.categories, { id, name: trimmed, role, tone: period.categories.length % 6, items: [] }],
          }))
        );
        return id;
      },

      renameCategory: (categoryId, name) =>
        set((state) =>
          mapOpen(state, (period) => ({
            ...period,
            categories: period.categories.map((c) => (c.id === categoryId ? { ...c, name: name.trim().slice(0, 30) } : c)),
          }))
        ),

      setCategoryNote: (categoryId, note) =>
        set((state) => mapOpen(state, (period) => ({
          ...period,
          categories: period.categories.map(category =>
            category.id === categoryId ? { ...category, note: note || undefined } : category),
        }))),

      setCategoryRole: (categoryId, role) =>
        set((state) =>
          mapOpen(state, (period) => ({
            ...period,
            categories: period.categories.map((c) => (c.id === categoryId ? { ...c, role } : c)),
          }))
        ),

      setCategoryMoneyLocation: (categoryId, moneyLocation) =>
        set((state) =>
          mapOpen(state, (period) => updateCategoryChecks(period, {
            ...period,
            categories: period.categories.map((category) =>
              category.id === categoryId ? { ...category, moneyLocation,
                legacyPaidLocation: category.legacyPaidLocation ?? (categoryPaidAmount(category) > 0 ? category.moneyLocation ?? "account" : undefined),
              } : category
            ),
          }, categoryId))
        ),

      recordExpense: (periodId, input, allowDuplicate) => {
        const state = get();
        const period = openPeriod(state);
        const amount = input.amount;
        const name = input.name.trim();
        if (period?.id !== periodId || !name || name.length > 40 || !validAmount(amount) || amount <= 0 || !["cash", "account"].includes(input.location)) return "invalid";
        if (input.categoryId ? !canRecordPayment(period, input.date) :
            !inPeriod(input.date, period) || input.date > todayInManagua()) return "invalid";
        const movements = period.movements ?? [];
        if (!allowDuplicate && repeatedCharges(movements, name, amount, input.date).length) return "duplicate";
        const target = input.categoryId ? period.categories.find(c => c.id === input.categoryId) : undefined;
        if (input.categoryId && (!target || amount > categoryPendingAmount(target) || input.location !== (target.moneyLocation ?? "account"))) return "invalid";
        const categoryId = target?.id ?? uid("cat");
        const before = target ? categoryPaidAmount(target) : 0;
        const after = addMoney(before, amount);
        const movement: Movement = { id: uid("mov"), name, amount, date: input.date, location: input.location,
          kind: target ? "payment" : "expense", categoryId, before, after, ...(target?.deferRemainder && { deferredBefore: true }) };
        const categories: Category[] = target
          ? period.categories.map(c => c.id === categoryId ? { ...c, paidAmount: after, paid: after >= categoryTotal(c) } : c)
          : [...period.categories, { id: categoryId, name, role: "need", tone: 0, moneyLocation: input.location,
              recurring: false, paid: true, paidAmount: amount, items: [{ id: uid("item"), name, amount, max: Math.max(100, amount) }] }];
        set(mapOpen(state, p => updateCategoryChecks(p, { ...p, movements: [...movements, movement], categories }, categoryId)));
        return movement;
      },

      editMovement: (periodId, original, edit) => {
        const state = get();
        const period = openPeriod(state);
        const entries = period?.movements ?? [];
        const index = entries.indexOf(original);
        if (!period || period.id !== periodId || index < 0) return "El registro cambió. Volvé a abrirlo.";
        const name = edit.name.trim();
        const amount = edit.amount;
        if (!name || name.length > 40 || !validAmount(amount, true) || !amount ||
            Math.sign(amount) !== Math.sign(original.amount)) return "Revisá el concepto y el monto.";
        if (!validDate(edit.date)) return "Elegí una fecha válida.";
        if (edit.date !== original.date) {
          if (original.kind === "payment") {
            if (!canRecordPayment(period, edit.date)) return "Elegí una fecha desde el inicio de la quincena hasta hoy.";
          } else if (!inPeriod(edit.date, period) || edit.date > todayInManagua()) return "Elegí una fecha dentro de la quincena.";
        }
        const movements = [...entries];
        movements[index] = { ...original, name, amount, date: edit.date };
        let categories = period.categories;
        const category = categories.find(c => c.id === original.categoryId);
        if (original.kind === "expense") {
          if (!category || category.items.length !== 1 || categoryTotal(category) !== original.amount ||
              categoryPaidAmount(category) !== original.amount) return "El rubro cambió. Revisá sus abonos.";
          movements[index].after = amount;
          const item = category.items[0];
          categories = categories.map(c => c !== category ? c : { ...c, name, paidAmount: amount, paid: true,
            items: [{ ...item, name, amount, max: Math.max(item.max, amount) }] });
        } else if (original.kind === "payment" && original.amount !== amount) {
          if (!category || original.before === undefined) return "Revisá el rubro de este abono.";
          let previous = original.before;
          let corrected = previous;
          const total = categoryTotal(category);
          for (let i = index; i < movements.length; i++) {
            const m = movements[i];
            if (m.categoryId !== category.id) continue;
            if (m.kind !== "payment" || m.before !== previous || m.after === undefined) return "Revisá los abonos posteriores de este rubro.";
            previous = m.after;
            const next = addMoney(corrected, m.amount);
            if (next < 0 || next > total) return "Con ese cambio los abonos quedarían fuera del monto del rubro.";
            movements[i] = { ...m, before: corrected, after: next };
            corrected = next;
          }
          if (categoryPaidAmount(category) !== previous) return "El saldo del rubro cambió. Revisá sus abonos.";
          categories = categories.map(c => c !== category ? c : { ...c, paidAmount: corrected, paid: corrected === total });
        }
        if (original.kind === "transfer") {
          const location = edit.location ?? original.location;
          if (location !== "cash" && location !== "account") return "Elegí el origen del traslado.";
          movements[index].location = location;
          const reconciliation = updateTransferChecks(period.reconciliation, original, movements[index]);
          const next = { ...period, movements, reconciliation };
          if (worsensOverdraft(currentBalances(period), currentBalances(next))) return "El monto supera el saldo disponible en el origen del traslado.";
          set(mapOpen(state, () => next));
          return null;
        }
        set(mapOpen(state, p => updateCategoryChecks(p, { ...p, categories, movements }, original.categoryId!)));
        return null;
      },

      recordTransfer: (periodId, from, amount) => {
        const state = get();
        const period = openPeriod(state);
        if (period?.id !== periodId || (from !== "cash" && from !== "account") ||
            !inPeriod(todayInManagua(), period) || !validAmount(amount) || amount <= 0 ||
            amount > currentBalances(period)[from]) return null;
        const movement: Movement = { id: uid("mov"), kind: "transfer", date: todayInManagua(),
          name: from === "account" ? "Retiro de efectivo" : "Depósito a cuenta", location: from, amount };
        set(mapOpen(state, p => ({ ...p, movements: [...(p.movements ?? []), movement] })));
        return movement;
      },

      correctDepositToWithdrawal: (periodId, movement) => {
        const state = get();
        const period = openPeriod(state);
        if (period?.id !== periodId || depositToReview(period)?.movement !== movement) return false;
        return get().editMovement(periodId, movement, { ...movement, location: "account", name: "Retiro de efectivo" }) === null;
      },

      checkBalances: (periodId, counted, edit, basis = "book") => {
        const state = get();
        const period = openPeriod(state);
        if (period?.id !== periodId || !validAmount(counted.account, true) || !validAmount(counted.cash)) return false;
        const record = period.reconciliation;
        if (edit) {
          if (!record) return false;
          const corrected = { ...record[edit], counted: { ...counted } };
          const updated = record.first === record.last ||
            (record.first.basis === "book" && !record.earlierComparisons?.length && record.last.basis === "book")
            ? { first: corrected, last: corrected }
            : hasComparison(record)
              ? { ...record, earlierComparisons: record.earlierComparisons ?? [], [edit]: corrected }
              : { first: corrected, last: corrected };
          set(mapOpen(state, p => ({ ...p, reconciliation: updated })));
        } else {
          const check = { date: todayInManagua(), counted: { ...counted }, flow: balanceFlow(period), incomeAtCount: period.income,
            ...(basis !== "legacy" && { basis: "book" as const }),
            ...(basis === "plan" && { planExpected: quincenaCashPlan(period).distribution }),
            movementIds: (period.movements ?? []).map(m => m.id) };
          const updated = record ? { first: record.first, last: check, earlierComparisons: hasComparison(record)
            ? [...(record.earlierComparisons ?? []), record.last] : [] } : { first: check, last: check };
          set(mapOpen(state, p => ({ ...p, reconciliation: updated })));
        }
        return true;
      },

      removeLastCheck: (periodId) => {
        const state = get();
        const period = openPeriod(state);
        const record = period?.reconciliation;
        if (period?.id !== periodId || !record) return false;
        const earlier = record.earlierComparisons ?? [];
        const last = earlier.at(-1);
        const reconciliation = last ? { first: record.first, last, earlierComparisons: earlier.slice(0, -1) }
          : record.first.basis !== "book" && hasComparison(record)
            ? { first: record.first, last: record.first } : undefined;
        set(mapOpen(state, p => ({ ...p, reconciliation })));
        return true;
      },

      setPayday: (periodId, payday) => {
        const state = get();
        if (openPeriod(state)?.id !== periodId || !validDate(payday)) return false;
        set(mapOpen(state, p => ({ ...p, payday })));
        return true;
      },

      setSundayPlan: (periodId, plan) => set(state => {
        if (openPeriod(state)?.id !== periodId || !validAmount(plan.fare) || !validAmount(plan.food)) return state;
        return mapOpen(state, p => ({ ...p, sundays: { fare: plan.fare, food: plan.food,
          excluded: [...new Set(plan.excluded.filter(validDate))] } }));
      }),

      restoreMovement: (periodId, id) => {
        const state = get();
        const p = openPeriod(state);
        const entry = p?.trash?.find(t => t.movement.id === id);
        if (!p || p.id !== periodId || !entry) return false;
        const m = entry.movement;
        const movements = p.movements ?? [];
        if (movements.some(other => other.id === id)) return false;
        let categories = p.categories;
        const category = categories.find(c => c.id === m.categoryId);
        if (m.kind === "expense") {
          if (category || !entry.expenseCategory) return false;
          categories = [...categories, entry.expenseCategory];
        } else if (m.kind === "payment") {
          const last = movements.filter(other => other.categoryId === m.categoryId).at(-1);
          if (!category || last?.id !== entry.previousPaymentId || categoryPaidAmount(category) !== m.before ||
              m.after === undefined || m.after < 0 || m.after > categoryTotal(category)) return false;
          categories = categories.map(c => c !== category ? c : { ...c, paidAmount: m.after, paid: m.after === categoryTotal(c) });
        }
        const next = { ...p, categories, movements: [...movements, m], trash: p.trash?.filter(t => t.movement.id !== id) };
        if (m.kind === "transfer") {
          next.reconciliation = updateTransferChecks(p.reconciliation, undefined, m);
          if (worsensOverdraft(currentBalances(p), currentBalances(next))) return false;
        }
        set(mapOpen(state, () => m.kind === "transfer" ? next : updateCategoryChecks(p, next, m.categoryId!)));
        return true;
      },

      undoMovement: (periodId, id) => {
        const state = get();
        const period = openPeriod(state);
        if (period?.id !== periodId) return false;
        const movements = period.movements ?? [];
        const index = movements.findIndex(m => m.id === id);
        if (index < 0) return false;
        const m = movements[index];
        let categories = period.categories;
        if (m.kind !== "transfer") {
          const category = categories.find(c => c.id === m.categoryId);
          if (!category || categoryPaidAmount(category) !== m.after ||
              movements.slice(index + 1).some(later => later.categoryId === category.id)) return false;
          if (m.kind === "expense") categories = categories.filter(c => c !== category);
          else {
            const previous = m.before ?? 0;
            if (previous > categoryTotal(category)) return false;
            categories = categories.map(c => c !== category ? c : { ...c, deferRemainder: m.deferredBefore ?? c.deferRemainder, paidAmount: previous, paid: previous > 0 && previous === categoryTotal(c) });
          }
        }
        const category = period.categories.find(c => c.id === m.categoryId);
        const entry = { movement: m, expenseCategory: m.kind === "expense" ? category : undefined,
          previousPaymentId: movements.slice(0, index).filter(other => other.categoryId === m.categoryId).at(-1)?.id,
          note: category?.note };
        const next = { ...period, categories, movements: movements.filter(other => other.id !== id),
          trash: [...(period.trash ?? []), entry] };
        set(mapOpen(state, () => m.kind === "transfer"
          ? { ...next, reconciliation: updateTransferChecks(period.reconciliation, m) }
          : updateCategoryChecks(period, next, m.categoryId!)));
        return true;
      },

      setDeferred: (id, defer) => set(state => mapOpen(state, p => ({
        ...p, categories: p.categories.map(c => c.id === id && categoryPaidAmount(c) && categoryPendingAmount(c)
          ? { ...c, deferRemainder: defer } : c),
      }))),

      setCategoryPayment: (categoryId, payment) => {
        const state = get();
        const period = openPeriod(state);
        const category = period?.categories.find(c => c.id === categoryId);
        const today = todayInManagua();
        if (!period || !category || !canRecordPayment(period, today, today)) return null;
        const total = categoryTotal(category);
        const before = categoryPaidAmount(category);
        if (payment !== "full" && (!validAmount(payment) || payment > total)) return null;
        const after = payment === "full" ? total : payment;
        if (before === after) return null;
        const m: Movement = { id: uid("mov"), kind: "payment", date: today, name: category.name,
          categoryId, before, after, ...(category.deferRemainder && { deferredBefore: true }), amount: subtractMoney(after, before), location: category.moneyLocation ?? "account" };
        set(mapOpen(state, p => updateCategoryChecks(p, { ...p, movements: [...(p.movements ?? []), m],
          categories: p.categories.map(c => c === category ? { ...c, paidAmount: after, paid: total > 0 && after === total } : c) }, categoryId)));
        return () => get().undoMovement(period.id, m.id);
      },

      setCategorySchedule: (categoryId, schedule) =>
        set((state) => mapOpen(state, (period) => ({
          ...period,
          categories: period.categories.map((entry) => entry.id === categoryId ? { ...entry, ...schedule, carriedDueDate: "dueDay" in schedule ? undefined : entry.carriedDueDate } : entry),
        }))),

      removeCategory: (categoryId) =>
        set((state) =>
          mapOpen(state, period => updateCategoryChecks(period, { ...period,
            categories: period.categories.filter(c => c.id !== categoryId),
            movements: period.movements?.filter(m => m.categoryId !== categoryId),
          }, categoryId))
        ),

      savePlan: (setAside, contributions) =>
        set((state) => {
          const period = openPeriod(state);
          if (!period || !validAmount(setAside) || !contributions.every(c => validAmount(c.amount)) ||
              new Set(contributions.map(c => c.goalId)).size !== contributions.length) return state;
          const maxSetAside = Math.max(0, Math.min(
            addMoney(spendableSurplus(period), period.setAside),
            addMoney(currentBalances(period).account, period.setAside),
          ));
          const plan = normalizePlan(setAside, contributions, maxSetAside, new Set(state.goals.map(g => g.id)));
          const goals = state.goals.map(g => {
            const previous = period.contributions.find(c => c.goalId === g.id)?.amount ?? 0;
            const next = plan.contributions.find(c => c.goalId === g.id)?.amount ?? 0;
            return { ...g, saved: addMoney(g.saved, next, -previous) };
          });
          if (goals.some(g => !validAmount(g.saved))) return state;
          return { goals, ...mapOpen(state, p => ({ ...p, ...plan })) };
        }),

      addGoal: input => {
        if (!input.name.trim() || !validAmount(input.target) || input.target <= 0 || !validAmount(input.saved)) return;
        set(state => ({ goals: [...state.goals, { ...input, id: uid("goal") }] }));
      },

      removeGoal: (id) =>
        set((state) => ({
          goals: state.goals.filter((g) => g.id !== id),
          ...mapOpen(state, (period) => returnContribution(period, id, Infinity)),
        })),

      updateGoal: (id, patch) =>
        set((state) => (patch.name !== undefined && !patch.name.trim()) ||
          (patch.saved !== undefined && !validAmount(patch.saved)) ||
          (patch.target !== undefined && (!validAmount(patch.target) || patch.target <= 0)) ? state : ({
          goals: state.goals.map((g) => (g.id === id ? { ...g, ...patch, name: patch.name?.trim() ?? g.name, id: g.id } : g)),
          ...(patch.saved === undefined ? {} : mapOpen(state, (period) =>
            returnContribution(period, id, subtractMoney(state.goals.find(goal => goal.id === id)?.saved ?? 0, patch.saved ?? 0)),
          )),
        })),

      addToGoal: (id, amount) =>
        set((state) => ({
          goals: state.goals.map((g) => (g.id === id && validAmount(amount) && amount > 0 && validAmount(addMoney(g.saved, amount)) ? { ...g, saved: addMoney(g.saved, amount) } : g)),
        })),

      transferToSavings: (name, amount) => {
        const state = get();
        const period = openPeriod(state);
        const value = amount;
        if (!period || !validAmount(value) || value <= 0 || value > savingsCapacity(period)) return null;
        const existing = state.goals.find((goal) => goal.name === name);
        if (!validAmount(addMoney(existing?.saved ?? 0, value)) || !validAmount(addMoney(period.setAside, value))) return null;
        const goalId = existing?.id ?? uid("goal");
        const contributions = period.contributions ?? [];
        const linked = contributions.find((entry) => entry.goalId === goalId);
        set({
          goals: existing
            ? state.goals.map((goal) => goal.id === goalId ? { ...goal, saved: addMoney(goal.saved, value) } : goal)
            : [...state.goals, { id: goalId, name, target: 999999, saved: value, kind: "custom" }],
          periods: state.periods.map((entry) => entry.id === period.id ? {
            ...entry,
            setAside: addMoney(entry.setAside, value),
            contributions: linked
              ? contributions.map((item) => item === linked ? { ...item, amount: addMoney(item.amount, value) } : item)
              : [...contributions, { goalId, amount: value }],
          } : entry),
        });
        const savedGoal = get().goals.find((goal) => goal.id === goalId);
        const savedLink = openPeriod(get())?.contributions?.find((entry) => entry.goalId === goalId);
        return () => {
          const current = get();
          const active = openPeriod(current);
          if (!savedGoal || !savedLink || active?.id !== period.id ||
              current.goals.find((goal) => goal.id === goalId) !== savedGoal ||
              active.contributions.find((entry) => entry.goalId === goalId) !== savedLink) return false;
          set({
            periods: current.periods.map((entry) => entry.id === active.id
              ? returnContribution(entry, goalId, value) : entry),
            goals: current.goals.flatMap((goal) =>
              goal.id !== goalId ? [goal] : existing ? [existing] : []),
          });
          return true;
        };
      },

      enableLafiseSavings: (periodId, boxGoalId, accountGoalId) => {
        const state = get();
        const active = openPeriod(state);
        const source = state.periods.find(p => p.id === periodId);
        if (!active || active.lafiseSavings || !source || source.lafiseSavings ||
            boxGoalId === accountGoalId || ![boxGoalId, accountGoalId].every(id => state.goals.some(g => g.id === id))) return false;
        const matching = lafiseSource(source);
        if (!matching || (source !== active && lafisePaid(active) > 0)) return false;
        const seed = emptyLafiseRule({ boxGoalId, accountGoalId });
        const posted = postLafiseSavings({ ...source, lafiseSavings: { ...seed, categoryId: matching.id } }, state.goals);
        if (lafisePaid(source) > 0 && posted.goals === state.goals) return false;
        set({
          goals: posted.goals,
          periods: state.periods.map(p => p === source ? posted.period : p === active ? { ...p, lafiseSavings: seed } : p),
        });
        return true;
      },

      recoverUnlinkedSavings: (amount) => {
        const state = get();
        const period = openPeriod(state);
        const value = amount;
        if (!period || !validAmount(value) || value <= 0 || value > unlinkedSavings(period)) return false;
        set({
          periods: state.periods.map((entry) => entry.id === period.id
            ? { ...entry, setAside: subtractMoney(entry.setAside, value) }
            : entry),
        });
        return true;
      },

      closePeriod: () => set((state) => ({ periods: state.periods.map((p) => (p.status === "open" ? { ...p, categories: archiveCategories(p), closingSundayReserve: currentSundayReserve(p), closedAt: new Date().toISOString(), status: "closed" } : p)) })),

      openNext: (copyRecurring = true, archiveOpen = false, completedPeriodId, carry = 0) => {
        set((state) => {
          const active = openPeriod(state);
          if (active && !archiveOpen) return state;
          if (completedPeriodId && (!active || active.id !== completedPeriodId || !allPaymentsComplete(active))) return state;
          const balances = active ? currentBalances(active) : { cash: 0, account: 0 };
          const total = totalBalance(balances);
          if (!validAmount(carry) || carry > Math.max(0, total)) return state;
          const positiveCash = Math.max(0, balances.cash);
          const positiveAccount = Math.max(0, balances.account);
          const positiveTotal = addMoney(positiveCash, positiveAccount);
          const openingCash = carry > 0
            ? floorShare(positiveCash, cents(carry), cents(positiveTotal))
            : 0;
          const current = currentQuincena();
          const lastClosed = active ?? previousClosed(state.periods);
          const periods = state.periods.map((period) => period.id === active?.id
            ? { ...period, categories: archiveCategories(period), status: "closed" as const, carriedOut: carry, closingSundayReserve: currentSundayReserve(period), closedAt: new Date().toISOString() }
            : period);
          const range = lastClosed && current.start <= lastClosed.end ? nextQuincena(lastClosed.end) : current;
          const defaultCategories: Category[] = lastClosed
            ? categoriesForNextPeriod(lastClosed, copyRecurring)
            : [
            { id: uid('cat'), name: 'Gastos del hogar', role: 'need', tone: 0, items: [] },
            { id: uid('cat'), name: 'Transporte', role: 'need', tone: 1, items: [] },
            { id: uid('cat'), name: 'Internet', role: 'need', tone: 2, items: [] },
            { id: uid('cat'), name: 'Ahorro', role: 'life', tone: 3, items: [] }
          ];

          return {
            periods: [
              ...periods,
              {
                id: uid('period'),
                start: range.start,
                end: range.end,
                income: 0,
                openingBalance: carry, openingCash,
                sundays: lastClosed?.sundays ? { ...lastClosed.sundays, excluded: [] } : undefined,
                lafiseSavings: lastClosed?.lafiseSavings && [lastClosed.lafiseSavings.boxGoalId, lastClosed.lafiseSavings.accountGoalId]
                  .every(id => state.goals.some(g => g.id === id)) ? emptyLafiseRule(lastClosed.lafiseSavings) : undefined,
                categories: defaultCategories,
                status: 'open',
                setAside: 0,
                contributions: [],
              }
            ]
          };
        });
      },

      importFinance: data => importFinance(data),
      reset: () => { protectedBackup = false; set({ ...initialState, backupNeedsReview: false }); },
    }),
    {
      name: "finanzas-store", storage, partialize: persistedFields,
      merge: (raw, state) => {
        if (raw === undefined) return state;
        const snapshot = readSnapshot(raw);
        protectedBackup = !snapshot;
        return snapshot ? { ...state, ...snapshot, backupNeedsReview: false } : { ...state, backupNeedsReview: true };
      },
    }
  )
);

function changeBudget(id: string, update: (category: Category) => LineItem[]): boolean {
  const state = useFinance.getState();
  const p = openPeriod(state);
  const c = p?.categories.find(c => c.id === id);
  if (!p || !c || p.movements?.some(m => m.kind === "expense" && m.categoryId === id)) return false;
  const paid = categoryPaidAmount(c);
  const next = { ...c, items: update(c), paidAmount: paid };
  const total = categoryTotal(next);
  if (total < paid || total > INPUT_LIMIT) return false;
  next.paid = paid > 0 && paid === total;
  useFinance.setState(mapOpen(state, p => updateCategoryChecks(p, { ...p, categories: p.categories.map(old => old === c ? next : old) }, id)));
  return true;
}
function changeBudgetItem(id: string, amount: number | null): boolean {
  const c = openPeriod(useFinance.getState())?.categories.find(c => c.items.some(i => i.id === id));
  if (!c || (amount !== null && !validAmount(amount))) return false;
  return changeBudget(c.id, c => c.items.flatMap(i => i.id !== id ? [i] : amount === null ? [] : [{
    ...i, amount, max: Math.max(i.max, amount, 100),
  }]));
}

export const sanitizeData = (data: unknown) => readSnapshot(data) !== null;
export function importFinance(data: unknown): boolean {
  const snapshot = readSnapshot(data);
  if (!snapshot) return false;
  protectedBackup = false;
  useFinance.setState({ ...snapshot, backupNeedsReview: false });
  return true;
}
