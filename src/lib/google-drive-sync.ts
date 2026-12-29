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

export const GOOGLE_DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const DRIVE_FOLDER_NAME = "Doracash Resúmenes";
export const FIXED_QUINCENA_LIMIT = 5000;

const GIS_SCRIPT_URL = "https://accounts.google.com/gsi/client";
const STORAGE_FOLDER_ID = "doracash-drive-folder-id";
const STORAGE_FILE_MAP = "doracash-drive-file-map";
const STORAGE_AUTO_SYNC = "doracash-drive-auto-sync";
const STORAGE_LAST_SYNC = "doracash-drive-last-sync";

export type DriveSyncState = {
  periods: Period[];
  goals: Goal[];
};

export type DriveSyncResult = {
  updatedFiles: number;
  folderId: string;
  syncedAt: string;
};

export class DriveAuthError extends Error {
  status: number;
  constructor(message = "La sesión de Google Drive venció. Volvé a conectar tu cuenta.", status = 401) {
    super(message);
    this.name = "DriveAuthError";
    this.status = status;
  }
}

type GoogleTokenResponse = {
  access_token?: string;
  error?: string;
  error_description?: string;
};

type GoogleTokenClient = {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
};

type GisGlobal = {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: GoogleTokenResponse) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }) => GoogleTokenClient;
    };
  };
};

let gisLoadPromise: Promise<void> | null = null;

function getGisGlobal(): GisGlobal | undefined {
  return (window as unknown as { google?: GisGlobal }).google;
}

export function getGoogleClientId(): string {
  const raw = import.meta.env.VITE_GOOGLE_CLIENT_ID;
  return typeof raw === "string" ? raw.trim() : "";
}

export function isGoogleDriveConfigured(): boolean {
  return getGoogleClientId().length > 0;
}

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

export function clearDriveSyncMetadata(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_FOLDER_ID);
  window.localStorage.removeItem(STORAGE_FILE_MAP);
  window.localStorage.removeItem(STORAGE_LAST_SYNC);
}

function readFileMap(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_FILE_MAP);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeFileMap(map: Record<string, string>): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_FILE_MAP, JSON.stringify(map));
}

export function loadGoogleIdentityServices(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Google Drive solo está disponible en el navegador."));
  }
  if (getGisGlobal()?.accounts?.oauth2?.initTokenClient) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => {
        gisLoadPromise = null;
        reject(new Error("No se pudo cargar Google Identity Services."));
      }, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error("No se pudo cargar Google Identity Services."));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function requestGoogleDriveToken(prompt: "" | "consent" = "consent"): Promise<string> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    throw new Error("Falta configurar VITE_GOOGLE_CLIENT_ID en las variables de entorno.");
  }

  await loadGoogleIdentityServices();

  const initTokenClient = getGisGlobal()?.accounts?.oauth2?.initTokenClient;
  if (!initTokenClient) {
    throw new Error("Google Identity Services no está disponible en este momento.");
  }

  return new Promise<string>((resolve, reject) => {
    const client = initTokenClient({
      client_id: clientId,
      scope: GOOGLE_DRIVE_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || "No se pudo autorizar el acceso a Google Drive."));
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (error) => {
        reject(new Error(error.message || "Se canceló la conexión con Google Drive."));
      },
    });
    client.requestAccessToken({ prompt });
  });
}

function periodKey(period: Period): string {
  return period.id || `${period.start}_${period.end}`;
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

async function driveFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(url, { ...init, headers });
  if (response.status === 401) {
    throw new DriveAuthError();
  }
  return response;
}

async function findOrCreateFolder(token: string): Promise<string> {
  if (typeof window !== "undefined") {
    const cached = window.localStorage.getItem(STORAGE_FOLDER_ID);
    if (cached) {
      const check = await driveFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(cached)}?fields=id,trashed`,
        token,
      );
      if (check.ok) {
        const data = (await check.json()) as { id?: string; trashed?: boolean };
        if (data.id && !data.trashed) return data.id;
      }
      window.localStorage.removeItem(STORAGE_FOLDER_ID);
    }
  }

  const query = encodeURIComponent(
    `name='${DRIVE_FOLDER_NAME.replace(/'/g, "\\'")}' and mimeType='application/vnd.google-apps.folder' and trashed=false`,
  );
  const searchRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)&pageSize=1`,
    token,
  );
  if (!searchRes.ok) {
    throw new Error("No se pudo buscar la carpeta de respaldos en Google Drive.");
  }
  const searchData = (await searchRes.json()) as { files?: { id: string }[] };
  if (searchData.files?.[0]?.id) {
    const existingId = searchData.files[0].id;
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_FOLDER_ID, existingId);
    }
    return existingId;
  }

  const createRes = await driveFetch("https://www.googleapis.com/drive/v3/files?fields=id", token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    }),
  });
  if (!createRes.ok) {
    throw new Error("No se pudo crear la carpeta Doracash Resúmenes en Google Drive.");
  }
  const created = (await createRes.json()) as { id: string };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_FOLDER_ID, created.id);
  }
  return created.id;
}

async function uploadOrUpdateMarkdownFile(
  token: string,
  folderId: string,
  fileName: string,
  content: string,
  existingFileId?: string,
): Promise<string> {
  if (existingFileId) {
    const patchRes = await driveFetch(
      `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=media`,
      token,
      {
        method: "PATCH",
        headers: { "Content-Type": "text/markdown; charset=UTF-8" },
        body: content,
      },
    );
    if (patchRes.ok) {
      const updated = (await patchRes.json()) as { id?: string };
      return updated.id || existingFileId;
    }
    if (patchRes.status !== 404) {
      throw new Error(`No se pudo actualizar "${fileName}" en Google Drive.`);
    }
  }

  const boundary = `doracash_${Date.now().toString(36)}`;
  const metadata = {
    name: fileName,
    mimeType: "text/markdown",
    parents: [folderId],
  };

  const body = [
    `--${boundary}`,
    "Content-Type: application/json; charset=UTF-8",
    "",
    JSON.stringify(metadata),
    `--${boundary}`,
    "Content-Type: text/markdown; charset=UTF-8",
    "",
    content,
    `--${boundary}--`,
  ].join("\r\n");

  const createRes = await driveFetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id",
    token,
    {
      method: "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
    },
  );

  if (!createRes.ok) {
    throw new Error(`No se pudo subir "${fileName}" a Google Drive.`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function syncQuincenaSummaryToDrive(
  token: string,
  state: DriveSyncState,
): Promise<DriveSyncResult> {
  if (!token) {
    throw new DriveAuthError("Conectá Google Drive para respaldar tus resúmenes.");
  }

  const folderId = await findOrCreateFolder(token);
  const fileMap = readFileMap();
  const now = new Date();
  const active = openPeriod({ periods: state.periods });
  const ordered = sortedPeriods(state.periods);
  const targetPeriods = active
    ? [active, ...ordered.filter((p) => p.id !== active.id)]
    : ordered;

  let updatedFiles = 0;
  for (const period of targetPeriods) {
    const key = periodKey(period);
    const label = periodFileLabel(period);
    const fileName = `Doracash - Resumen ${label}.md`;
    const markdown = buildQuincenaSummaryMarkdown(period, state.goals, now);
    const fileId = await uploadOrUpdateMarkdownFile(
      token,
      folderId,
      fileName,
      markdown,
      fileMap[key],
    );
    fileMap[key] = fileId;
    updatedFiles += 1;
  }

  writeFileMap(fileMap);
  const syncedAt = formatTimestamp(now);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_LAST_SYNC, syncedAt);
  }

  return { updatedFiles, folderId, syncedAt };
}
