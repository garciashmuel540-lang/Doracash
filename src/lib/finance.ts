import { availableAfterCount, budgetSurplus, categoryTotal, categoryPaidAmount, categoryPendingAmount, splitPayment, periodFunds, periodExpenses,
  sundayBudget, monthExpenseEstimate, budgetItems, sumMoney, cents, multiplyMoney, formatMoney } from "./money.ts";
export { formatMoney, formatPlain, categoryTotal, categoryPaidAmount, pendingMoneyLocations, categoryPendingAmount,
  deferredPaymentsTotal, splitPayment, budgetItems, paidRubrosTotal, periodFunds, estimatedBankBalance, periodExpenses,
  unlinkedSavings, sundayBudget, roleAmount, savingsTotals, monthExpenseEstimate, suggestAllocation, normalizePlan } from "./money.ts";
import type { Movement, Reconciliation } from "./daily";
export type Role = "need" | "life" | "debt";
export type MoneyLocation = "account" | "cash";
export type GoalKind = "emergency" | "custom";

export type LineItem = {
  id: string;
  name: string;
  amount: number;
  max: number;
  roleOverride?: Role;
};

export type Category = {
  id: string;
  note?: string;
  name: string;
  role: Role;
  tone: number;
  moneyLocation?: MoneyLocation;
  legacyPaidLocation?: MoneyLocation;
  paid?: boolean;
  paidAmount?: number;
  deferRemainder?: boolean;
  dueDay?: number;
  carriedDueDate?: string;
  recurringItems?: LineItem[];
  recurring?: boolean;
  items: LineItem[];
};

export type Contribution = {
  goalId: string;
  amount: number;
};

export type LafiseSavingsRule = {
  categoryId?: string;
  boxGoalId: string;
  accountGoalId: string;
  toBox: number;
  toAccount: number;
};

export type Period = {
  id: string;
  start: string;
  end: string;
  income: number;
  categories: Category[];
  status: "open" | "closed";
  setAside: number;
  contributions: Contribution[];
  lafiseSavings?: LafiseSavingsRule;
  closedAt?: string;
  movements?: Movement[];
  reconciliation?: Reconciliation;
  payday?: string;
  incomeReceivedOn?: string;
  openingBalance?: number;
  openingCash?: number;
  closingSundayReserve?: number;
  carriedOut?: number;
  sundays?: { fare: number; food: number; excluded: string[] };
  trash?: { movement: Movement; expenseCategory?: Category; previousPaymentId?: string; note?: string }[];
};

export type Goal = {
  id: string;
  name: string;
  target: number;
  saved: number;
  kind: GoalKind;
};

export type Data = {
  periods: Period[];
  goals: Goal[];
  freeSavings: number;
  theme: "dark" | "light";
  introDismissed: boolean;
};

export type Insight = {
  title: string;
  body: string;
  tone: "good" | "bad" | "neutral";
};

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

const MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

export const ROLE_LABEL: Record<Role, string> = {
  need: "Necesidad",
  life: "Ahorro",
  debt: "Compromiso",
};

export function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;
}

export function managuaParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Managua",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return { year: pick("year"), month: pick("month"), day: pick("day") };
}

function iso(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function splitISO(value: string) {
  const dateOnly = String(value ?? "").slice(0, 10);
  const [year, month, day] = dateOnly.split("-").map(Number);

  if (!Number.isInteger(year) || !Number.isInteger(month) ||
      !Number.isInteger(day) || month < 1 || month > 12 ||
      day < 1 || day > new Date(year, month, 0).getDate()) {
    throw new Error("Fecha de quincena inválida: " + value);
  }

  return { year, month: month - 1, day };
}

export function quincenaContaining(year: number, monthIndex: number, day: number) {
  if (day <= 15) {
    return {
      start: iso(year, monthIndex + 1, 1),
      end: iso(year, monthIndex + 1, 15),
    };
  }
  const last = new Date(year, monthIndex + 1, 0).getDate();
  return {
    start: iso(year, monthIndex + 1, 16),
    end: iso(year, monthIndex + 1, last),
  };
}

export function currentQuincena() {
  const today = managuaParts();
  return quincenaContaining(today.year, today.month - 1, today.day);
}

export function nextQuincena(endIso: string) {
  const end = splitISO(endIso);
  const next = new Date(end.year, end.month, end.day + 1);
  const range = quincenaContaining(next.getFullYear(), next.getMonth(), next.getDate());
  return { ...range, start: iso(next.getFullYear(), next.getMonth() + 1, next.getDate()) };
}

export function daysUntil(endIso: string) {
  const today = managuaParts();
  const end = splitISO(endIso);
  const a = Date.UTC(today.year, today.month - 1, today.day);
  const b = Date.UTC(end.year, end.month, end.day);
  return Math.round((b - a) / 86_400_000);
}

export function formatRange(startIso: string, endIso: string) {
  const start = splitISO(startIso);
  const end = splitISO(endIso);
  if (start.month === end.month && start.year === end.year) {
    return `${start.day}–${end.day} de ${MONTHS[start.month]}`;
  }
  return `${start.day} ${MONTHS_SHORT[start.month]} – ${end.day} ${MONTHS_SHORT[end.month]}`;
}

export function formatShort(startIso: string, endIso: string) {
  const start = splitISO(startIso);
  const end = splitISO(endIso);
  if (start.month === end.month) return `${start.day}–${end.day} ${MONTHS_SHORT[start.month]}`;
  return `${start.day} ${MONTHS_SHORT[start.month]}`;
}

export function daysLabel(days: number) {
  if (days > 1) return `quedan ${days} días`;
  if (days === 1) return "queda 1 día";
  if (days === 0) return "cierra hoy";
  return "el calendario ya pasó";
}

export function allPaymentsComplete(period: Period) {
  const quickIds = new Set(period.movements?.filter(m => m.kind === "expense").map(m => m.categoryId));
  return period.categories.some((category) => !quickIds.has(category.id) && categoryTotal(category) > 0)
    && period.categories.every((category) => categoryPendingAmount(category) === 0);
}

export function categoriesForNextPeriod(period: Period, copyRecurring: boolean): Category[] {
  return period.categories.flatMap((category) => {
    const pending = categoryPendingAmount(category);
    const isRecurring = category.recurring !== false && copyRecurring;
    if (pending === 0) {
      if (!isRecurring) return [];
      const [copy] = cloneCategories([{
        ...category,
        items: category.recurringItems ?? category.items,
        recurringItems: undefined,
        carriedDueDate: undefined,
      }]);
      return [copy];
    }

    const remainingItems = splitPayment(category).flatMap(({ item, pending }) =>
      pending > 0 ? [{ ...item, amount: pending }] : []);
    const [carry] = cloneCategories([{
      ...category,
      recurring: isRecurring,
      recurringItems: isRecurring ? category.recurringItems ?? category.items : undefined,
      carriedDueDate: category.carriedDueDate ?? categoryDueDate(period.start, category.dueDay),
      items: remainingItems,
    }]);
    return [carry];
  });
}

export function categoryDueDate(periodStart: string, dueDay?: number) {
  if (!dueDay || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 31) return;
  const start = splitISO(periodStart);
  const inMonth = (year: number, month: number) => iso(year, month + 1,
    Math.min(dueDay, new Date(year, month + 1, 0).getDate()));
  const date = inMonth(start.year, start.month);
  if (date >= periodStart.slice(0, 10)) return date;
  const next = new Date(start.year, start.month + 1, 1);
  return inMonth(next.getFullYear(), next.getMonth());
}

export function todayInManagua(now = new Date()) {
  const { year, month, day } = managuaParts(now);
  return [year, month, day].map(n => String(n).padStart(2, "0")).join("-");
}

export function dayAfterPeriod(period: Period) {
  const end = new Date(period.end.slice(0, 10));
  end.setUTCDate(end.getUTCDate() + 1);
  return end.toISOString().slice(0, 10);
}

export function currentSundayReserve(period: Period) {
  if (period.status === "closed") return period.closingSundayReserve ?? 0;
  if (!period.sundays) return 0;
  const start = [period.start.slice(0, 10), todayInManagua()].sort()[1];
  return sundayBudget(period, start, dayAfterPeriod(period)).reserve;
}

export function periodSurplus(period: Period, reserve = currentSundayReserve(period)) {
  return period.status === "closed" ? budgetSurplus(period, reserve) : availableAfterCount(period, reserve);
}

export function savingsRate(period: Period) {
  if (periodFunds(period) <= 0) return 0;
  return periodSurplus(period) / periodFunds(period);
}

export function rateTone(rate: number): "good" | "bad" | "neutral" {
  const pct = Math.round(rate * 100);
  if (pct >= 20) return "good";
  if (pct < 0) return "bad";
  return "neutral";
}

export function ratePhrase(rate: number) {
  const tone = rateTone(rate);
  if (tone === "good") return "Buen margen";
  if (tone === "bad") return "Quincena en rojo";
  return "Margen justo";
}

export function openPeriod(data: Pick<Data, "periods">) {
  return data.periods.find((period) => period.status === "open");
}

export function sortedPeriods(periods: Period[]) {
  return [...periods].sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0));
}

export function previousClosed(periods: Period[]) {
  return sortedPeriods(periods).find((period) => period.status === "closed");
}

export function cloneCategories(categories: Category[]): Category[] {
  return categories.map((category) => ({
    ...category,
    id: uid("cat"),
    paid: false,
    legacyPaidLocation: undefined,
    paidAmount: 0,
    deferRemainder: undefined,
    items: category.items.map((item) => ({ ...item, id: uid("item") })),
  }));
}

export function biggestCategory(period: Period) {
  let best: { category: Category; total: number } | null = null;
  for (const category of period.categories) {
    const total = sumMoney(budgetItems(category).filter(item => (item.roleOverride ?? category.role) !== 'life').map(item => item.amount));
    if (!best || total > best.total) best = { category, total };
  }
  return best && best.total > 0 ? best : null;
}

export function buildInsights(period: Period, periods: Period[], goals: Goal[]): Insight[] {
  const income = periodFunds(period);
  const expenses = periodExpenses(period);
  const surplus = periodSurplus(period);
  const rate = income > 0 ? surplus / income : 0;
  const pct = Math.round(rate * 100);
  const insights: Insight[] = [];

  if (income <= 0) {
    insights.push({
      tone: "neutral",
      title: "Falta el ingreso",
      body: "Cargá el neto de esta quincena para ver cuánto podés apartar de verdad.",
    });
  } else if (pct >= 20) {
    insights.push({
      tone: "good",
      title: `${pct}% libre`,
      body: `Te quedan ${formatMoney(surplus)}. Por encima del 20% ya hay margen para apartar sin ahogarte.`,
    });
  } else if (pct >= 0) {
    insights.push({
      tone: "neutral",
      title: "Margen justo",
      body: `Solo queda el ${pct}% (${formatMoney(surplus)}). Un recorte chico en lo día a día cambia la quincena.`,
    });
  } else {
    insights.push({
      tone: "bad",
      title: "Esta quincena no alcanza",
      body: `Los gastos superan el ingreso por ${formatMoney(Math.abs(surplus))}. Bajá un rubro antes de cerrar.`,
    });
  }

  const biggest = biggestCategory(period);
  if (biggest && expenses > 0) {
    const share = Math.round((biggest.total / expenses) * 100);
    insights.push({
      tone: "neutral",
      title: biggest.category.name,
      body: `Se lleva el ${share}% de las salidas (${formatMoney(biggest.total)}). Si baja, el ahorro sube peso por peso.`,
    });
  }

  if (income > 0 && surplus > 0) {
    insights.push({
      tone: "good",
      title: "Si lo sostenés un año",
      body: `Apartar este margen cada quincena suma ${formatMoney(multiplyMoney(surplus, 24))} en 24 pagos.`,
    });
  }

  const month = monthExpenseEstimate(period, periods);
  const emergency = goals.filter((goal) => goal.kind === "emergency");
  const emergencySaved = sumMoney(emergency.map(goal => goal.saved));
  if (month > 0) {
    const days = Number(BigInt(cents(emergencySaved)) * 30n / BigInt(cents(month)));
    if (emergency.length === 0) {
      insights.push({
        tone: "neutral",
        title: "Sin fondo de emergencia",
        body: `Un mes de gastos, a este ritmo, ronda ${formatMoney(month)}. Creá esa meta y llenala primero.`,
      });
    } else if (days < 30) {
      insights.push({
        tone: "neutral",
        title: `El fondo cubre ${days} día${days === 1 ? "" : "s"}`,
        body: `La referencia de un mes son ${formatMoney(month)}. Cada quincena que apartás acorta esa distancia.`,
      });
    } else {
      insights.push({
        tone: "good",
        title: "Emergencia cubierta",
        body: `Tu fondo aguanta unos ${days} días de gastos. Lo que sobre puede ir a otra meta.`,
      });
    }
  }

  return insights.slice(0, 4);
}

const SEED_HOME = 2000;
const SEED_TRANSPORT = 400;
const SEED_PHONE = 180;
const SEED_DEBT = 500;
const SEED_EXPENSES = SEED_HOME + SEED_TRANSPORT + SEED_PHONE + SEED_DEBT;

export function createSeed(): Data {
  const range = currentQuincena();
  return {
    theme: "dark",
    introDismissed: false,
    freeSavings: 0,
    goals: [
      {
        id: "goal_emergencia",
        name: "Fondo de emergencia",
        target: SEED_EXPENSES * 2,
        saved: 0,
        kind: "emergency",
      },
    ],
    periods: [
      {
        id: "per_actual",
        start: range.start,
        end: range.end,
        income: 6278,
        status: "open",
        setAside: 0,
        contributions: [],
        categories: [
          {
            id: "cat_ops",
            name: "Gastos operativos",
            role: "need",
            tone: 0,
            items: [
              { id: "item_hogar", name: "Gastos del hogar", amount: SEED_HOME, max: 5000 },
              { id: "item_transporte", name: "Transporte y movilidad", amount: SEED_TRANSPORT, max: 2000 },
              { id: "item_claro", name: "Recarga móvil Claro", amount: SEED_PHONE, max: 800 },
            ],
          },
          {
            id: "cat_comp",
            name: "Compromisos",
            role: "debt",
            tone: 1,
            items: [{ id: "item_abono", name: "Abono quincenal", amount: SEED_DEBT, max: 2500 }],
          },
        ],
      },
    ],
  };
}
