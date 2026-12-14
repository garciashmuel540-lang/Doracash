import { cents } from "./money.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import { advisorContext } from './advisor.ts';
import { periodSurplus, type Period } from './finance.ts';
const period: Period = {
  id: 'test', start: '2026-11-01', end: '2026-11-15', income: 10000, status: 'open', setAside: 500, contributions: [],
  categories: [
    { id: 'needs', name: 'Hogar', role: 'need', tone: 0, items: [{ id: 'rent', name: 'Alquiler', amount: 3000, max: 5000 }, { id: 'override', name: 'Deuda', amount: 1000, max: 1000, roleOverride: 'debt' }] },
    { id: 'debt', name: 'Tarjeta', role: 'debt', tone: 1, items: [{ id: 'payment', name: 'Pago', amount: 1000, max: 2000 }] },
    { id: 'saving', name: 'Ahorro', role: 'life', tone: 2, items: [{ id: 'saved', name: 'Reserva', amount: 1000, max: 2000 }] },
  ],
};
test('recomendaciones descuentan deuda, rubros de ahorro y apartados sin reutilizar saldos de metas', () => {
  const result = advisorContext(period, [{ id: 'bank', name: 'Banco', saved: 50000, target: 100000, kind: 'custom' }]);
  assert.equal(result.libre, 3500);
  assert.equal(result.compromisos, 2000);
  assert.equal(result.ahorroAsignado, 1500);
  assert.equal(periodSurplus(period), result.libre);
  assert.equal(result.ahorroSugerido + result.reservaSugerida + result.gustosSugeridos, result.libre);
  assert.equal(result.tarjeta, null);
});
test('déficit y ausencia de ingreso nunca autorizan ahorro ni gustitos', () => {
  for (const input of [undefined, { ...period, income: 0 }, { ...period, income: 2000 }]) {
    const result = advisorContext(input, []);
    assert.equal(result.ahorroSugerido, 0);
    assert.equal(result.reservaSugerida, 0);
    assert.equal(result.gustosSugeridos, 0);
  }
});
test('reparto no excede el disponible ni con importes pequeños', () => {
  for (let ingreso = 0; ingreso < 100; ingreso++) {
    const result = advisorContext({ ...period, income: ingreso, categories: [], setAside: 0 }, []);
    assert.equal(cents(result.ahorroSugerido) + cents(result.reservaSugerida) + cents(result.gustosSugeridos), cents(ingreso));
  }
});

test('usa deuda manual actualizada sin duplicar su descuento y conserva cero explícito', () => {
  const paymentPeriod: Period = { ...period, categories: [{ id: 'expenses', name: 'Gastos', role: 'need', tone: 0,
    items: [{ id: 'card', name: 'Pago a tarjeta de crédito', amount: 125, max: 1000 }, { id: 'other', name: 'Comida', amount: 75, max: 1000 }] }] };
  const before = advisorContext(paymentPeriod, [], 'Saldo anterior de ejemplo C$ 999');
  assert.equal(before.deudaTarjetaManual?.monto, 125);
  assert.equal(before.deudaTarjetaManual?.partidas.length, 1);
  assert.equal(before.libre, 9300);
  paymentPeriod.categories[0].items[0].amount = 0;
  const after = advisorContext(paymentPeriod, [], 'Saldo anterior de ejemplo C$ 999');
  assert.equal(after.deudaTarjetaManual?.monto, 0);
  assert.equal(after.libre, 9425);
  assert.equal(advisorContext(undefined, []).deudaTarjetaManual, null);
});
test('reconoce acentos, categorías y varias partidas sin incluir gastos ajenos', () => {
  const result = advisorContext({ ...period, categories: [
    { id: 'cards', name: 'Tarjeta de crédito', role: 'debt', tone: 0, items: [{ id: 'a', name: 'BAC', amount: 30, max: 100 }] },
    { id: 'expenses', name: 'Gastos', role: 'need', tone: 0, items: [
      { id: 'b', name: 'PAGO A TARJETA DE CREDITO', amount: 20, max: 100, roleOverride: 'debt' },
      { id: 'c', name: 'Tarjeta de regalo', amount: 80, max: 100 },
    ] },
  ] }, []);
  assert.equal(result.deudaTarjetaManual?.monto, 50);
  assert.equal(result.deudaTarjetaManual?.partidas.length, 2);
  assert.equal(result.compromisos, 50);
  assert.equal(result.gastos, 80);
  assert.equal(result.libre, 9370);
});

test('el saldo pendiente de tarjeta y el libre usan el abono una sola vez', () => {
  const p = { ...period, categories: [{ ...period.categories[1], name: 'Pago de tarjeta', paidAmount: 734,
    items: [{ ...period.categories[1].items[0], amount: 1306.24 }] }] };
  const ctx = advisorContext(p, []);
  assert.equal(ctx.compromisos, 1306.24);
  assert.equal(ctx.libre, 8193.76);
  assert.equal(ctx.pendienteParaOtraQuincena, 0);
  assert.equal(ctx.deudaTarjetaManual?.monto, 572.24);
  assert.equal(ctx.deudaTarjetaManual?.partidas[0].incluidoEnPresupuesto, true);
});

import { editSchema } from "./advisor-edit-schema.ts";
import { prepareEdit, type Proposal } from "./advisor-edit.ts";
import { useFinance } from "./store.ts";

test("editar desde el chat requiere confirmar y respeta quincena, identidad y abonos", () => {
  const goal = { id: "moto", name: "Moto", target: 50000, saved: 500, kind: "custom" as const };
  const historical = { ...period, id: "anterior", status: "closed" as const };
  useFinance.setState({ periods: [historical, period], goals: [goal] });
  const catalog = useFinance.getState();
  const request = { field: "itemAmount" as const, id: "rent", periodId: period.id, amount: 3500.50 };
  const proposal = prepareEdit(catalog, request) as Proposal;
  assert.equal(proposal.before, "C$3,000");
  assert.equal(proposal.after, "C$3,500.5");
  assert.equal(useFinance.getState().periods[1], period);
  assert.equal(proposal.apply(), null);
  assert.equal(useFinance.getState().periods[1].categories[0].items[0].amount, 3500.5);
  assert.equal(useFinance.getState().periods[0], historical);
  assert.match(proposal.apply()!, /cambió/);
  assert.equal(typeof prepareEdit(catalog, { ...request, periodId: historical.id }), "string");
  assert.match(String(prepareEdit(catalog, { ...request, field: "categoryAmount", id: "needs" })), /varias partidas/);
  const current = useFinance.getState();
  const saved = prepareEdit(current, { field: "goalTarget", id: goal.id, amount: 60000 }) as Proposal;
  assert.equal(saved.apply(), null);
  assert.equal(useFinance.getState().goals[0].target, 60000);
  assert.equal(useFinance.getState().goals[0].saved, 500);
  assert.equal(editSchema.safeParse({ ...request, amount: 1.005 }).success, false);
  assert.equal(editSchema.safeParse({ ...request, field: "reset" }).success, false);
  assert.equal(editSchema.safeParse({ ...request, amount: -2 }).success, false);
});

test("corregir un gasto rápido desde su partida mantiene movimiento y rubro sincronizados", () => {
  const category = { ...period.categories[0], paid: true, paidAmount: 20, items: [{ id: "bus", name: "Bus", amount: 20, max: 100 }] };
  const movement = { id: "mov", kind: "expense" as const, name: "Bus", amount: 20, date: period.start, location: "cash" as const, categoryId: category.id, before: 0, after: 20 };
  useFinance.setState({ periods: [{ ...period, categories: [category], movements: [movement] }] });
  const proposal = prepareEdit(useFinance.getState(), { field: "itemAmount", id: "bus", periodId: period.id, amount: 25 }) as Proposal;
  assert.equal(proposal.apply(), null);
  const updated = useFinance.getState().periods[0];
  assert.equal(updated.movements?.[0].amount, 25);
  assert.equal(updated.categories[0].paidAmount, 25);
  assert.equal(updated.categories[0].items[0].amount, 25);
});
