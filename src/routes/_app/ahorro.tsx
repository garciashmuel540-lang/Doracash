import { goalProgress, savingsTotals } from "@/lib/money";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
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

  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryAmount, setRecoveryAmount] = useState(0);
  const [newAccountOpen, setNewAccountOpen] = useState(false);
  const [accountName, setAccountName] = useState("");
  const [accountAmount, setAccountAmount] = useState(0);

  const period = periods.find((p) => p.status === "open");

  const unlinked = period ? unlinkedSavings(period) : 0;

  const { accounts: inAccounts, rubros: savingsInPeriod, unlinked: unlinkedTotal, total: totalAhorrado } = savingsTotals(periods, goals);

  return (
    <div className="savings-page">
      <PageHeader
        title="Ahorro"
        lede="Aquí guardas el dinero que no vas a gastar."
      />

      <section className="hero-card p-5 mb-8">
        <p className="text-xs text-muted">Ahorro Total Acumulado</p>
        <p className="mt-1 font-display text-5xl leading-none tabular-nums text-good"><MoneyAmount value={totalAhorrado} /></p>

        <div className="mt-4 flex flex-col gap-1 text-sm border-t border-line pt-3">
          <p className="flex justify-between">
            <span className="text-muted">En cuentas de ahorro:</span>
            <span className="font-medium"><MoneyAmount value={inAccounts} /></span>
          </p>
          {unlinkedTotal > 0 && <p className="flex justify-between"><span>Apartado sin cuenta vinculada:</span><MoneyAmount value={unlinkedTotal} /></p>}
          {savingsInPeriod > 0 && (
            <p className="flex justify-between text-good">
              <span>Abonos realizados en rubros de ahorro:</span>
              <span className="font-medium"><MoneyAmount value={savingsInPeriod} /></span>
            </p>
          )}
        </div>
      </section>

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
