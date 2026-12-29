import { useCallback, useEffect, useRef, useState } from "react";
import { Cloud, CloudOff, RefreshCw } from "lucide-react";
import { Button } from "./ui";
import { useFinance } from "@/lib/store";
import {
  DriveAuthError,
  getAutoSyncEnabled,
  getLastDriveSync,
  isGoogleDriveConfigured,
  requestGoogleDriveToken,
  setAutoSyncEnabled,
  syncQuincenaSummaryToDrive,
} from "@/lib/google-drive-sync";

const DEBOUNCE_MS = 3000;

export function DriveSyncSettings() {
  const configured = isGoogleDriveConfigured();
  const periods = useFinance((state) => state.periods);
  const goals = useFinance((state) => state.goals);

  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [autoSync, setAutoSync] = useState<boolean>(() => getAutoSyncEnabled());
  const [lastSync, setLastSync] = useState<string | null>(() => getLastDriveSync());
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [error, setError] = useState<string>("");

  const syncInFlightRef = useRef(false);
  const skipFirstAutoRef = useRef(true);
  const debounceTimerRef = useRef<number | null>(null);

  const runSync = useCallback(async (activeToken: string) => {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setBusy(true);
    setError("");
    setStatusMessage("Respaldando en Drive...");

    try {
      const { periods: currentPeriods, goals: currentGoals } = useFinance.getState();
      const result = await syncQuincenaSummaryToDrive(activeToken, {
        periods: currentPeriods,
        goals: currentGoals,
      });
      setLastSync(result.syncedAt);
      setStatusMessage(`Último respaldo: ${result.syncedAt}`);
    } catch (err) {
      if (err instanceof DriveAuthError) {
        setToken(null);
        setStatusMessage("No conectado");
        setError(err.message);
      } else {
        setStatusMessage("");
        setError(err instanceof Error ? err.message : "No se pudo respaldar en Google Drive.");
      }
    } finally {
      syncInFlightRef.current = false;
      setBusy(false);
    }
  }, []);

  async function handleConnect() {
    setError("");
    setBusy(true);
    try {
      const accessToken = await requestGoogleDriveToken("consent");
      setToken(accessToken);
      skipFirstAutoRef.current = true;
      await runSync(accessToken);
    } catch (err) {
      setStatusMessage("No conectado");
      setError(err instanceof Error ? err.message : "No se pudo conectar con Google Drive.");
      setBusy(false);
    }
  }

  function handleDisconnect() {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setToken(null);
    setStatusMessage("No conectado");
    setError("");
  }

  function handleToggleAutoSync() {
    const next = !autoSync;
    setAutoSync(next);
    setAutoSyncEnabled(next);
  }

  useEffect(() => {
    if (!token || !autoSync) return;
    if (skipFirstAutoRef.current) {
      skipFirstAutoRef.current = false;
      return;
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      void runSync(token);
    }, DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [token, autoSync, periods, goals, runSync]);

  const indicatorText = (() => {
    if (!configured) {
      return "Falta configurar VITE_GOOGLE_CLIENT_ID en Vercel para activar Google Drive.";
    }
    if (busy) return "Respaldando en Drive...";
    if (!token) return "No conectado";
    if (lastSync) return `Último respaldo: ${lastSync}`;
    return statusMessage || "Conectado";
  })();

  return (
    <section className="card grid gap-3 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">Respaldo en Google Drive</h3>
          <p role="status" className="mt-0.5 text-sm text-muted">
            {indicatorText}
          </p>
        </div>
        <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-muted" aria-hidden="true">
          {token ? <Cloud className="size-4 text-gold" /> : <CloudOff className="size-4" />}
        </span>
      </div>

      {!configured ? (
        <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">
          Agregá la variable de entorno <code>VITE_GOOGLE_CLIENT_ID</code> en Vercel (sin Client Secret) y volvé a desplegar para habilitar el respaldo automático.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {token ? (
              <>
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={() => void runSync(token)}
                  className="gap-2"
                >
                  <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} aria-hidden="true" />
                  Subir resumen ahora
                </Button>
                <Button variant="quiet" disabled={busy} onClick={handleDisconnect}>
                  Desconectar
                </Button>
              </>
            ) : (
              <Button variant="quiet" disabled={busy} onClick={() => void handleConnect()} className="gap-2">
                <Cloud className="size-4" aria-hidden="true" />
                {busy ? "Conectando..." : "Conectar Google Drive"}
              </Button>
            )}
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
      )}

      {error ? (
        <p role="alert" className="text-sm text-bad">
          {error}
        </p>
      ) : null}
    </section>
  );
}
