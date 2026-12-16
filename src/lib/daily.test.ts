import test from "node:test";
import assert from "node:assert/strict";
import { currentSundayReserve, allPaymentsComplete, categoryPendingAmount, deferredPaymentsTotal, pendingMoneyLocations, periodExpenses, roleAmount, categoriesForNextPeriod, estimatedBankBalance, periodSurplus, type Period } from "./finance.ts";
import { balanceFlow, currentBalances, balanceComparison, expectedAtCheck, depositToReview, duplicateIds, expectedBalances, forecast, parseExpense, repeatedCharges, todayInManagua } from "./daily.ts";
import { validPeriodSnapshot as validDailyFields } from "./snapshot.ts";
import { savingsTotals, LAFISE_CATEGORY, LAFISE_ACCOUNT, quincenaCashPlan } from "./money.ts";
const records = new Map<string, string>();
Object.defineProperty(globalThis, "window", { configurable: true, value: {
  localStorage: {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => records.set(key, value),
    removeItem: (key: string) => records.delete(key),
  },
} });
const { useFinance, sanitizeData } = await import("./store.ts");

const today = todayInManagua();
function start(): Period {
  const period: Period = { id: "test", start: today, end: today, income: 1000, status: "open", contributions: [], setAside: 0,
    categories: [{ id: "food", name: "Comida", role: "need", tone: 0, items: [{ id: "i", name: "Comida", amount: 200, max: 250 }] }] };
  useFinance.setState({ periods: [period] });
  return period;
}
const get = () => useFinance.getState();
const current = () => get().periods[0];
const legacyCheck = (id: string, counted: { cash: number; account: number }, edit?: "first" | "last") =>
  get().checkBalances(id, counted, edit, "legacy");
const input = { amount: 80, name: "Almuerzo", date: today, location: "cash" as const };

test("quick expense is paid once, reversible, nonrecurring and duplicate-aware", () => {
  start();
  assert.deepEqual(parseExpense("C$ 80,50 almuerzo"), { amount: 80.5, name: "almuerzo" });
  assert.equal(parseExpense("80"), null);
  const m = get().recordExpense("test", input, false);
  assert.equal(typeof m, "object");
  assert.equal(periodSurplus(current()), 720);
  assert.equal(estimatedBankBalance(current()), 920);
  assert.equal(get().recordExpense("test", { ...input, name: " ALMUÉRZO " }, false), "duplicate");
  assert.equal(typeof get().recordExpense("test", input, true), "object");
  assert.equal(repeatedCharges(current().movements!, "Almuerzo", 80, today).length, 2);
  assert.equal(duplicateIds(current().movements!).size, 2);
  assert.equal(categoriesForNextPeriod(current(), true).length, 1);
  assert.equal(allPaymentsComplete({ ...current(), categories: current().categories.slice(1) }), false);
  assert.ok(typeof m === "object" && get().undoMovement("test", m.id));
  assert.equal(estimatedBankBalance(current()), 920);
  assert.ok(typeof m === "object" && !get().undoMovement("test", m.id));
});

test("planned payment respects the budget, prevents overpayment and protects later edits during undo", () => {
  start();
  const m = get().recordExpense("test", { ...input, categoryId: "food", location: "account" }, false);
  assert.equal(typeof m, "object");
  assert.equal(periodSurplus(current()), 800);
  assert.equal(estimatedBankBalance(current()), 920);
  assert.equal(categoryPendingAmount(current().categories[0]), 120);
  assert.equal(get().recordExpense("test", { ...input, amount: 140, categoryId: "food", location: "account" }, true), "invalid");
  const undo2 = get().setCategoryPayment("food", "full");
  assert.ok(typeof m === "object" && !get().undoMovement("test", m.id));
  assert.ok(undo2?.());
  assert.ok(typeof m === "object" && get().undoMovement("test", m.id));
  assert.equal(categoryPendingAmount(current().categories[0]), 200);
});

test("reconciliation keeps a stable baseline, respects transfers and preserves discrepancies after reload", async () => {
  start();
  assert.ok(legacyCheck("test", { account: 900, cash: 150 }));
  get().recordExpense("test", input, false);
  const transfer = get().recordTransfer("test", "account", 200)!;
  const baseline = current().reconciliation!.first;
  assert.deepEqual(expectedBalances(baseline, balanceFlow(current())), { account: 700, cash: 270 });
  assert.equal(periodSurplus(current()), 720);
  legacyCheck("test", { account: 700, cash: 260 });
  const backup = JSON.parse(JSON.stringify({ periods: [current()], goals: [], theme: "dark" }));
  assert.equal(sanitizeData(backup), true);
  get().importFinance(backup);
  await useFinance.persist.rehydrate();
  assert.equal(current().reconciliation!.last.counted.cash, 260);
  assert.equal(expectedBalances(current().reconciliation!.first, balanceFlow(current())).cash, 270);
  assert.ok(get().undoMovement("test", transfer.id));
  assert.equal(expectedBalances(baseline, balanceFlow(current())).cash, 70);
  assert.equal(validDailyFields({ ...current(), payday: "2026-02-31" }), false);
});

test("retiro y depósito mueven exactamente el monto disponible entre saldos y conservan el total", async () => {
  const p = { ...start(), income: 6337.93 };
  useFinance.setState({ periods: [p] });
  const initial = { cash: 0, account: 6337.93 };
  assert.deepEqual(currentBalances(current()), initial);
  legacyCheck(p.id, initial);
  const free = periodSurplus(current());
  assert.equal(get().recordTransfer(p.id, "cash", 1915), null);
  assert.equal(get().recordTransfer(p.id, "account", 6400), null);
  assert.ok(get().recordTransfer(p.id, "account", 1915));
  assert.deepEqual(currentBalances(current()), { cash: 1915, account: 4422.93 });
  assert.ok(get().recordTransfer(p.id, "cash", 15.75));
  assert.deepEqual(currentBalances(current()), { cash: 1899.25, account: 4438.68 });
  assert.ok(get().recordTransfer(p.id, "cash", 1899.25));
  await useFinance.persist.rehydrate();
  assert.deepEqual(currentBalances(current()), initial);
  assert.equal(periodSurplus(current()), free);
  assert.equal(current().movements?.length, 3);
});

test("un depósito anterior en sentido equivocado se puede deshacer sin cambiar el conteo", () => {
  const p = { ...start(), income: 6337.93 };
  useFinance.setState({ periods: [p] });
  legacyCheck(p.id, { cash: 0, account: 6337.93 });
  const record = current().reconciliation;
  useFinance.setState({ periods: [{ ...current(), movements: [{ id: "original", kind: "transfer",
    name: "Depósito a cuenta", date: today, location: "cash", amount: 1915 }] }] });
  assert.deepEqual(currentBalances(current()), { cash: -1915, account: 8252.93 });
  assert.ok(get().undoMovement(p.id, "original"));
  assert.ok(get().recordTransfer(p.id, "account", 1915));
  assert.deepEqual(currentBalances(current()), { cash: 1915, account: 4422.93 });
  assert.deepEqual(current().reconciliation, record);
});

test("corregir el depósito heredado a retiro conserva el total, el historial y el primer conteo", async () => {
  const p = { ...start(), income: 6337.93 };
  const first = { date: "2026-11-27", counted: { cash: 0, account: 6337.93 }, flow: balanceFlow(p) };
  const deposit = { id: "dep", kind: "transfer" as const, date: "2026-11-28", location: "cash" as const, amount: 1915, name: "Depósito a cuenta" };
  useFinance.setState({ periods: [{ ...p, reconciliation: { first, last: first }, movements: [deposit] }] });
  const review = depositToReview(current())!;
  assert.deepEqual(review.corrected, { cash: 1915, account: 4422.93 });
  assert.equal(depositToReview({ ...current(), reconciliation: { first, last: { ...first, date: deposit.date } } }), null);
  assert.equal(get().correctDepositToWithdrawal(p.id, deposit), true);
  assert.equal(get().correctDepositToWithdrawal(p.id, deposit), false);
  await useFinance.persist.rehydrate();
  assert.deepEqual(currentBalances(current()), review.corrected);
  assert.deepEqual(current().movements, [{ ...deposit, location: "account", name: "Retiro de efectivo" }]);
  assert.deepEqual(current().reconciliation, { first, last: first });
  assert.equal(depositToReview(current()), null);
});

test("calendar includes overdue, partial and same-day dues; excludes paid and later charges", () => {
  const p = start();
  p.start = "2026-11-16"; p.end = "2026-11-30"; p.payday = "2026-12-01";
  const c = p.categories[0];
  p.categories = [
    { ...c, dueDay: 20, paidAmount: 50 },
    { ...c, id: "over", carriedDueDate: "2026-11-10" },
    { ...c, id: "onpay", dueDay: 1 },
    { ...c, id: "later", dueDay: 3 },
    { ...c, id: "paid", dueDay: 18, paid: true },
    { ...c, id: "undated" },
  ];
  const f = forecast(p, "2026-11-18");
  assert.deepEqual(f.rows.map(r => r.id), ["over", "food"]);
  assert.deepEqual(f.rows.map(r => r.balance), [550, 400]);
  assert.equal(f.undated, 200);
  assert.equal(f.days, 13);
  assert.equal(f.daily, 0);
});

test("changing a rubro's source keeps previous payments in their original location", () => {
  start();
  get().setCategoryPayment("food", 50);
  get().setCategoryMoneyLocation("food", "cash");
  get().setCategoryPayment("food", 120);
  assert.deepEqual(balanceFlow(current()), { account: 950, cash: -70 });
  const undo = get().setCategoryPayment("food", 20);
  assert.deepEqual(balanceFlow(current()), { account: 980, cash: 0 });
  assert.ok(undo?.());
  assert.deepEqual(balanceFlow(current()), { account: 950, cash: -70 });
});

test("saved counts can be corrected and deleted after exiting, preserving the original flow and expenses", async () => {
  start();
  legacyCheck("test", { cash: 300, account: 500 });
  get().recordExpense("test", input, false);
  legacyCheck("test", { cash: 200, account: 500 });
  legacyCheck("test", { cash: 201, account: 500 });
  await useFinance.persist.rehydrate();
  legacyCheck("test", { cash: 310, account: 500 }, "first");
  assert.equal(expectedBalances(current().reconciliation!.first, balanceFlow(current())).cash, 230);
  legacyCheck("test", { cash: 230, account: 500 }, "last");
  assert.equal(current().reconciliation!.last.counted.cash, 230);
  assert.ok(get().removeLastCheck("test"));
  assert.equal(current().reconciliation!.last.counted.cash, 200);
  assert.ok(get().removeLastCheck("test"));
  assert.equal(current().reconciliation!.last.counted.cash, 310);
  assert.ok(get().removeLastCheck("test"));
  assert.equal(current().reconciliation, undefined);
  assert.equal(current().movements?.length, 1);
  assert.equal(estimatedBankBalance(current()), 920);
});

test("los abonos separan el agregado pendiente, conservan rubros sin abono y trasladan solo el resto", () => {
  const p = start();
  const rubro = p.categories[0];
  const card = { ...rubro, id: "tc", deferRemainder: true, paidAmount: 734, items: [{ ...rubro.items[0], amount: 1306.24 }] };
  const mixed = { ...rubro, id: "mixto", deferRemainder: true, paidAmount: 75, items: [
    { ...rubro.items[0], amount: 50, roleOverride: "life" as const },
    { ...rubro.items[0], id: "deuda", amount: 125 },
  ] };
  const period = { ...p, categories: [card, mixed, rubro] };
  assert.equal(deferredPaymentsTotal(period), 672.24);
  assert.equal(periodExpenses(period), 959);
  assert.equal(roleAmount(period, "life"), 50);
  assert.equal(periodSurplus(period), -9);
  assert.deepEqual(pendingMoneyLocations(period), { account: 200, cash: 0 });
  const next = { ...p, categories: categoriesForNextPeriod(period, false) };
  assert.equal(periodExpenses(next), 872.24);
  assert.equal(deferredPaymentsTotal(next), 0);
  useFinance.setState({ periods: [period] });
  const undo = get().setCategoryPayment("tc", "full");
  assert.equal(deferredPaymentsTotal(current()), 100);
  assert.ok(undo?.());
  assert.equal(deferredPaymentsTotal(current()), 672.24);
  get().setCategoryPayment("tc", 0);
  assert.equal(deferredPaymentsTotal(current()), 100);
  assert.equal(periodExpenses(current()), 1531.24);
});

test("daily spending covers the whole quincena, respects skipped classes and ignores a saved payday", () => {
  const p = { ...start(), start: "2026-11-16", end: "2026-11-30", payday: "2026-11-30",
    sundays: { fare: 60, food: 40, excluded: [] as string[] } };
  let f = forecast(p, "2026-11-24");
  assert.equal(f.sundays.remaining, 1);
  assert.equal(f.available, 700);
  assert.equal(f.daily, 100);
  p.sundays.excluded = ["2026-11-29", "2026-11-29"];
  f = forecast(p, "2026-11-24");
  assert.equal(f.daily, 114.28);
  assert.equal(f.sundays.remaining, 0);
  assert.equal(forecast({ ...p, payday: "2026-11-29" }, "2026-11-29").days, 2);
  assert.equal(forecast(p, "2026-12-01").daily, null);
  assert.equal(forecast({ ...p, sundays: undefined, payday: "2026-11-29" }, "2026-11-24").sundays.remaining, 1);
  assert.equal(forecast(p, "2026-11-10").days, 15);
});

test("restoring expenses, transfers and partial payments preserves money, identity and notes", async () => {
  start();
  const m = get().recordExpense("test", input, false);
  assert.ok(typeof m === "object");
  get().setCategoryNote(m.categoryId!, "Retirar en el banco");
  const balance = balanceFlow(current());
  assert.ok(get().undoMovement("test", m.id));
  assert.ok(validDailyFields(current()));
  await useFinance.persist.rehydrate();
  assert.ok(get().restoreMovement("test", m.id));
  assert.equal(current().categories.at(-1)?.note, "Retirar en el banco");
  assert.deepEqual(current().movements?.at(-1), m);
  assert.deepEqual(balanceFlow(current()), balance);
  assert.ok(!get().restoreMovement("test", m.id));
  const transfer = get().recordTransfer("test", "account", 100)!;
  const transferred = balanceFlow(current());
  assert.ok(get().undoMovement("test", transfer.id));
  assert.ok(get().restoreMovement("test", transfer.id));
  assert.deepEqual(balanceFlow(current()), transferred);
  get().setCategoryPayment("food", 50);
  get().setCategoryPayment("food", 100);
  const [first, second] = current().movements!.slice(-2);
  assert.ok(get().undoMovement("test", second.id));
  assert.ok(get().undoMovement("test", first.id));
  assert.equal(get().restoreMovement("test", second.id), false);
  assert.ok(get().restoreMovement("test", first.id));
  assert.ok(get().restoreMovement("test", second.id));
  assert.equal(categoryPendingAmount(current().categories[0]), 100);
});

test("closing carries the selected balance once, separately from income and outstanding bills", () => {
  start();
  get().setSundayPlan("test", { fare: 50, food: 30, excluded: [today] });
  get().setCategoryPayment("food", 80);
  get().openNext(false, true, undefined, 921);
  assert.equal(get().periods.length, 1);
  get().openNext(false, true, undefined, 400);
  const [closed, next] = get().periods;
  assert.equal(closed.carriedOut, 400);
  assert.equal(next.openingBalance, 400);
  assert.equal(next.income, 0);
  assert.equal(periodSurplus(next), 280 - currentSundayReserve(next));
  assert.deepEqual(next.sundays, { fare: 50, food: 30, excluded: [] });
  assert.ok(get().savePaycheck(next.id, 600, today));
  assert.equal(periodSurplus(get().periods[1]), 880 - currentSundayReserve(next));
  assert.equal(estimatedBankBalance(get().periods[1]), 1000);
});

test("el pago recibido liquida los gastos de la misma quincena y las correcciones reemplazan su monto", async () => {
  const p = start();
  useFinance.setState({ periods: [{ ...p, income: 0, payday: "2099-12-31" }] });
  const expense = get().recordExpense(p.id, input, false);
  assert.ok(typeof expense === "object");
  assert.equal(get().savePaycheck(p.id, 1000, "2099-12-31"), false);
  assert.equal(get().savePaycheck(p.id, 1000, today), true);
  assert.equal(current().incomeReceivedOn, today);
  assert.equal(forecast(current(), today).dueThrough, p.end);
  assert.equal(periodSurplus(current()), 720);
  assert.equal(get().savePaycheck(p.id, 900, today), true);
  await useFinance.persist.rehydrate();
  assert.equal(periodSurplus(current()), 620);
  assert.equal(current().movements?.length, 1);
  assert.equal(current().incomeReceivedOn, today);
});

test("un pago anterior cuenta como recibido sin atribuirle una fecha prevista", () => {
  const p = start();
  useFinance.setState({ periods: [{ ...p, income: 6337.93, payday: "2026-11-30" }] });
  assert.equal(current().incomeReceivedOn, undefined);
  assert.equal(get().savePaycheck(p.id, 6337.93), true);
  assert.equal(periodSurplus(current()), 6137.93);
  assert.ok(validDailyFields(current()));
  assert.equal(validDailyFields({ ...current(), incomeReceivedOn: "2026-02-31" }), false);
});

test("editar un gasto rápido actualiza el rubro, el saldo y su importe recuperable", () => {
  start();
  const m = get().recordExpense("test", input, false);
  assert.ok(typeof m === "object");
  const edit = { name: "Pasaje", date: today, amount: 45 };
  assert.equal(get().editMovement("test", m, edit), null);
  assert.equal(periodSurplus(current()), 755);
  assert.equal(get().editMovement("test", m, edit) !== null, true);
  assert.ok(get().undoMovement("test", m.id));
  assert.ok(get().restoreMovement("test", m.id));
  assert.equal(current().movements?.at(-1)?.amount, 45);
  assert.equal(categoryPendingAmount(current().categories.at(-1)!), 0);
});

test("editar un abono anterior conserva los importes posteriores y rechaza sobrepagos", () => {
  start();
  get().setCategoryPayment("food", 50);
  get().setCategoryPayment("food", 120);
  const original = current().movements![0];
  const edit = { name: "Primer abono", date: today, amount: 80 };
  assert.equal(get().editMovement("test", original, { ...edit, amount: 150 }) !== null, true);
  assert.equal(categoryPendingAmount(current().categories[0]), 80);
  assert.equal(get().editMovement("test", original, edit), null);
  const second = current().movements![1];
  assert.deepEqual([second.amount, second.before, second.after], [70, 80, 150]);
  assert.equal(categoryPendingAmount(current().categories[0]), 50);
  assert.ok(get().undoMovement("test", second.id));
  assert.equal(categoryPendingAmount(current().categories[0]), 120);
});

test("editar, deshacer y restaurar un traslado anterior al conteo conserva el dinero contado", async () => {
  start();
  const m = get().recordTransfer("test", "account", 300)!;
  const counted = { account: 700, cash: 300 };
  legacyCheck("test", counted);
  const edit = { ...m, amount: 280 };
  assert.equal(get().editMovement("test", m, edit), null);
  assert.deepEqual(currentBalances(current()), counted);
  const later = get().recordTransfer("test", "cash", 50)!;
  const next = { account: 750, cash: 250 };
  legacyCheck("test", next);
  assert.ok(get().undoMovement("test", m.id));
  assert.deepEqual(currentBalances(current()), next);
  assert.ok(get().restoreMovement("test", m.id));
  await useFinance.persist.rehydrate();
  assert.deepEqual(currentBalances(current()), next);
  assert.ok(get().undoMovement("test", later.id));
  assert.deepEqual(currentBalances(current()), counted);
  const record = current().reconciliation!;
  assert.deepEqual(expectedBalances(record.first, record.last.flow), counted);
  assert.deepEqual(record.last.counted, next);
});

test("una edición o restauración respeta el dinero restante y permite corregir el sentido", () => {
  start();
  const m = get().recordTransfer("test", "account", 350)!;
  assert.ok(get().editMovement("test", m, { ...m, amount: 1001 }));
  assert.deepEqual(currentBalances(current()), { account: 650, cash: 350 });
  assert.ok(get().undoMovement("test", m.id));
  assert.ok(get().recordTransfer("test", "account", 900));
  assert.equal(get().restoreMovement("test", m.id), false);
  assert.equal(current().trash?.length, 1);
  const deposit = get().recordTransfer("test", "cash", 80)!;
  assert.equal(get().editMovement("test", deposit, { ...deposit, location: "account" }), null);
  assert.deepEqual(currentBalances(current()), { cash: 980, account: 20 });
});

test("el pago recibido antes del primer conteo y sus correcciones se contabilizan una vez", () => {
  const p = { ...start(), income: 0 };
  useFinance.setState({ periods: [p] });
  const counted = { cash: 200, account: 800 };
  legacyCheck(p.id, counted);
  const prior = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  assert.ok(get().savePaycheck(p.id, 1000, prior));
  assert.deepEqual(currentBalances(current()), counted);
  assert.ok(get().savePaycheck(p.id, 950, prior));
  assert.deepEqual(currentBalances(current()), counted);
  start();
  legacyCheck(p.id, counted);
  assert.ok(get().savePaycheck(p.id, 950, today));
  assert.deepEqual(currentBalances(current()), counted);
  useFinance.setState({ periods: [p] });
  legacyCheck(p.id, counted);
  assert.ok(get().savePaycheck(p.id, 1000, today));
  assert.deepEqual(currentBalances(current()), { cash: 200, account: 1800 });
});

test("anotar un gasto de ayer después de contar hoy no vuelve a descontarlo; el gasto nuevo sí", async () => {
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  const p = { ...start(), start: yesterday };
  useFinance.setState({ periods: [p] });
  const counted = { cash: 250, account: 700 };
  legacyCheck(p.id, counted);
  const m = get().recordExpense(p.id, { ...input, date: yesterday }, false);
  assert.ok(typeof m === "object");
  assert.deepEqual(currentBalances(current()), counted);
  assert.equal(get().editMovement(p.id, m, { ...m, amount: 90 }), null);
  assert.deepEqual(currentBalances(current()), counted);
  assert.ok(get().undoMovement(p.id, m.id));
  assert.ok(get().restoreMovement(p.id, m.id));
  assert.ok(typeof get().recordExpense(p.id, input, false) === "object");
  await useFinance.persist.rehydrate();
  assert.deepEqual(currentBalances(current()), { cash: 170, account: 700 });
});

test("un depósito incorrecto posterior a un conteo nuevo del mismo día se identifica y corrige", () => {
  start();
  legacyCheck("test", { cash: 0, account: 1000 });
  const m = { id: "mal", date: today, kind: "transfer" as const, name: "Depósito a cuenta", location: "cash" as const, amount: 150 };
  useFinance.setState({ periods: [{ ...current(), movements: [m] }] });
  assert.ok(depositToReview(current()));
  assert.ok(get().correctDepositToWithdrawal("test", m));
  assert.deepEqual(currentBalances(current()), { cash: 150, account: 850 });
});

test("guardar el mismo plan dos veces no duplica la meta", () => {
  start();
  useFinance.setState({ goals: [{id:"g",name:"Moto",kind:"custom",saved:25.01,target:100}] });
  const save = (amount: number) => get().savePlan(amount,[{goalId:"g",amount}]);
  save(50.22); save(50.22);
  assert.equal(get().goals[0].saved,75.23);
  assert.deepEqual(current().contributions,[{goalId:"g",amount:50.22}]);
  save(15.13);
  assert.equal(get().goals[0].saved,40.14);
  assert.equal(currentBalances(current()).account,984.87);
});

test("el cierre respeta el conteo, preserva ambas fuentes y rechaza un traslado fuera de periodo", () => {
  start();
  legacyCheck("test",{cash:200.25,account:599.75});
  get().openNext(false,true,undefined,800.01);
  assert.equal(get().periods.length,1);
  get().openNext(false,true,undefined,800);
  const next = get().periods[1];
  assert.equal(next.income,0);
  assert.deepEqual(currentBalances(next),{cash:200.25,account:599.75});
  assert.equal(get().recordTransfer(next.id,"cash",10),null);
});

test("editar una partida preserva el importe abonado incluso con el formato heredado", () => {
  const p = start();
  useFinance.setState({periods:[{...p,categories:[{...p.categories[0],paid:true}]}]});
  assert.equal(get().setItemAmount("i",120),false);
  assert.equal(get().removeItem("i"),false);
  assert.equal(get().setItemAmount("i",220),true);
  assert.equal(categoryPendingAmount(current().categories[0]),20);
  assert.equal(currentBalances(current()).account,800);
});

test("la copia local dañada se conserva hasta la restauración explícita", async () => {
  const p = start();
  const raw = JSON.stringify({state:{periods:[{...p,income:null}],goals:[],theme:"dark"},version:0});
  records.set("finanzas-store",raw);
  await useFinance.persist.rehydrate();
  assert.ok(get().backupNeedsReview);
  get().setTheme("light");
  assert.equal(records.get("finanzas-store"),raw);
  assert.ok(get().importFinance({periods:[p],goals:[],theme:"light"}));
  assert.ok(!get().backupNeedsReview);
  assert.notEqual(records.get("finanzas-store"),raw);
});

test("el manifiesto de producción identifica Doracash y sus tres iconos instalables", async () => {
  const { renderWebManifest } = await import("../../scripts/grok-pwa-shared.mjs");
  const manifest = JSON.parse(renderWebManifest("doracash.vercel.app"));
  assert.equal(manifest.name, "Doracash");
  assert.equal(manifest.short_name, "Doracash");
  assert.equal(manifest.theme_color, "#171f2b");
  assert.equal(manifest.background_color, "#171f2b");
  assert.deepEqual(manifest.icons, [180, 192, 512].map(size => ({
    src: `/doracash-icons/icon-${size}.png`, sizes: `${size}x${size}`, type: "image/png", purpose: size === 512 ? "any maskable" : "any",
  })));
});

test("el arrastre con una fuente en rojo usa únicamente la fuente positiva", () => {
  for (const [cash, account, openingCash] of [[-50, 450, 0], [450, -50, 400]]) {
    const p = start();
    assert.ok(legacyCheck(p.id, { cash: Math.max(cash, 0), account }));
    if (cash < 0) {
      get().setCategoryMoneyLocation("food", "cash");
      assert.ok(get().setCategoryPayment("food", -cash));
    }
    assert.deepEqual(currentBalances(current()), { cash, account });
    get().openNext(false, true, undefined, 400);
    const next = get().periods[1];
    assert.equal(next.openingCash, openingCash);
    assert.deepEqual(currentBalances(next), { cash: openingCash, account: 400 - openingCash });
  }
});

test("un compromiso nuevo reduce el apartado existente y la contribución a la meta", () => {
  start();
  useFinance.setState({ goals: [{ id: "g", name: "Moto", kind: "custom", target: 1000, saved: 0 }] });
  const plan = () => get().savePlan(500, [{ goalId: "g", amount: 500 }]);
  plan();
  assert.ok(get().setItemAmount("i", 750.25));
  assert.equal(current().setAside, 500);
  plan();
  assert.equal(current().setAside, 249.75);
  assert.equal(get().goals[0].saved, 249.75);
  assert.equal(currentBalances(current()).account, 750.25);
});

test("cambiar de origen y abonar tras el conteo conserva los abonos heredados", () => {
  const p = start();
  useFinance.setState({ periods: [{ ...p, categories: [{ ...p.categories[0], paidAmount: 70 }] }] });
  assert.ok(legacyCheck(p.id, { account: 900, cash: 110 }));
  const first = current().reconciliation!.first;
  get().setCategoryMoneyLocation("food", "cash");
  assert.ok(get().setCategoryPayment("food", 120));
  assert.ok(get().setItemAmount("i", 240));
  assert.deepEqual(current().reconciliation!.first, first);
  assert.deepEqual(currentBalances(current()), { cash: 60, account: 900 });
  assert.ok(legacyCheck(p.id, { account: 900, cash: 60 }));
  get().setCategoryMoneyLocation("food", "account");
  assert.ok(get().setCategoryPayment("food", 150));
  assert.deepEqual(current().reconciliation!.last.flow, { cash: -50, account: 930 });
  assert.deepEqual(currentBalances(current()), { cash: 60, account: 870 });
});

test("editar una meta rechaza nombres vacíos y elimina espacios en los extremos", () => {
  useFinance.setState({ goals: [{ id: "g", name: "Moto", kind: "custom", target: 250, saved: 10 }] });
  get().updateGoal("g", { name: "  ", saved: 0 });
  assert.equal(get().goals[0].name, "Moto");
  assert.equal(get().goals[0].saved, 10);
  get().updateGoal("g", { name: "  Mi moto  " });
  assert.equal(get().goals[0].name, "Mi moto");
});

test("mover el primer abono después del conteo conserva solo el segundo en la base", () => {
  const p = start();
  const past = "2020-01-01";
  const payments = [60, 40].map((amount, index) => ({
    id: String(index), name: "Comida", kind: "payment" as const, categoryId: "food",
    location: "account" as const, amount, before: index ? 60 : 0, after: index ? 100 : 60, date: past,
  }));
  const first = { date: past, counted: { cash: 0, account: 900 }, flow: { cash: 0, account: 900 }, movementIds: ["0", "1"] };
  useFinance.setState({ periods: [{ ...p, start: past, movements: payments,
    categories: [{ ...p.categories[0], paidAmount: 100 }], reconciliation: { first, last: first } }] });
  assert.equal(get().editMovement(p.id, payments[0], { ...payments[0], date: today }), null);
  assert.equal(current().reconciliation!.first.flow.account, 960);
  assert.deepEqual(currentBalances(current()), { cash: 0, account: 840 });
});

test("LAFISE reclasifica el ahorro sin duplicarlo y revierte los abonos editados", async () => {
  const base: Period = { ...start(), income: 9000, categories: [
    { ...current().categories[0], id: "box-rubro", name: LAFISE_CATEGORY, role: "life",
      paidAmount: 1575.25, items: [{ id: "box-item", name: "Abono", amount: 1900, max: 1900 }] },
  ] };
  const goals = [
    { id: "box", name: LAFISE_CATEGORY, target: 999999, saved: 3000, kind: "custom" as const },
    { id: "account", name: LAFISE_ACCOUNT, target: 999999, saved: 825.01, kind: "custom" as const },
  ];
  useFinance.setState({ periods: [base], goals });
  const totalBefore = savingsTotals([base], goals).total;
  const cashBefore = currentBalances(base);
  assert.equal(get().enableLafiseSavings(base.id, "box", "box"), false);
  assert.ok(get().enableLafiseSavings(base.id, "box", "account"));
  assert.deepEqual(get().goals.map(g => g.saved), [4500, 900.26]);
  assert.equal(savingsTotals(get().periods, get().goals).total, totalBefore);
  assert.equal(savingsTotals(get().periods, get().goals).boxRecorded, 1500);
  assert.deepEqual(currentBalances(current()), cashBefore);
  assert.equal(get().enableLafiseSavings(base.id, "box", "account"), false);
  const undo = get().setCategoryPayment("box-rubro", 1400);
  assert.deepEqual(get().goals.map(g => g.saved), [4400, 825.01]);
  assert.ok(undo?.());
  assert.deepEqual(get().goals.map(g => g.saved), [4500, 900.26]);
  await useFinance.persist.rehydrate();
  assert.equal(current().lafiseSavings?.toAccount, 75.25);
  get().renameCategory("box-rubro", "Nombre editado");
  assert.equal(savingsTotals(get().periods, get().goals).total, totalBefore);
  get().renameCategory("box-rubro", LAFISE_CATEGORY);
  get().closePeriod();
  get().openNext();
  const newPeriod = get().periods.find(p => p.status === "open")!;
  assert.deepEqual(newPeriod.lafiseSavings, { boxGoalId: "box", accountGoalId: "account", toBox: 0, toAccount: 0 });
  assert.deepEqual(get().goals.map(g => g.saved), [4500, 900.26]);
  assert.equal(savingsTotals(get().periods, get().goals).total, totalBefore);
});

test("LAFISE no toma otro rubro, no duplica nombres y no procesa quincenas históricas indiscriminadamente", () => {
  const base = start();
  const matching = { ...base.categories[0], name: LAFISE_CATEGORY, role: "life" as const, paid: true };
  const older = { ...base, id: "older", status: "closed" as const, categories: [matching] };
  const duplicate = { ...matching, id: "duplicate", items: [{ ...matching.items[0], id: "duplicate-item" }] };
  const goals = [
    { id: "box", name: LAFISE_CATEGORY, target: 999999, saved: 3000, kind: "custom" as const },
    { id: "account", name: LAFISE_ACCOUNT, target: 999999, saved: 800, kind: "custom" as const },
  ];
  useFinance.setState({ periods: [older, { ...base, categories: [matching, duplicate] }], goals });
  assert.equal(get().enableLafiseSavings(base.id, "box", "account"), false);
  useFinance.setState({ periods: [older, base], goals });
  assert.ok(get().enableLafiseSavings(older.id, "box", "account"));
  assert.equal(get().goals[0].saved, 3200);
  assert.ok(get().setCategoryPayment("food", "full"));
  assert.equal(get().goals[0].saved, 3200);
  assert.equal(get().periods.find(p => p.status === "open")?.lafiseSavings?.toBox, 0);
});

test("la primera conciliación compara contra los registros y no modifica el saldo esperado", async () => {
  const p = start();
  assert.ok(get().recordTransfer(p.id, "account", 250));
  assert.ok(get().setCategoryPayment("food", "full"));
  const expected = { cash: 250, account: 550 };
  assert.deepEqual(currentBalances(current()), expected);
  const counted = { cash: 350, account: 450 };
  assert.ok(get().checkBalances(p.id, counted));
  let record = current().reconciliation!;
  assert.deepEqual(expectedAtCheck(record), expected);
  assert.deepEqual(balanceComparison(expectedAtCheck(record), record.last.counted), { cash: 100, account: -100, total: 0, status: "offset" });
  assert.deepEqual(balanceFlow(current()), expected);
  assert.deepEqual(currentBalances(current()), counted);
  await useFinance.persist.rehydrate();
  assert.equal(current().reconciliation?.last.basis, "book");
  assert.ok(get().checkBalances(p.id, { cash: 250, account: 550 }, "last"));
  record = current().reconciliation!;
  assert.equal(balanceComparison(expectedAtCheck(record), record.last.counted).status, "balanced");
  assert.deepEqual(currentBalances(current()), expected);
  assert.ok(get().removeLastCheck(p.id));
  assert.equal(current().reconciliation, undefined);
});

test("una comparación nueva usa los registros aunque exista un conteo inicial previo", () => {
  const p = start();
  assert.ok(legacyCheck(p.id, { cash: 250, account: 650 }));
  const oldAnchor = currentBalances(current());
  assert.ok(get().checkBalances(p.id, { cash: 0, account: 980 }));
  const record = current().reconciliation!;
  assert.deepEqual(expectedAtCheck(record), { cash: 0, account: 1000 });
  assert.deepEqual(balanceComparison(expectedAtCheck(record), record.last.counted), { cash: 0, account: -20, total: -20, status: "different" });
  assert.deepEqual(currentBalances(current()), record.last.counted);
  assert.ok(get().removeLastCheck(p.id));
  assert.deepEqual(currentBalances(current()), oldAnchor);
  assert.deepEqual(current().reconciliation?.last.counted, { cash: 250, account: 650 });
});

test("la diferencia neta no oculta los faltantes y sobrantes parciales", () => {
  assert.deepEqual(balanceComparison({ cash: 100.01, account: 200 }, { cash: 120.11, account: 175.88 }),
    { cash: 20.1, account: -24.12, total: -4.02, status: "different" });
  assert.deepEqual(balanceComparison({ cash: 100, account: 200 }, { cash: 75, account: 225 }),
    { cash: -25, account: 25, total: 0, status: "offset" });
});

test("el reparto previsto usa los mismos pendientes por lugar y separa el cierre", async () => {
  const p: Period = { ...start(), income: 6800, openingBalance: 200, setAside: 600, categories: [
    { id: "cash", name: "Comida", role: "need", moneyLocation: "cash", tone: 0, items: [{ id: "a", name: "Comida", amount: 2000, max: 2000 }] },
    { id: "bank", name: "Ahorro previsto", role: "life", moneyLocation: "account", tone: 0, items: [{ id: "b", name: "Ahorro", amount: 750, max: 750 }] },
    { id: "paid", name: "Deuda pagada", role: "debt", paid: true, tone: 0, items: [{ id: "c", name: "Deuda", amount: 500, max: 500 }] },
    { id: "partial", name: "Otro pago", role: "need", deferRemainder: true, paidAmount: 100, tone: 0, items: [{ id: "d", name: "Otro pago", amount: 150, max: 150 }] },
  ] };
  useFinance.setState({ periods: [p] });
  const plan = quincenaCashPlan(p, 100);
  assert.deepEqual(plan.pending, pendingMoneyLocations(p));
  assert.deepEqual(plan.pending, { cash: 2000, account: 750 });
  assert.deepEqual(plan.distribution, { cash: 2000, account: 3800 });
  assert.equal(plan.currentTotal, 5800);
  assert.equal(plan.availableAtClose, 2950);
  assert.equal(plan.deferred, 50);
  assert.ok(get().checkBalances(p.id, { cash: 1900, account: 3900 }, undefined, "plan"));
  let saved = current().reconciliation!;
  assert.deepEqual(balanceComparison(expectedAtCheck(saved), saved.last.counted),
    { cash: -100, account: 100, total: 0, status: "offset" });
  assert.deepEqual(balanceFlow(current()), { cash: 0, account: 5800 });
  await useFinance.persist.rehydrate();
  saved = current().reconciliation!;
  assert.deepEqual(saved.last.planExpected, plan.distribution);
  assert.ok(get().setCategoryPayment("bank", "full"));
  assert.deepEqual(expectedAtCheck(current().reconciliation!), plan.distribution);
  assert.equal(quincenaCashPlan(current(), 100).availableAtClose, 2950);
  assert.equal(quincenaCashPlan({ ...p, income: 0 }).availableAtClose, -3750);
});

test("un abono reserva el resto hasta aplazarlo y respeta el calendario y los centavos", async () => {
  const p = { ...start(), start: "2026-12-01", end: "2026-12-15", categories: [
    { ...current().categories[0], dueDay: 15, paidAmount: 200, items: [{ id: "a", name: "Luz", amount: 600, max: 600 }] },
  ] };
  useFinance.setState({ periods: [p] });
  const report = () => forecast(current(), "2026-12-14");
  assert.equal(report().available, 400);
  assert.equal(report().daily, 200);
  assert.equal(report().rows[0].balance, 400);
  assert.equal(quincenaCashPlan(p).availableAtClose, 400);
  assert.deepEqual(pendingMoneyLocations(p), { account: 400, cash: 0 });
  get().setDeferred("food", true);
  await useFinance.persist.rehydrate();
  assert.equal(report().available, 800);
  assert.equal(report().rows.length, 0);
  assert.equal(deferredPaymentsTotal(current()), 400);
  const next = categoriesForNextPeriod(current(), false)[0];
  assert.equal(next.deferRemainder, undefined);
  assert.equal(categoryPendingAmount(next), 400);
  get().setDeferred("food", false);
  assert.equal(report().daily, 200);
});

test("el último conteo sustituye al anterior y el faltante reduce el cierre una sola vez", async () => {
  const p = start();
  const remaining = () => forecast(current(), today).available;
  assert.ok(get().checkBalances(p.id, { cash: 50, account: 849.99 }, undefined, "plan"));
  assert.equal(remaining(), 699.99);
  assert.equal(quincenaCashPlan(current()).availableAtClose, 699.99);
  assert.equal(get().transferToSavings("Viaje", 700), null);
  assert.ok(get().recordExpense(p.id, { ...input, amount: 15.01 }, false));
  assert.equal(remaining(), 684.98);
  assert.ok(get().checkBalances(p.id, { cash: 35, account: 840 }));
  await useFinance.persist.rehydrate();
  assert.equal(remaining(), 675);
  assert.ok(get().checkBalances(p.id, { cash: 35, account: 850 }, "last"));
  assert.equal(remaining(), 685);
  assert.ok(get().removeLastCheck(p.id));
  assert.equal(remaining(), 684.98);
  assert.ok(get().checkBalances(p.id, { cash: 35, account: 1000 }));
  assert.equal(remaining(), 784.99);
});

function overduePeriod(): Period {
  const end = new Date(Date.parse(today) - 2 * 86400000).toISOString().slice(0, 10);
  const base = start();
  const period = { ...base, start: end, end, categories: [
    ...base.categories,
    { ...base.categories[0], id: "bus", name: "Transporte", items: [{ id: "bus-item", name: "Bus", amount: 80, max: 100 }] },
  ] };
  useFinance.setState({ periods: [period] });
  return period;
}

test("una quincena vencida pero abierta admite abonos y varios pagos con la fecha real", () => {
  overduePeriod();
  assert.ok(get().setCategoryPayment("food", 50.25));
  assert.ok(get().setCategoryPayment("food", "full"));
  const undo = get().setCategoryPayment("bus", "full");
  assert.ok(undo);
  assert.equal(get().setCategoryPayment("bus", "full"), null);
  assert.deepEqual(current().movements?.map(m => [m.date, m.amount]), [[today, 50.25], [today, 149.75], [today, 80]]);
  assert.equal(currentBalances(current()).account, 720);
  assert.ok(allPaymentsComplete(current()));
  assert.ok(validDailyFields(JSON.parse(JSON.stringify(current()))));
  assert.ok(undo());
  assert.equal(currentBalances(current()).account, 800);
  assert.equal(categoryPendingAmount(current().categories[1]), 80);
  assert.ok(get().setCategoryPayment("bus", "full"));
  assert.ok(get().setCategoryPayment("food", 0));
  assert.equal(currentBalances(current()).account, 920);
  assert.equal(current().status, "open");
  assert.equal(get().periods.length, 1);
});

test("solo los pagos de rubros pueden superar el fin de la quincena abierta, nunca la fecha de hoy", () => {
  const p = overduePeriod();
  const payment = { ...input, categoryId: "food", location: "account" as const };
  const tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
  const yesterday = new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10);
  assert.equal(get().recordExpense(p.id, input, false), "invalid");
  assert.equal(get().recordTransfer(p.id, "account", 10), null);
  assert.equal(get().recordExpense(p.id, { ...payment, date: tomorrow }, false), "invalid");
  const m = get().recordExpense(p.id, payment, false);
  assert.ok(typeof m === "object");
  assert.equal(get().recordExpense(p.id, payment, false), "duplicate");
  assert.ok(get().editMovement(p.id, m, { ...payment, date: tomorrow }));
  assert.equal(get().editMovement(p.id, m, { ...payment, date: yesterday }), null);
  assert.equal(current().movements?.[0].date, yesterday);
  assert.equal(currentBalances(current()).account, 920);
  useFinance.setState({ periods: [{ ...p, status: "closed" }] });
  assert.equal(get().setCategoryPayment("food", "full"), null);
  useFinance.setState({ periods: [{ ...p, start: tomorrow, end: tomorrow }] });
  assert.equal(get().setCategoryPayment("food", "full"), null);
  assert.equal(get().recordExpense(p.id, payment, false), "invalid");
});
