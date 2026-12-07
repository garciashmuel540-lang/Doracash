import test from "node:test";
import assert from "node:assert/strict";
import { addMoney, cents, subtractMoney, roundMoney, dailyAllowance, goalProgress, percent, readAmount, formatMoney, spendingAdvice, afterTransfer, currentBalances, totalBalance, depositToReview, savingsTotals, splitQuincenalSavings, exportRubroRows, normalizePlan } from "./money.ts";
import { categoryDueDate, dayAfterPeriod, nextQuincena, todayInManagua, type Period } from "./finance.ts";
import { inPeriod, forecast, parseExpense } from "./daily.ts";
import { readSnapshot } from "./snapshot.ts";

const p: Period = { id: "p", start: "2028-02-16", end: "2028-02-29", income: 100, setAside: 0, contributions: [], categories: [], status: "open" };

test("centavos enteros, formato común, límites y empates positivos y negativos", () => {
  assert.equal(addMoney(.1,.2), .3);
  assert.equal(subtractMoney(.3,.2), .1);
  assert.equal(roundMoney(1.005), 1.01);
  assert.equal(roundMoney(-1.005), -1.01);
  assert.equal(formatMoney(-1.005), "−C$1.01");
  for (const [s, n] of [["1,234",1234],["1,234.56",1234.56],["C$ 1,20",1.2],[".05",.05]] as const) assert.equal(readAmount(s), n);
  assert.equal(parseExpense("1,234 merienda")?.amount, 1234);
  for (const s of ["", ".", "1.234", "0.001", "NaN", "-1", "100000001"]) assert.equal(readAmount(s), null);
  assert.equal(readAmount("-1,25", true), -1.25);
  assert.throws(() => cents(NaN));
  assert.equal(percent(4,0), 0);
  assert.equal(goalProgress(120,100), 100);
  assert.equal(goalProgress(29,100), 29);
  assert.equal(goalProgress(99.99,100), 99);
  assert.equal(dailyAllowance(1,3), .33);
  assert.equal(dailyAllowance(1,0), null);
  assert.deepEqual(spendingAdvice(19.9,19.9), { ahorroSugerido: 1.99, reservaSugerida: 14.32, gustosSugeridos: 3.59 });
});

test("depósito, retiro y corrección de sentido conservan efectivo más cuenta", () => {
  let b = afterTransfer({cash:0, account:6337.93}, "account", 1915.35);
  assert.deepEqual(b, {cash:1915.35, account:4422.58});
  b = afterTransfer(b, "cash", .01);
  assert.deepEqual(b, {cash:1915.34, account:4422.59});
  for (let i=0; i<200; i++) {
    b = afterTransfer(b, i%2 ? "account" : "cash", .03);
    assert.equal(totalBalance(b),6337.93);
  }
  const wrong: Period = {...p, movements:[{id:"t",kind:"transfer",date:p.start,name:"Depósito",location:"cash",amount:19.95}]};
  assert.deepEqual(currentBalances(wrong), {cash:-19.95,account:119.95});
  assert.deepEqual(depositToReview(wrong)?.corrected, {cash:19.95,account:80.05});
});

test("corte de Managua, mes bisiesto, año nuevo y límites del periodo", () => {
  assert.equal(todayInManagua(new Date("2026-12-01T05:59:59Z")), "2026-11-30");
  assert.equal(todayInManagua(new Date("2026-12-01T06:00:00Z")), "2026-12-01");
  assert.deepEqual(nextQuincena("2026-12-31"), {start:"2027-01-01",end:"2027-01-15"});
  assert.deepEqual(nextQuincena("2028-02-15"), {start:p.start,end:p.end});
  assert.equal(nextQuincena("2028-02-26").start,"2028-02-27");
  assert.equal(dayAfterPeriod(p),"2028-03-01");
  assert.equal(categoryDueDate(p.start,31),p.end);
  assert.ok(inPeriod(p.start,p) && inPeriod(p.end,p) && !inPeriod("2028-03-01",p));
});

test("CSV conserva pagos de distintas fuentes y ahorro acumula solamente abonos reales", () => {
  const category = {id:"c",name:"Fondo",role:"life" as const,tone:0,moneyLocation:"cash" as const,paidAmount:60.02,items:[{id:"i",name:"Fondo",amount:100,max:100}]};
  const paid: Period = {...p,categories:[category],movements:[
    {id:"m1",name:"Fondo",kind:"payment",categoryId:"c",date:p.start,location:"account",amount:40.01,before:0,after:40.01},
    {id:"m2",name:"Fondo",kind:"payment",categoryId:"c",date:p.start,location:"cash",amount:20.01,before:40.01,after:60.02},
  ]};
  assert.deepEqual(exportRubroRows(paid)[1].slice(3), [100,60.02,39.98,"Efectivo","",20.01,40.01]);
  assert.deepEqual(currentBalances(paid), {account:59.99,cash:-20.01});
  assert.equal(savingsTotals([{...paid,status:"closed"},{...p,categories:[{...category,paidAmount:0}]}],[]).total,60.02);
});

test("el reparto quincenal pone el excedente en la cuenta y conserva cada centavo", () => {
  assert.deepEqual(splitQuincenalSavings(0, 1500), { toBox: 0, toAccount: 0 });
  assert.deepEqual(splitQuincenalSavings(1200, 1500), { toBox: 1200, toAccount: 0 });
  assert.deepEqual(splitQuincenalSavings(1500, 1500), { toBox: 1500, toAccount: 0 });
  const first = splitQuincenalSavings(1425.75, 1500)!;
  const second = splitQuincenalSavings(addMoney(1425.75, 195.25), 1500)!;
  assert.deepEqual(second, { toBox: 1500, toAccount: 121 });
  assert.equal(addMoney(subtractMoney(second.toBox, first.toBox), second.toAccount), 195.25);
  assert.equal(splitQuincenalSavings(-1, 1500), null);
  assert.equal(splitQuincenalSavings(1500.001, 1500), null);
});

test("el calendario aplica el conteo una vez y descuenta sólo lo pendiente", () => {
  const check = {date:p.start, counted:{account:49.99,cash:10},flow:{account:100,cash:0}};
  const period: Period = {...p, reconciliation:{first:check,last:check}, categories:[
    {id:"c",name:"Luz",role:"need",tone:0,dueDay:29,items:[{id:"i",name:"Luz",amount:10.01,max:20}]}
  ]};
  const f = forecast(period,p.start);
  assert.equal(f.rows[0].balance,49.98);
  assert.equal(f.available,49.98);
});

test("distribución de los centavos residuales respeta cada aporte", () => {
  const contributions = ["a","b","c","d"].map(goalId => ({goalId,amount:.01}));
  const plan = normalizePlan(.03,contributions,100,new Set(contributions.map(c=>c.goalId)));
  assert.equal(plan.contributions.reduce((n,c)=>n+cents(c.amount),0),3);
  assert.ok(plan.contributions.every(c=>c.amount<=.01));
});

test("respaldos convierten números exactos y rechazan fechas, importes e identidades ambiguas", () => {
  const read = (period: unknown) => readSnapshot({periods:[period],goals:[],theme:"dark"});
  assert.equal(read({...p,income:"100.25"})?.periods[0].income,100.25);
  for (const income of [null, NaN, false, "", -1, 1.001]) assert.equal(read({...p,income}),null);
  assert.equal(read({...p,end:"2028-02-30"}),null);
  const transfer = {id:"m",name:"Retiro",kind:"transfer",date:p.start,location:"account",amount:0.01};
  assert.equal(read({...p,movements:[transfer,transfer]}),null);
  assert.equal(read({...p,movements:[{...transfer,kind:"payment",categoryId:"ausente",before:1,after:2}]}),null);
});
