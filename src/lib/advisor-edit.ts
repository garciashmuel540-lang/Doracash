import { categoryPaidAmount, categoryTotal, formatMoney } from "./money.ts";
import { openPeriod, todayInManagua, type Goal, type Period } from "./finance.ts";
import type { Edit } from "./advisor-edit-schema.ts";
import { useFinance } from "./store.ts";

type Catalog = { periods: Period[]; goals: Goal[] };
type Write = (store: ReturnType<typeof useFinance.getState>) => boolean | string;
export type Proposal = { label: string; before: string; after: string; apply: () => string | null };

export function prepareEdit(catalog: Catalog, edit: Edit): Proposal | string {
  const period = openPeriod(catalog);
  const goal = catalog.goals.find((g) => g.id === edit.id);
  const isGoal = edit.field.startsWith("goal");
  const missing = "No encontré ese registro editable. Indicá su nombre y la quincena.";
  const unchanged = "Ese registro ya tiene el valor que pediste.";
  const value = edit.name ?? edit.amount!;
  function proposal(
    label: string,
    old: number | string,
    write: Write,
    detail = "",
  ): Proposal | string {
    if (old === value && !detail) return unchanged;
    const display = (v: string | number) => (typeof v === "number" ? formatMoney(v) : v);
    return {
      label,
      before: display(old),
      after: display(value) + detail,
      apply() {
        const store = useFinance.getState();
        if (store.backupNeedsReview) return "Revisá la copia de tus datos antes de editar.";
        if (
          openPeriod(store) !== period ||
          (isGoal && store.goals.find((g) => g.id === edit.id) !== goal)
        )
          return "El registro cambió desde tu pedido. Volvé a pedir el cambio con los datos actuales.";
        const result = write(store);
        return result === true
          ? null
          : typeof result === "string"
            ? result
            : "No se pudo aplicar el cambio. Revisá el monto y los abonos de ese registro.";
      },
    };
  }
  if (isGoal) {
    if (!goal || edit.periodId) return missing;
    const key =
      edit.field === "goalName" ? "name" : edit.field === "goalSaved" ? "saved" : "target";
    if (key === "target" && !edit.amount) return "El objetivo de la meta debe ser mayor que cero.";
    const label = { name: "Nombre", saved: "Ahorrado", target: "Objetivo" }[key];
    return proposal(label + " · " + goal.name, goal[key], (s) => {
      s.updateGoal(goal.id, { [key]: value });
      return useFinance.getState().goals.find((g) => g.id === goal.id)?.[key] === value;
    });
  }
  if (!period || edit.periodId !== period.id) return missing;
  if (edit.field === "income") {
    if (edit.id !== period.id) return missing;
    const date = edit.receivedOn ?? period.incomeReceivedOn;
    if (edit.amount! > 0 && !period.income && !date) return "¿En qué fecha recibiste ese ingreso?";
    if (edit.amount === period.income && date === period.incomeReceivedOn) return unchanged;
    if (date && date > todayInManagua()) return "La fecha del ingreso debe ser hoy o anterior.";
    return proposal(
      "Ingreso de la quincena",
      period.income,
      (s) => s.savePaycheck(period.id, edit.amount!, date),
      date && edit.amount ? " · recibido el " + date : "",
    );
  }
  function movementEdit(m: NonNullable<Period["movements"]>[number]): Proposal | string {
    const key = edit.name === undefined ? "amount" : "name";
    return proposal(
      m.name + " · " + m.date,
      m[key],
      (s) => s.editMovement(period!.id, m, { ...m, [key]: value }) ?? true,
    );
  }
  if (edit.field.startsWith("movement")) {
    const movement = period.movements?.find((m) => m.id === edit.id);
    return movement ? movementEdit(movement) : missing;
  }
  const byItem = edit.field.startsWith("item");
  const category = period.categories.find((c) =>
    byItem ? c.items.some((i) => i.id === edit.id) : c.id === edit.id,
  );
  if (!category) return missing;
  const expense = period.movements?.find(
    (m) => m.kind === "expense" && m.categoryId === category.id,
  );
  if (edit.field === "categoryPaid") {
    if (expense)
      return "Ese gasto rápido está pagado. Podés corregir su monto desde el movimiento.";
    if (edit.amount! > categoryTotal(category))
      return "El total abonado supera el presupuesto del rubro.";
    return proposal("Total abonado · " + category.name, categoryPaidAmount(category), (s) =>
      Boolean(s.setCategoryPayment(category.id, edit.amount!)),
    );
  }
  if (expense) return movementEdit(expense);
  if (edit.field === "categoryName") {
    if (edit.name!.length > 30) return "El nombre del rubro admite hasta 30 caracteres.";
    return proposal("Rubro · " + category.name, category.name, (s) => {
      s.renameCategory(category.id, edit.name!);
      return true;
    });
  }
  if (!byItem && category.items.length > 1)
    return (
      "Ese rubro tiene varias partidas. ¿Cuál querés cambiar? " +
      category.items.map((i) => i.name).join(", ")
    );
  if (!byItem && !category.items.length)
    return proposal(category.name, 0, (s) => s.addItem(category.id, category.name, edit.amount!));
  const item = byItem ? category.items.find((i) => i.id === edit.id)! : category.items[0];
  const label = category.name + " · " + item.name;
  if (edit.field === "itemName")
    return proposal(label, item.name, (s) => {
      s.renameItem(item.id, edit.name!);
      return true;
    });
  return proposal(label, item.amount, (s) => s.setItemAmount(item.id, edit.amount!));
}
