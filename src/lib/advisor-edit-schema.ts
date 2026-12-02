import { z } from "zod";
import { validAmount } from "./money.ts";
import { validDate } from "./daily.ts";

export const fields = [
  "income",
  "categoryAmount",
  "categoryPaid",
  "itemAmount",
  "movementAmount",
  "goalTarget",
  "goalSaved",
  "categoryName",
  "itemName",
  "movementName",
  "goalName",
] as const;
export const editSchema = z
  .object({
    field: z.enum(fields),
    id: z.string().min(1),
    periodId: z.string().min(1).optional(),
    amount: z
      .number()
      .refine((n) => validAmount(n, true))
      .optional(),
    name: z.string().trim().min(1).max(40).optional(),
    receivedOn: z.string().refine(validDate).optional(),
  })
  .strict()
  .refine((e) =>
    e.field.endsWith("Name")
      ? e.name !== undefined && e.amount === undefined
      : e.amount !== undefined &&
        e.name === undefined &&
        (e.field === "movementAmount" || e.amount >= 0),
  )
  .refine((e) => e.field === "income" || e.receivedOn === undefined);
export type Edit = z.infer<typeof editSchema>;
