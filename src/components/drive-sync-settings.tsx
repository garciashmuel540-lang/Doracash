import { useCallback, useEffect, useRef, useState } from "react";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { Button } from "./ui";
import { useFinance } from "@/lib/store";
import {
  checkDriveStatus,
  getAutoSyncEnabled,
  getLastDriveSync,
  setAutoSyncEnabled,
  syncQuincenaSummaryToDrive,
} from "@/lib/google-drive-sync";

const DEBOUNCE_MS = 3000;

export function DriveSyncSettings() {
  const periods = useFinance((state) => (Array.isArray(state.periods) ? state.periods : []));
  const goals = useFinance((state) => (Array.isArray(state.goals) ? state.goals : []));

  const [configured, setConfigured] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoSync, setAutoSync] = useState<boolean>(() => getAutoSyncEnabled());
  const [lastSync, setLastSync] = useState<string | null>(() => getLastDriveSync());
  const [successMessage, setSuccessMessage] = useState<string>("");
  const [error, setError] = useState<string>("");

  const syncInFlightRef = useRef(false);
  const skipFirstAutoRef = useRef(true);
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    checkDriveStatus()
      .then((status) => {
        if (active) setConfigured(status.configured);
      })
      .catch(() => {
        if (active) setConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const runSync = useCallback(async (isAuto = false) => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setBusy(true);
    setError("");
    setSuccessMessage("");

    try {
      const storeState = useFinance.getState();
      const safePeriods = Array.isArray(storeState?.periods) ? storeState.periods : [];
      const safeGoals = Array.isArray(storeState?.goals) ? storeState.goals : [];

      if (safePeriods.length === 0) {
        if (!isAuto) {
          setSuccessMessage("No hay quincenas registradas todavía para respaldar.");
        }
        return;
      }

      const result = await syncQuincenaSummaryToDrive({
        periods: safePeriods,
        goals: safeGoals,
      });
      setLastSync(result.syncedAt);
      setSuccessMessage(`Respaldo subido a Google Drive · ${result.syncedAt}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo respaldar en Google Drive.");
    } finally {
      syncInFlightRef.current = false;
      setBusy(false);
    }
  }, []);

  function handleToggleAutoSync() {
    const next = !autoSync;
    setAutoSync(next);
    setAutoSyncEnabled(next);
  }

  useEffect(() => {
    if (configured !== true || !autoSync) return;
    if (skipFirstAutoRef.current) {
      skipFirstAutoRef.current = false;
      return;
    }
    if (periods.length === 0) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      void runSync(true);
    }, DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [configured, autoSync, periods, goals, runSync]);

  const statusText = (() => {
    if (configured === null) return "Verificando estado de Google Drive...";
    if (!configured) return "Falta configurar Drive en Vercel";
    if (busy) return "Respaldando en Drive...";
    return "Conectado con Service Account";
  })();

  return (
    <section className="card grid gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">Respaldo en Google Drive</h3>
          <p role="status" className="mt-0.5 text-sm text-muted">
            {statusText}
          </p>
          {configured && lastSync ? (
            <p className="mt-0.5 text-xs text-muted">Último respaldo: {lastSync}</p>
          ) : null}
        </div>
        <span
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted"
          aria-hidden="true"
        >
          {configured ? <Cloud className="size-4 text-gold" /> : <CloudOff className="size-4" />}
        </span>
      </div>

      {configured === false ? (
        <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
          Configurá <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code>, <code>GOOGLE_PRIVATE_KEY</code> y{" "}
          <code>DRIVE_FOLDER_ID</code> en Vercel y volvé a desplegar para habilitar el respaldo automático.
        </p>
      ) : null}

      {configured ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void runSync(false)}
              className="gap-2"
            >
              <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
              Subir resumen ahora
            </Button>
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-sm">
            <span>Respaldo automático al hacer cambios</span>
            <button
              type="button"
              role="switch"
              aria-checked={autoSync}
              onClick={handleToggleAutoSync}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                autoSync ? "bg-gold" : "bg-line"
              }`}
            >
              <span
                className={`inline-block size-4 transform rounded-full bg-bg transition-transform ${
                  autoSync ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </label>
        </>
      ) : null}

      {successMessage ? (
        <p role="status" className="text-sm text-good">
          {successMessage}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      ) : null}
    </section>
  );
}
