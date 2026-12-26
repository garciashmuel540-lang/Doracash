import { addMoney, multiplyMoney, percent, subtractMoney } from "@/lib/money";
import { MoneyAmount } from "@/components/ui";
import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/shell";
import {
  buildInsights,
  monthExpenseEstimate,
  openPeriod,
  periodExpenses,
  periodSurplus,
  roleAmount,
  currentSundayReserve,
} from "@/lib/finance";
import { useFinance } from "@/lib/store";

const PROPOSED_SALARY = 5000;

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

  const expenses = periodExpenses(period);
  const surplus = periodSurplus(period);
  const needs = expenses;
  const reserve = currentSundayReserve(period);
  const save = addMoney(roleAmount(period, "life"), period.setAside);
  const totalDevengar = addMoney(expenses, addMoney(save, reserve));
  const proposedRemaining = subtractMoney(PROPOSED_SALARY, totalDevengar);
  const proposedExceeded = totalDevengar > PROPOSED_SALARY;
  const proposedPercent = Math.min(100, Math.max(0, Math.round(percent(totalDevengar, PROPOSED_SALARY))));
  const hasRealIncome = period.income > 0;
  const realSalarySurplus = hasRealIncome ? subtractMoney(period.income, totalDevengar) : 0;
  const pct = (amount: number) => percent(amount, PROPOSED_SALARY);
  const month = monthExpenseEstimate(period, periods);
  const insights = buildInsights(period, periods, goals);
  const maxCut = expenses;
  const appliedCut = Math.min(cut, maxCut);
  const imagined = addMoney(proposedRemaining, appliedCut);
  const imaginedRate = Math.round(percent(imagined, PROPOSED_SALARY));
  const yearAll = multiplyMoney(addMoney(save, Math.max(0, surplus)), 24);
  const yearPlan = multiplyMoney(save, 24);

  return (
    <div className="plan-page">
      <PageHeader
        title="Plan"
        lede="Una lectura simple de esta quincena, sin hoja de cálculo."
      />

      <section className="card mb-4 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <div>
            <p className="text-xs text-muted">Total a devengar</p>
            <p className={`mt-1 font-display text-3xl tabular-nums ${proposedExceeded ? "text-bad" : "text-good"}`}>
              <MoneyAmount value={totalDevengar} outflow={proposedExceeded} />
            </p>
          </div>
          <div className="text-right">
            <p className="text-xs text-muted">Límite propuesto</p>
            <p className="mt-1 font-display text-xl tabular-nums text-fg">
              <MoneyAmount value={PROPOSED_SALARY} />
            </p>
          </div>
        </div>
        <div
          className="budget-progress mt-3"
          role="progressbar"
          aria-label="Progreso sobre salario general propuesto de C$5,000"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={proposedPercent}
        >
          <span
            className={proposedExceeded ? "is-over-proposed" : undefined}
            style={{ width: `${proposedPercent}%` }}
          />
        </div>
        <p className="mt-1 text-xs text-muted tabular-nums">
          {proposedPercent}% usado de tu salario general propuesto de C$5,000
        </p>
        {proposedExceeded ? (
          <p className="mt-2 text-xs font-medium text-bad">
            Excedido por <MoneyAmount value={subtractMoney(totalDevengar, PROPOSED_SALARY)} outflow /> de tu límite propuesto de C$5,000
          </p>
        ) : (
          <p className="mt-2 text-xs font-medium text-good">
            <MoneyAmount value={proposedRemaining} /> libres de C$5,000
          </p>
        )}
        {hasRealIncome && realSalarySurplus > 0 && (
          <p className="mt-1 text-xs font-medium text-good">
            Te sobran <MoneyAmount value={realSalarySurplus} /> · Ahorralo
          </p>
        )}
      </section>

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
          Necesidades y compromisos cerca del 50%, día a día del 30%, ahorro del 20% sobre tu base de C$5,000. La marca vertical es la referencia.
        </p>
        <div className="mt-4 flex flex-col gap-4">
          <Meter label="Necesidades y compromisos" amount={needs} value={pct(needs)} target={50} />
          {reserve > 0 && <p>Reserva dominical · <span className="text-good"><MoneyAmount value={reserve} /></span></p>}
          <Meter label="Ahorro presupuestado" amount={save} value={pct(save)} target={20} good />
        </div>
      </section>

      <section className="card mt-4 p-4">
        <h2 className="font-display text-2xl">Si gastás menos</h2>
        <p className="mt-1 text-sm text-muted">
          Un recorte imaginario de <MoneyAmount value={appliedCut} />. No cambia tus rubros: solo muestra el margen sobre C$5,000.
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
          Te quedarían <span className={imagined < 0 ? "text-bad" : "text-good"}><MoneyAmount value={imagined} outflow={imagined < 0} /></span> · {imaginedRate}% de margen libre.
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
          {Math.round(value)}% · <span className={good ? "text-good" : "text-bad"}><MoneyAmount value={amount} outflow={!good} /></span>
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
