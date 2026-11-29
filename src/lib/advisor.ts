import { addMoney, sumMoney, spendingAdvice, savingsTotals, reconciliationAdjustment } from "./money.ts";
import { spendableSurplus } from "./daily.ts";
import { currentSundayReserve, budgetItems, splitPayment, categoryPaidAmount, roleAmount, deferredPaymentsTotal, type Role, type Goal, type Period } from './finance.ts';

export function advisorContext(period: Period | undefined, goals: Goal[], tarjeta: string | null = null, periods = period ? [period] : []) {
  const sum = (role: Role) => period ? roleAmount(period, role) : 0;
  // Read the editable payment rows, not a stale card snapshot or category total.
  const isCardPayment = (name: string) => {
    const normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return /\btarjetas?\b/.test(normalized) && /\b(pagos?|credito)\b/.test(normalized);
  };
  const pagosTarjeta = period?.categories.flatMap(category => splitPayment(category)
    .filter(({ item }) => isCardPayment(item.name) || isCardPayment(category.name))
    .map(({ item, pending }) => ({ nombre: item.name, categoria: category.name, monto: pending,
      incluidoEnPresupuesto: categoryPaidAmount(category) === 0 }))) ?? [];
  const deudaTarjetaManual = pagosTarjeta.length ? {
    monto: sumMoney(pagosTarjeta.map(i => i.monto)),
    moneda: 'NIO' as const,
    fuente: 'Pago a tarjeta de crédito de la quincena abierta' as const,
    partidas: pagosTarjeta,
  } : null;
  const ingreso = period?.income ?? 0;
  const gastos = sum('need');
  const compromisos = sum('debt');
  const ahorroAsignado = addMoney(sum('life'), period?.setAside ?? 0);
  const saldoAnterior = period?.openingBalance ?? 0;
  const reservaDominical = period ? currentSundayReserve(period) : 0;
  const ajusteConteo = period ? Math.min(0, reconciliationAdjustment(period)) : 0;
  const libre = period ? spendableSurplus(period, reservaDominical) : 0;
  return {
    hayQuincena: Boolean(period), ingreso, saldoAnterior, reservaDominical, gastos, compromisos, ahorroAsignado, ajusteConteo, libre,
    ...spendingAdvice(ingreso, libre),
    ahorro: savingsTotals(periods, goals).total,
    metas: goals.map(g => ({ nombre: g.name, ahorrado: g.saved, objetivo: g.target })),
    rubros: period?.categories.map(c => ({ nombre: c.name, tipo: c.role, monto: sumMoney(budgetItems(c).map(i => i.amount)) })) ?? [],
    pendienteParaOtraQuincena: period ? deferredPaymentsTotal(period) : 0,
    inicio: period?.start ?? null, fin: period?.end ?? null,
    tarjeta, deudaTarjetaManual,
  };
}
export type AdvisorContext = ReturnType<typeof advisorContext>;
