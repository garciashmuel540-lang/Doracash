import { z } from "zod";
import { validAmount, readAmount, subtractMoney, sumMoney, roundMoney, categoryTotal, LAFISE_BOX_LIMIT } from "./money.ts";
import { validDate } from "./daily.ts";
import type { Period } from "./finance.ts";

// Device, manual backup and cloud all pass through the same decoder. An invalid value
// never becomes zero. Legacy timestamps retain their stored accounting date.
const date = z.string().refine(validDate);
const periodDate = z.string().transform(s => /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(s) && Number.isFinite(Date.parse(s)) ? s.slice(0, 10) : s).pipe(date);
const id = z.string().min(1);
const location = z.enum(["cash","account"]);
const role = z.enum(["need","life","debt"]);
const signed = z.preprocess(v => typeof v === "string" ? readAmount(v, true) : v, z.number().refine(v => validAmount(v, true)));
const amount = signed.refine(v => v >= 0);
const aggregate = z.number().finite().min(-1e13).max(1e13).refine(v => roundMoney(v) === v);
const distinct = (ids: string[]) => new Set(ids).size === ids.length;
const item = z.object({ id, name: z.string(), amount, max: aggregate.nonnegative().optional(), roleOverride: role.optional() })
  .transform(i => ({ ...i, max: i.max ?? Math.max(100, i.amount) }));
const category = z.object({
  id, name: z.string(), role, tone: z.number().int().default(0), note: z.string().optional(),
  moneyLocation: location.optional(), legacyPaidLocation: location.optional(), paid: z.boolean().optional(),
  paidAmount: amount.optional(), deferRemainder: z.boolean().optional(), dueDay: z.number().int().min(1).max(31).optional(), carriedDueDate: date.optional(),
  recurring: z.boolean().optional(), recurringItems: z.array(item).optional(), items: z.array(item),
}).refine(c => (c.paidAmount ?? 0) <= categoryTotal(c) && distinct(c.items.map(i => i.id)));
const movement = z.object({
  id, name: z.string(), kind: z.enum(["expense","payment","transfer"]), date, location, amount: signed,
  deferredBefore: z.boolean().optional(), before: amount.optional(), after: amount.optional(), categoryId: id.optional(),
}).refine(m => {
  if (m.kind === "transfer") return m.amount > 0 && !m.categoryId;
  if (!m.categoryId || !m.amount) return false;
  if (m.kind === "expense") return m.amount > 0 && (m.before ?? 0) === 0 && (m.after ?? m.amount) === m.amount;
  return m.before !== undefined && m.after !== undefined && m.amount === subtractMoney(m.after, m.before);
});
const check = z.object({ date, counted: z.object({ account: signed, cash: amount }),
  flow: z.object({ account: aggregate, cash: aggregate }), incomeAtCount: amount.optional(), movementIds: z.array(id).optional(), basis: z.literal("book").optional(), planExpected: z.object({ account: aggregate, cash: aggregate }).optional() });
const period = z.object({
  id, start: periodDate, end: periodDate, status: z.enum(["open","closed"]), income: amount,
  setAside: amount.default(0), contributions: z.array(z.object({ goalId: id, amount })).default([]), categories: z.array(category),
  lafiseSavings: z.object({
    categoryId: id.optional(), boxGoalId: id, accountGoalId: id, toBox: amount, toAccount: amount,
  }).refine(rule => rule.boxGoalId !== rule.accountGoalId && rule.toBox <= LAFISE_BOX_LIMIT).optional(),
  openingBalance: amount.optional(), openingCash: aggregate.optional(), closingSundayReserve: aggregate.nonnegative().optional(),
  carriedOut: amount.optional(), closedAt: z.string().optional(), incomeReceivedOn: date.optional(), payday: date.optional(),
  movements: z.array(movement).optional(), sundays: z.object({ fare: amount, food: amount, excluded: z.array(date) }).optional(),
  reconciliation: z.object({ first: check, last: check, earlierComparisons: z.array(check).optional() }).optional(),
  trash: z.array(z.object({ movement, expenseCategory: category.optional(), previousPaymentId: id.optional(), note: z.string().optional() })).optional(),
}).refine(p => {
  const ids = p.categories.map(c => c.id);
  const entries = p.movements ?? [];
  return p.start <= p.end && distinct(ids) && distinct(p.categories.flatMap(c => c.items.map(i => i.id))) &&
    distinct(p.contributions.map(c => c.goalId)) && sumMoney(p.contributions.map(c => c.amount)) <= p.setAside &&
    distinct([...entries, ...(p.trash ?? []).map(t => t.movement)].map(m => m.id)) &&
    entries.every(m => m.kind === "transfer" || ids.includes(m.categoryId!)) &&
    (p.trash ?? []).every(t => t.movement.kind !== "expense" || t.expenseCategory?.id === t.movement.categoryId);
});
export const financeCatalogSchema = z.object({
  periods: z.array(period), goals: z.array(z.object({ id, name: z.string(), saved: amount, target: amount.refine(v => v > 0), kind: z.enum(["custom","emergency"]) })),
}).refine(s => distinct(s.periods.map(p => p.id)) && distinct(s.goals.map(g => g.id)) && s.periods.filter(p => p.status === "open").length <= 1);
const schema = financeCatalogSchema.safeExtend({
  theme: z.enum(["dark","light"]), introDismissed: z.boolean().default(false), freeSavings: z.literal(0).optional(),
});
export function readSnapshot(raw: unknown) {
  try {
    const result = schema.safeParse(raw);
    if (!result.success) return null;
    const { periods, goals, theme, introDismissed } = result.data;
    return { periods, goals, theme, introDismissed };
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}
export function validPeriodSnapshot(p: Period) { return period.safeParse(p).success; }
