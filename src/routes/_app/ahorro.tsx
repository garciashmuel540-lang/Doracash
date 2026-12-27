import { goalProgress, savingsTotals, lafiseSource, lafisePaid, normalizeSavingsName, splitQuincenalSavings, LAFISE_BOX_LIMIT, LAFISE_CATEGORY, LAFISE_ACCOUNT } from "@/lib/money";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react"; import { MoodFace } from "@/components/mood-face";
import { Trash2, Plus } from "lucide-react";
import { PageHeader } from "@/components/shell";
import { MoneyAmount, Button, Modal, MoneyField } from "@/components/ui";
import { playFeedback } from "@/lib/feedback";
import { useFinance } from "@/lib/store";
import { unlinkedSavings } from "@/lib/finance";

export const Route = createFileRoute("/_app/ahorro")({
  component: AhorroPage,
});

function AhorroPage() {
  const goals = useFinance((s) => s.goals);
  const periods = useFinance((s) => s.periods);
  const addGoal = useFinance((s) => s.addGoal);
  const updateGoal = useFinance((s) => s.updateGoal);
  const recoverUnlinkedSavings = useFinance((s) => s.recoverUnlinkedSavings);
  const removeGoal = useFinance((s) => s.removeGoal);
  const enableLafiseSavings = useFinance((s) => s.enableLafiseSavings);

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryAmount, setRecoveryAmount] = useState(0);
  const [newAccountOpen, setNewAccountOpen] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [accountAmount, setAccountAmount] = useState(0);

  const [lafiseOpen, setLafiseOpen] = useState(false);
  const [lafisePeriod, setLafisePeriod] = useState("");
  const [lafiseBox, setLafiseBox] = useState("");
  const [lafiseAccount, setLafiseAccount] = useState("");
  const [lafiseError, setLafiseError] = useState(false);
  const period = periods.find((p) => p.status === "open");

  const unlinked = period ? unlinkedSavings(period) : 0;

  const { accounts: inAccounts, rubros: savingsInPeriod, boxRecorded, unlinked: unlinkedTotal, total: totalAhorrado } = savingsTotals(periods, goals); const [savingsRefTotal, setSavingsRefTotal] = useState<number>(() => { if (typeof window === "undefined") return totalAhorrado; try { const saved = Number(window.localStorage.getItem("doracash_savings_ref_total")); return Number.isFinite(saved) && saved > 0 ? saved : totalAhorrado; } catch { return totalAhorrado; } }); useEffect(() => { if (typeof window === "undefined") return; try { const saved = Number(window.localStorage.getItem("doracash_savings_ref_total")); const currentRef = Number.isFinite(saved) && saved > 0 ? saved : totalAhorrado; if (totalAhorrado >= currentRef) { window.localStorage.setItem("doracash_savings_ref_total", String(totalAhorrado)); setSavingsRefTotal(totalAhorrado); } else { setSavingsRefTotal(currentRef); } } catch { setSavingsRefTotal(totalAhorrado); } }, [totalAhorrado]); const savingsDropped = totalAhorrado < savingsRefTotal;

  const namedGoal = (name: string) => {
    const matches = goals.filter(goal => normalizeSavingsName(goal.name) === normalizeSavingsName(name));
    return matches.length === 1 ? matches[0] : undefined;
  };
  const box = namedGoal(LAFISE_CATEGORY);
  const account = namedGoal(LAFISE_ACCOUNT);
  const sources = period && lafisePaid(period) > 0
    ? [period]
    : periods.filter(p => !p.lafiseSavings && lafiseSource(p) && (p === period || lafisePaid(p) > 0))
      .sort((a, b) => b.start.localeCompare(a.start));
  const source = sources.find(p => p.id === lafisePeriod);
  const preview = source ? splitQuincenalSavings(lafisePaid(source), LAFISE_BOX_LIMIT) : null;
  const rule = period?.lafiseSavings;
  const activeRule = rule && goals.some(g => g.id === rule.boxGoalId) && goals.some(g => g.id === rule.accountGoalId);

  return (
    <div className="savings-page">
      <PageHeader
        title="Ahorro"
        lede="Aquí guardas el dinero que no vas a gastar."
      />

      <section className="hero-card p-5 mb-8">
        <p className="text-xs text-muted">Ahorro Total Acumulado</p>
        <div className="mt-1 flex items-center justify-between gap-3"><p className="font-display text-5xl leading-none tabular-nums text-good"><MoneyAmount value={totalAhorrado} /></p><MoodFace mood={savingsDropped ? "sad" : "happy"} size={36} /></div>{savingsDropped && <p className="mt-2 text-xs font-medium text-muted">Bajaron tus ahorros · ¡volvé a sumar!</p>}

        <div className="mt-4 flex flex-col gap-1 text-sm border-t border-line pt-3">
          <p className="flex justify-between">
            <span className="text-muted">En cuentas de ahorro:</span>
            <span className="font-medium"><MoneyAmount value={inAccounts} /></span>
          </p>
          {unlinkedTotal > 0 && <p className="flex justify-between"><span>Apartado sin cuenta vinculada:</span><MoneyAmount value={unlinkedTotal} /></p>}
          {savingsInPeriod > 0 && (
            <p className="flex justify-between text-good">
              <span>{boxRecorded > 0 ? "Abonos en rubros aún sin repartir:" : "Abonos realizados en rubros de ahorro:"}</span>
              <span className="font-medium"><MoneyAmount value={savingsInPeriod} /></span>
            </p>
          )}
          {boxRecorded > 0 && (
            <p className="flex justify-between gap-3 text-muted">
              <span>Abonos a Cajita LAFISE (ya incluidos arriba):</span>
              <span className="shrink-0 font-medium"><MoneyAmount value={boxRecorded} /></span>
            </p>
          )}
        </div>
        {period && (activeRule || (!rule && goals.length >= 2 && sources.length > 0)) && (
          <div className="mt-4 border-t border-line pt-3">
            {activeRule ? (
              <p className="text-sm text-muted">Reparto LAFISE activo · hasta C$1,500 por quincena a la Cajita; el resto a la cuenta.</p>
            ) : (
              <Button variant="ghost" aria-haspopup="dialog" onClick={() => {
                setLafisePeriod(period.id === sources[0]?.id && lafisePaid(period) === 0
                  ? sources.find(p => lafisePaid(p) > 0)?.id ?? period.id : sources[0]?.id ?? "");
                setLafiseBox(box?.id ?? "");
                setLafiseAccount(account?.id ?? "");
                setLafiseError(false);
                setLafiseOpen(true);
              }}>Configurar reparto LAFISE</Button>
            )}
          </div>
        )}
      </section>

      <Modal title="Reparto quincenal LAFISE" open={lafiseOpen} onOpenChange={setLafiseOpen}>
        <div className="flex flex-col gap-4 p-5">
          <p className="text-sm text-muted">Solo cuenta lo que marques como pagado en el rubro «Cajita de ahorros LAFISE»: hasta C$1,500 por quincena a la Cajita y el resto a la cuenta de ahorros. No mueve dinero en el banco.</p>
          <label className="text-sm">
            Quincena del primer reparto
            <select aria-label="Quincena del primer reparto" className="field mt-1 w-full p-2" value={lafisePeriod} onChange={event => {
              setLafisePeriod(event.target.value);
              setLafiseError(false);
            }}>
              {sources.map(p => <option key={p.id} value={p.id}>{p.start} a {p.end}{p === period ? " (actual)" : ""}</option>)}
            </select>
          </label>
          <label className="text-sm">
            Cajita de ahorros
            <select aria-label="Cajita de ahorros" className="field mt-1 w-full p-2" value={lafiseBox} onChange={event => {
              setLafiseBox(event.target.value);
              setLafiseError(false);
            }}>
              <option value="">Seleccioná la Cajita</option>
              {goals.filter(g => g.id !== lafiseAccount).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <label className="text-sm">
            Cuenta para el excedente
            <select aria-label="Cuenta para el excedente" className="field mt-1 w-full p-2" value={lafiseAccount} onChange={event => {
              setLafiseAccount(event.target.value);
              setLafiseError(false);
            }}>
              <option value="">Seleccioná la cuenta de ahorros</option>
              {goals.filter(g => g.id !== lafiseBox).map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          {preview && (
            <div className="rounded bg-surface-2 p-3 text-sm">
              <p>Cajita: +<MoneyAmount value={preview.toBox} /></p>
              <p>Cuenta de ahorros: +<MoneyAmount value={preview.toAccount} /></p>
              <p className="mt-2">Total acumulado sin cambios: <MoneyAmount value={totalAhorrado} /></p>
            </div>
          )}
          {lafiseError && <p role="alert" className="text-sm text-bad">No se pudo guardar el reparto. Revisá las cuentas y el rubro.</p>}
          <Button disabled={!lafiseBox || !lafiseAccount || lafiseBox === lafiseAccount || !preview} onClick={() => {
            if (source && enableLafiseSavings(source.id, lafiseBox, lafiseAccount)) {
              setLafiseOpen(false);
              playFeedback("confirm");
            } else {
              setLafiseError(true);
            }
          }}>Confirmar reparto</Button>
        </div>
      </Modal>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="font-display text-2xl">Tus Cuentas de Ahorro</h2>
        <Button aria-haspopup="dialog" variant="ghost" onClick={() => setNewAccountOpen(true)} className="text-gold bg-surface-2 px-3">
          <Plus className="size-4" /> Nueva
        </Button>
      </div>

      {goals.length === 0 ? (
        <p className="card text-sm text-muted p-6">
          Tu próximo paso empieza aquí. Agrega una cuenta, como Cajita LAFISE o BAC, para seguir tus ahorros.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          {goals.map((account) => (
            <div key={account.id} className="card p-5">
              <div className="flex justify-between items-start gap-3 mb-3">
                <h3 className="min-w-0 break-words font-medium text-lg">{account.name}</h3>
                <button aria-label={`Eliminar cuenta ${account.name}`} onClick={() => { removeGoal(account.id); playFeedback("undo"); }} className="shrink-0 text-bad min-h-11 min-w-11 grid place-items-center">
                  <Trash2 className="size-5" />
                </button>
              </div>

              {(account.kind === "emergency" || account.target !== 999999) && <p className="text-sm text-muted">
                Avance de la meta · {goalProgress(account.saved, account.target)}% de <MoneyAmount value={account.target} />
              </p>}
              <div className="flex items-center gap-2">
                <label className="text-sm text-muted">Saldo actual:</label>
                <div className="min-w-0 flex-1">
                  <MoneyField
                    label={`Saldo de ${account.name}`}
                    value={account.saved}
                    commitOnBlur
                    onChange={(saved) => updateGoal(account.id, { saved })}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {unlinked > 0 && (
        <div className="card mt-4 p-4">
          <p className="mb-2 text-sm text-muted">Apartado sin cuenta vinculada: <MoneyAmount value={unlinked} /></p>
          <Button aria-haspopup="dialog" variant="ghost" onClick={() => {
            setRecoveryAmount(0);
            setRecoveryOpen(true);
          }}>Recuperar al disponible</Button>
        </div>
      )}
      <Modal title="Recuperar al disponible" open={recoveryOpen} onOpenChange={setRecoveryOpen}>
        <div className="flex flex-col gap-4 p-5">
          <p className="text-sm text-muted">
            Ingresa el monto que ya quitaste de tus ahorros. Puedes recuperar hasta <MoneyAmount value={unlinked} />.
          </p>
          <MoneyField label="Monto a recuperar" value={recoveryAmount} onChange={setRecoveryAmount} />
          <Button disabled={recoveryAmount <= 0 || recoveryAmount > unlinked} onClick={() => {
            if (recoverUnlinkedSavings(recoveryAmount)) {
              setRecoveryOpen(false);
              playFeedback("confirm");
            }
          }}>Devolver al disponible</Button>
        </div>
      </Modal>

      {/* Modal para nueva cuenta */}
      <Modal title="Nueva cuenta de ahorro" open={newAccountOpen} onOpenChange={setNewAccountOpen}>
        <div className="p-5 flex flex-col gap-4">

          <input
            type="text"
            placeholder="Ej. Cuenta BAC, Cajita LAFISE..."
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            className="w-full rounded bg-surface-2 p-3 text-sm outline-none"
          />
          <div>
            <label className="text-xs text-muted mb-1 block">Monto inicial (opcional)</label>
            <MoneyField label="Saldo inicial de la cuenta" value={accountAmount} onChange={setAccountAmount} />
          </div>
          <Button
            full
            disabled={!accountName.trim()}
            onClick={() => {
              // Usamos la estructura de metas, pero adaptada a cuentas
              addGoal({ name: accountName, target: 999999, saved: accountAmount, kind: "custom" });
              playFeedback("confirm");
              setNewAccountOpen(false);
              setAccountName("");
              setAccountAmount(0);
            }}
          >
            Crear Cuenta
          </Button>
        </div>
      </Modal>
    </div>
  );
}
