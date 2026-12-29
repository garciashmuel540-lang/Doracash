import {
  type Category,
  type Goal,
  type Period,
  categoryPaidAmount,
  categoryPendingAmount,
  categoryTotal,
  formatMoney,
  formatRange,
  openPeriod,
  savingsTotals,
  sortedPeriods,
} from "./finance";

export const FIXED_QUINCENA_LIMIT = 5000;

const STORAGE_AUTO_SYNC = "doracash-drive-auto-sync";
const STORAGE_LAST_SYNC = "doracash-drive-last-sync";

export type DriveSyncState = {
  periods: Period[];
  goals: Goal[];
};

export type DriveStatusResponse = {
  configured: boolean;
};

export type DriveUploadResponse = {
  ok: true;
  fileId: string;
  action: "created" | "updated";
  updatedAt: string;
};

export type DriveSyncResult = {
  updatedFiles: number;
  syncedAt: string;
};

export function getAutoSyncEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const saved = window.localStorage.getItem(STORAGE_AUTO_SYNC);
  return saved === null ? true : saved === "true";
}

export function setAutoSyncEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_AUTO_SYNC, enabled ? "true" : "false");
}

export function getLastDriveSync(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_LAST_SYNC);
}

export async function checkDriveStatus(): Promise<DriveStatusResponse> {
  const response = await fetch("/api/drive-sync", {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    return { configured: false };
  }
  const data = (await response.json()) as Partial<DriveStatusResponse>;
  return { configured: Boolean(data.configured) };
}

export async function uploadSummaryToDrive(
  fileName: string,
  content: string,
): Promise<DriveUploadResponse> {
  const response = await fetch("/api/drive-sync", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName, content }),
  });

  const data = (await response.json().catch(() => null)) as
    | (Partial<DriveUploadResponse> & { error?: string })
    | null;

  if (!response.ok || !data?.ok || !data.fileId || !data.action || !data.updatedAt) {
    throw new Error(data?.error || "No se pudo respaldar el resumen en Google Drive.");
  }

  return {
    ok: true,
    fileId: data.fileId,
    action: data.action,
    updatedAt: data.updatedAt,
  };
}

function periodFileLabel(period: Period): string {
  return formatRange(period.start, period.end).replace(/[\\/:*?"<>|]/g, "-");
}

function categoryStatus(category: Category): "Pagado" | "Aplazado" | "Pendiente" {
  const total = categoryTotal(category);
  const pending = categoryPendingAmount(category);
  if (category.paid || (total > 0 && pending === 0)) return "Pagado";
  if (category.deferRemainder) return "Aplazado";
  return "Pendiente";
}

function categoryLocationLabel(category: Category): "Efectivo" | "Cuenta" {
  return category.moneyLocation === "cash" ? "Efectivo" : "Cuenta";
}

function formatCategorySection(title: string, categories: Category[]): string[] {
  const lines: string[] = [`## ${title}`, ""];
  if (categories.length === 0) {
    lines.push("- Sin rubros registrados.", "");
    return lines;
  }

  for (const cat of categories) {
    const total = categoryTotal(cat);
    const paid = categoryPaidAmount(cat);
    const pending = categoryPendingAmount(cat);
    const status = categoryStatus(cat);
    const location = categoryLocationLabel(cat);
    const detailParts = [`${location}`, `${status}`, `Total: ${formatMoney(total)}`];
    if (paid > 0 && pending > 0) {
      detailParts.push(`Pagado: ${formatMoney(paid)}`, `Pendiente: ${formatMoney(pending)}`);
    }
    lines.push(`- **${cat.name}** — ${detailParts.join(" · ")}`);
    for (const item of cat.items) {
      if (item.amount > 0) {
        lines.push(`  - ${item.name}: ${formatMoney(item.amount)}`);
      }
    }
    if (cat.note?.trim()) {
      lines.push(`  - Nota: ${cat.note.trim()}`);
    }
  }
  lines.push("");
  return lines;
}

function formatTimestamp(date: Date): string {
  return new Intl.DateTimeFormat("es-NI", {
    timeZone: "America/Managua",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function buildQuincenaSummaryMarkdown(period: Period, goals: Goal[], updatedAt = new Date()): string {
  const label = formatRange(period.start, period.end);
  const statusLabel = period.status === "open" ? "Activa" : "Cerrada";

  const savingsCats = period.categories.filter((c) => c.role === "life");
  const expenseCats = period.categories.filter((c) => c.role === "need");
  const debtCats = period.categories.filter((c) => c.role === "debt");

  const sumCats = (list: Category[]) => list.reduce((acc, c) => acc + categoryTotal(c), 0);
  const savingsRubrosTotal = sumCats(savingsCats);
  const expensesRubrosTotal = sumCats(expenseCats);
  const debtsRubrosTotal = sumCats(debtCats);
  const setAside = period.setAside || 0;
  const totalDevengado = expensesRubrosTotal + debtsRubrosTotal + savingsRubrosTotal + setAside;

  const diffLimit = FIXED_QUINCENA_LIMIT - totalDevengado;
  const limitSummary =
    diffLimit >= 0
      ? `Margen libre sobre C$5,000: **${formatMoney(diffLimit)}**`
      : `Exceso sobre C$5,000: **${formatMoney(Math.abs(diffLimit))}**`;

  const incomeText =
    period.income > 0
      ? `${formatMoney(period.income)}${period.incomeReceivedOn ? ` (recibido el ${period.incomeReceivedOn})` : ""}`
      : "No registrado";

  const lines: string[] = [
    `# Doracash — Resumen ${label}`,
    "",
    `- **Estado de la quincena:** ${statusLabel}`,
    `- **Período:** ${period.start} al ${period.end}`,
    `- **Límite fijo propuesto:** ${formatMoney(FIXED_QUINCENA_LIMIT)}`,
    `- **Pago recibido:** ${incomeText}`,
    `- **Total devengado (gastos + rubros de ahorro + apartado):** ${formatMoney(totalDevengado)}`,
    `- ${limitSummary}`,
    `- **Apartado del plan:** ${formatMoney(setAside)}`,
    "",
    ...formatCategorySection("Ahorros y reservas", savingsCats),
    ...formatCategorySection("Gastos", expenseCats),
    ...formatCategorySection("Deudas", debtCats),
    "## Cuentas de ahorro y ahorro total acumulado",
    "",
  ];

  if (goals.length === 0) {
    lines.push("- No hay cuentas de ahorro registradas.");
  } else {
    for (const goal of goals) {
      const targetText = goal.target > 0 ? ` / meta ${formatMoney(goal.target)}` : "";
      lines.push(`- **${goal.name}:** ${formatMoney(goal.saved)}${targetText}`);
    }
  }

  const totalSaved = savingsTotals(goals).saved;
  lines.push(
    "",
    `**Ahorro total acumulado:** ${formatMoney(totalSaved)}`,
    "",
    "---",
    `Última actualización: ${formatTimestamp(updatedAt)}`,
    "",
  );

  return lines.join("\n");
}

export async function syncQuincenaSummaryToDrive(
  state: DriveSyncState,
): Promise<DriveSyncResult> {
  const now = new Date();
  const active = openPeriod({ periods: state.periods });
  const ordered = sortedPeriods(state.periods);
  const targetPeriods = active
    ? [active, ...ordered.filter((p) => p.id !== active.id)]
    : ordered;

  let updatedFiles = 0;
  for (const period of targetPeriods) {
    const label = periodFileLabel(period);
    const fileName = `Doracash - Resumen ${label}.md`;
    const markdown = buildQuincenaSummaryMarkdown(period, state.goals, now);
    await uploadSummaryToDrive(fileName, markdown);
    updatedFiles += 1;
  }

  const syncedAt = formatTimestamp(now);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_LAST_SYNC, syncedAt);
  }

  return { updatedFiles, syncedAt };
}
