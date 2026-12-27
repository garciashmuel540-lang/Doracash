import { isDeferred, addMoney, subtractMoney, sumMoney, spendingAdvice, savingsTotals, reconciliationAdjustment } from "./money.ts";
import { spendableSurplus } from "./daily.ts";
import { currentSundayReserve, budgetItems, splitPayment, roleAmount, deferredPaymentsTotal, type Role, type Goal, type Period } from './finance.ts';

export const PROPOSED_SALARY = 5000;
export type LimitStatus = 'verde' | 'morado' | 'rojo';

export function limitStatusFor(margenLibrePropuesto: number): LimitStatus {
  if (margenLibrePropuesto >= 500) return 'verde';
  if (margenLibrePropuesto >= 0) return 'morado';
  return 'rojo';
}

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
      incluidoEnPresupuesto: !isDeferred(category) && pending > 0 }))) ?? [];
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
  const ahorrosYReservas = addMoney(ahorroAsignado, reservaDominical);
  const totalDevengar = addMoney(addMoney(gastos, compromisos), ahorrosYReservas);
  const margenLibrePropuesto = subtractMoney(PROPOSED_SALARY, totalDevengar);
  const estadoLimite = limitStatusFor(margenLibrePropuesto);
  const ingresoRealRegistrado = ingreso;
  const ingresoRealPendiente = ingreso <= 0;
  const sobranteRealParaAhorrar = ingreso > 0 ? subtractMoney(ingreso, totalDevengar) : null;
  const ajusteConteo = period ? Math.min(0, reconciliationAdjustment(period)) : 0;
  const libre = period ? spendableSurplus(period, reservaDominical) : 0;
  const ahorro = savingsTotals(periods, goals).total;
  const aplazado = period ? deferredPaymentsTotal(period) : 0;
  return {
    hayQuincena: Boolean(period),
    ingreso,
    ingresoRealRegistrado,
    ingresoRealPendiente,
    salarioPropuestoFijo: PROPOSED_SALARY,
    totalDevengar,
    ahorrosYReservas,
    margenLibrePropuesto,
    estadoLimite,
    sobranteRealParaAhorrar,
    saldoAnterior,
    reservaDominical,
    gastos,
    compromisos,
    ahorroAsignado,
    ajusteConteo,
    libre,
    ...spendingAdvice(ingreso, libre),
    ahorro,
    ahorroTotalAcumulado: ahorro,
    metas: goals.map(g => ({ nombre: g.name, ahorrado: g.saved, objetivo: g.target })),
    rubros: period?.categories.map(c => {
      const monto = sumMoney(budgetItems(c).map(i => i.amount));
      const pagado = c.paidAmount ?? (c.paid ? monto : 0);
      const estado = isDeferred(c)
        ? 'aplazado' as const
        : c.paid || (monto > 0 && pagado >= monto)
          ? 'pagado' as const
          : pagado > 0
            ? 'parcial' as const
            : 'pendiente' as const;
      return {
        nombre: c.name,
        tipo: c.role,
        tipoEtiqueta: c.role === 'life' ? 'ahorro' as const : c.role === 'debt' ? 'compromiso' as const : 'gasto' as const,
        monto,
        ubicacion: c.moneyLocation === 'cash' ? 'efectivo' as const : c.moneyLocation === 'account' ? 'cuenta' as const : 'sin_definir' as const,
        estado,
        pagado,
      };
    }) ?? [],
    aplazado,
    pendienteParaOtraQuincena: aplazado,
    inicio: period?.start ?? null,
    fin: period?.end ?? null,
    tarjeta,
    deudaTarjetaManual,
  };
}
export type AdvisorContext = ReturnType<typeof advisorContext>;
