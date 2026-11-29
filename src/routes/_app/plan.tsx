import { addMoney, multiplyMoney, percent } from "@/lib/money";
import { MoneyAmount } from "@/components/ui";
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shell";
import {
  buildInsights,
  monthExpenseEstimate,
  openPeriod,
  periodExpenses,
  periodFunds,
  periodSurplus,
  roleAmount,
  currentSundayReserve,
} from "@/lib/finance";
import { useFinance } from "@/lib/store";

export const Route = createFileRoute("/_app/plan")({
  component: PlanPage,
});

function PlanPage() {
  const periods = useFinance((state) => state.periods);
  const goals = useFinance((state) => state.goals);
  const period = openPeriod({ periods });
  const [cut, setCut] = useState(0);

  if (!period) {
    return (
      <div>
        <PageHeader title="Plan" lede="Abrí una quincena para ver el plan." />
      </div>
    );
  }

  const income = periodFunds(period);
  const expenses = periodExpenses(period);
  const surplus = periodSurplus(period);
  const needs = expenses;
  const reserve = currentSundayReserve(period);
  const save = addMoney(roleAmount(period, "life"), period.setAside);
  const pct = (amount: number) => percent(amount, income);
  const month = monthExpenseEstimate(period, periods);
  const insights = buildInsights(period, periods, goals);
  const maxCut = expenses;
  const appliedCut = Math.min(cut, maxCut);
  const imagined = addMoney(surplus, appliedCut);
  const imaginedRate = Math.round(percent(imagined, income));
  const yearAll = multiplyMoney(addMoney(save, Math.max(0, surplus)), 24);
  const yearPlan = multiplyMoney(save, 24);

  return (
    <div className="plan-page">
      <PageHeader
        title="Plan"
        lede="Una lectura simple de esta quincena, sin hoja de cálculo."
      />

      <div className="grid gap-3 sm:grid-cols-2">
        <article className="hero-card p-4">
          <p className="text-xs text-muted">Si el mes se parece</p>
          <p className="mt-2 font-display text-3xl tabular-nums"><MoneyAmount value={month} outflow /></p>
          <p className="mt-2 text-sm text-pretty text-muted">
            Gastos estimados del mes. Sirve de marca para el fondo de emergencia.
          </p>
        </article>
        <article className="card p-4">
          <p className="text-xs text-muted">En 24 quincenas</p>
          <p className="mt-2 font-display text-3xl tabular-nums text-good"><MoneyAmount value={yearAll} /></p>
          <p className="mt-2 text-sm text-pretty text-muted">
            {save > 0
              ? <>Si solo cumplís el plan de <MoneyAmount value={save} />, serían <MoneyAmount value={yearPlan} />.</>
              : "Si apartás todo el margen de esta quincena, cada pago."}
          </p>
        </article>
      </div>

      <section className="card mt-4 p-4">
        <h2 className="font-display text-2xl">Regla 50 / 30 / 20</h2>
        <p className="mt-1 text-sm text-pretty text-muted">
          Necesidades y compromisos cerca del 50%, día a día del 30%, ahorro del 20%. La marca vertical es la referencia.
        </p>
        {income <= 0 ? (
          <p className="mt-4 text-sm">Definí el ingreso para comparar.</p>
        ) : (
          <div className="mt-4 flex flex-col gap-4">
            <Meter label="Necesidades y compromisos" amount={needs} value={pct(needs)} target={50} />
            {reserve > 0 && <p>Reserva dominical · <MoneyAmount value={reserve} /></p>}
            <Meter label="Ahorro presupuestado" amount={save} value={pct(save)} target={20} good />
          </div>
        )}
      </section>

      <section className="card mt-4 p-4">
        <h2 className="font-display text-2xl">Si gastás menos</h2>
        <p className="mt-1 text-sm text-muted">
          Un recorte imaginario de <MoneyAmount value={appliedCut} />. No cambia tus rubros: solo muestra el margen.
        </p>
        <input
          type="range"
          className="range mt-2"
          min={0}
          max={Math.max(50, maxCut)}
          step={50}
          value={Math.min(cut, maxCut)}
          aria-label="Recorte imaginario de gastos"
          style={{ ["--p" as string]: `${maxCut > 0 ? (Math.min(cut, maxCut) / Math.max(50, maxCut)) * 100 : 0}%` }}
          onChange={(event) => setCut(Number(event.target.value))}
        />
        <p className="text-sm">
          Te quedarían <MoneyAmount value={imagined} /> · {imaginedRate}% de margen libre.
        </p>
      </section>

      <section className="mt-4 flex flex-col gap-3">
        {insights.map((insight) => (
          <article key={insight.title} className="card p-4">
            <p
              className={
                insight.tone === "good" ? "text-sm font-medium text-good" : insight.tone === "bad" ? "text-sm font-medium text-bad" : "text-sm font-medium text-gold"
              }
            >
              {insight.title}
            </p>
            <p className="mt-1 text-sm text-pretty text-muted">{insight.body}</p>
          </article>
        ))}
      </section>
    </div>
  );
}

function Meter({
  label,
  amount,
  value,
  target,
  good,
}: {
  label: string;
  amount: number;
  value: number;
  target: number;
  good?: boolean;
}) {
  const width = Math.max(0, Math.min(100, value));
  const over = !good && value > target + 3;
  return (
    <div className="plan-page">
      <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="tabular-nums text-muted">
          {Math.round(value)}% · <MoneyAmount value={amount} outflow={!good} />
        </span>
      </div>
      <div className="relative h-2 rounded-full bg-surface-2">
        <div
          className={over ? "h-full rounded-full bg-bad" : good ? "h-full rounded-full bg-good" : "h-full rounded-full bg-gold-fill"}
          style={{ width: `${width}%` }}
        />
        <span
          className="absolute top-[-3px] h-3.5 w-0.5 rounded-full bg-fg"
          style={{ left: `${target}%` }}
        />
      </div>
    </div>
  );
}
