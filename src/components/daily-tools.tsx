import { readAmount, subtractMoney, quincenaCashPlan } from "@/lib/money";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CalendarDays, Pencil, Plus, Scale, Undo2 } from "lucide-react";
import { playFeedback } from "@/lib/feedback";
import { feedbackToast as toast } from "@/lib/feedback-toast";
import { Button, Modal, MoneyField } from "./ui";
import { BankAccess } from "./bank-access";
import { categoryPendingAmount, formatMoney, currentSundayReserve, periodFunds, periodSurplus, type MoneyLocation, type Period } from "@/lib/finance";
import { duplicateIds, balanceFlow, balanceComparison, expectedAtCheck, forecast, hasComparison, parseExpense, repeatedCharges, totalBalance, todayInManagua, type Balances, type Movement } from "@/lib/daily";
import { useFinance } from "@/lib/store";

const place = { account: "Cuenta", cash: "Efectivo" };
const shortDate = (date: string) => date.slice(8, 10) + "/" + date.slice(5, 7);
type Tool = "expense" | "check" | "calendar" | null;

function undo(periodId: string, id: string) {
  if (useFinance.getState().undoMovement(periodId, id)) toast.undo("Movimiento enviado a la papelera");
  else toast.info("El rubro cambió o la quincena cerró. Revisá su movimiento más reciente.");
}

function saved(periodId: string, m: Movement) {
  toast.success(m.name + " · " + formatMoney(m.amount), { duration: 7500,
    action: { label: "Deshacer", onClick: () => undo(periodId, m.id) } });
}

function LocationSwitch({ value, change }: { value: MoneyLocation; change: (value: MoneyLocation) => void }) {
  return <div className="daily-switch" role="group" aria-label="Origen del dinero">
    {(["account", "cash"] as const).map(key => <button type="button" key={key} aria-pressed={value === key} onClick={() => change(key)}>{place[key]}</button>)}
  </div>;
}

function QuickExpense({ period, close }: { period: Period; close: () => void }) {
  const today = todayInManagua();
  const expenseEnd = today < period.end ? today : period.end.slice(0, 10);
  const [text, setText] = useState("");
  const [location, setLocation] = useState<MoneyLocation>(period.movements?.at(-1)?.location ?? "account");
  const [chosenDate, setDate] = useState<string | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState("");
  const record = useFinance(s => s.recordExpense);
  const parsed = parseExpense(text);
  const target = period.categories.find(c => c.id === categoryId);
  const lastDate = target ? today : expenseEnd;
  const date = chosenDate ?? lastDate;
  const origin = target ? target.moneyLocation ?? "account" : location;
  const matches = parsed ? repeatedCharges(period.movements ?? [], parsed.name, parsed.amount, date) : [];
  const fingerprint = JSON.stringify([parsed, origin, date, categoryId, matches.map(m => m.id)]);
  const nextCharges = period.categories.filter(c => categoryPendingAmount(c) > 0);
  const recent = [...new Set((period.movements ?? []).filter(m => m.kind === "expense").slice(-8).reverse().map(m => m.amount + " " + m.name))].slice(0, 3);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!parsed) { setError("Escribí el monto y un concepto de hasta 40 caracteres."); playFeedback("warning"); return; }
    if (matches.length && confirm !== fingerprint) { setConfirm(fingerprint); playFeedback("warning"); return; }
    const result = record(period.id, { ...parsed, date, location: origin, categoryId }, confirm === fingerprint);
    if (result === "duplicate") { setConfirm(fingerprint); playFeedback("warning"); return; }
    if (result === "invalid") { setError("Revisá la fecha y que el gasto no supere el pendiente del rubro."); playFeedback("warning"); return; }
    saved(period.id, result); close();
  }
  return <form className="daily-form" onSubmit={submit}>
    <label>Monto y concepto<input autoFocus required maxLength={60} value={text} onChange={e => { setText(e.target.value); setError(""); }} placeholder="80 almuerzo" /></label>
    {recent.length > 0 && <div className="flex flex-wrap gap-2">{recent.map(v => <button type="button" className="daily-chip" key={v} onClick={() => setText(v)}>{v}</button>)}</div>}
    {target ? <p>Se aplicará al rubro desde {place[origin].toLowerCase()}.</p> : <LocationSwitch value={location} change={setLocation} />}
    <details><summary>Fecha y rubro</summary><div className="daily-form mt-3">
      <label>Fecha del gasto<input type="date" min={period.start.slice(0, 10)} max={lastDate} required value={date} onChange={e => setDate(e.target.value)} /></label>
      <label>Aplicar a<select value={categoryId} onChange={e => setCategoryId(e.target.value)}><option value="">Gasto adicional</option>
        {nextCharges.map(c => <option key={c.id} value={c.id}>{c.name} · faltan {formatMoney(categoryPendingAmount(c))}</option>)}
      </select></label>
    </div></details>
    {matches.length > 0 && <p role="status" className="daily-note">Posible cobro repetido. Ya figura {matches[0].name} por {formatMoney(matches[0].amount)} el {shortDate(date)} en {place[matches[0].location].toLowerCase()}. {confirm === fingerprint && "Confirmá solo si fue otro pago."}</p>}
    {parsed && !target && periodFunds(period) > 0 && parsed.amount > periodSurplus(period) && <p className="daily-note" role="status">
      Al registrar este gasto, te faltarían <strong>{formatMoney(subtractMoney(parsed.amount, periodSurplus(period)))}</strong> para cubrir la quincena.
    </p>}
    {error && <p role="alert" className="text-bad">{error}</p>}
    <Button type="submit">{matches.length && confirm === fingerprint ? "Registrar otro pago igual" : "Registrar gasto"}</Button>
  </form>;
}

function balanceDifference(delta: number) {
  return delta === 0 ? "Coincide" : (delta < 0 ? "Faltan " : "Sobran ") + formatMoney(Math.abs(delta));
}

function ComparisonResult({ expected, actual }: { expected: Balances; actual: Balances }) {
  const result = balanceComparison(expected, actual);
  return <div className="daily-note" aria-live="polite">
    <strong className={result.status === "balanced" ? "text-good" : undefined}>
      {result.status === "balanced" ? "Todo cuadra" : result.status === "offset"
        ? "El total cuadra, pero la distribución no" : "El total no cuadra"}
    </strong>
    <p>Total esperado: {formatMoney(totalBalance(expected))} · Total real: {formatMoney(totalBalance(actual))}</p>
    <p>Diferencia total: {result.total === 0 ? "C$0" : balanceDifference(result.total)}</p>
    <p>Efectivo · {balanceDifference(result.cash)}</p>
    <p>Cuenta · {balanceDifference(result.account)}</p>
    {result.status === "offset" && <p>Revisá si faltó registrar un retiro o depósito, o si un pago quedó en el lugar equivocado.</p>}
  </div>;
}

function Reconcile({ period }: { period: Period }) {
  const [cash, setCash] = useState("");
  const [account, setAccount] = useState("");
  const [edit, setEdit] = useState<"first" | "last" | undefined>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const cashField = useRef<HTMLInputElement>(null);
  const removeLastCheck = useFinance(s => s.removeLastCheck);
  const [guideOpen, setGuideOpen] = useState(false);
  const [reference, setReference] = useState<"plan" | "book">("plan");
  const checkBalances = useFinance(s => s.checkBalances);
  const c = readAmount(cash), a = readAmount(account, true);
  const record = period.reconciliation;
  const book = balanceFlow(period);
  const plan = quincenaCashPlan(period, currentSundayReserve(period));
  const cashDeficit = book.cash < 0;
  const lastExpected = record && hasComparison(record) ? expectedAtCheck(record) : undefined;
  const editedCheck = record && edit ? record[edit] : undefined;
  const expected = !edit ? (reference === "plan" ? plan.distribution : book)
    : record && editedCheck?.basis === "book" ? expectedAtCheck(record, editedCheck)
    : edit === "last" ? lastExpected : undefined;
  function clearForm() {
    setEdit(undefined); setCash(""); setAccount(""); setConfirmDelete(false);
  }
  function editCheck(which: "first" | "last") {
    if (!record) return;
    setConfirmDelete(false); setEdit(which);
    setCash(String(record[which].counted.cash)); setAccount(String(record[which].counted.account));
    cashField.current?.focus();
  }
  return <div className="daily-form">
    <div>
      <Button variant="quiet" aria-expanded={guideOpen} aria-controls="reconcile-guide" onClick={() => setGuideOpen(!guideOpen)}>
        {guideOpen ? "Ocultar guía" : "Cómo usar la conciliación"}
      </Button>
      <ol id="reconcile-guide" hidden={!guideOpen} className="mt-3 list-decimal space-y-2 pl-5 text-sm">
        <li><strong>Revisá tu reparto.</strong> Doracash se guía por los mismos rubros en efectivo y en cuenta de Mi quincena. No necesitás hacer un conteo inicial.</li>
        <li><strong>Revisá el cierre.</strong> El total al cierre descuenta lo que aún toca pagar o reservar esta quincena.</li>
        <li><strong>Compará al cierre.</strong> Ingresá el efectivo que contaste y el saldo que muestra el banco. Podés guardar la diferencia sin cambiar lo registrado.</li>
      </ol>
    </div>
    {!edit && <section className="daily-note" aria-label="Reparto y cierre de quincena">
      <h3>Reparto de tu quincena</h3>
      <p>Total esperado antes de pendientes: <strong>{formatMoney(plan.currentTotal)}</strong></p>
      <dl className="mt-2 grid grid-cols-2 gap-3">
        <div><dt className="text-sm text-muted">Tener en efectivo</dt><dd className="break-words font-semibold tabular-nums">{formatMoney(plan.distribution.cash)}</dd></div>
        <div><dt className="text-sm text-muted">Dejar en cuenta</dt><dd className="break-words font-semibold tabular-nums">{formatMoney(plan.distribution.account)}</dd></div>
      </dl>
      {plan.pending.account > 0 && <p>El monto en cuenta incluye {formatMoney(plan.pending.account)} para pagos y ahorros pendientes desde el banco.</p>}
      {plan.distribution.account < 0 && <p>El saldo registrado no alcanza para cubrir todo el efectivo previsto.</p>}
      <details className="mt-3"><summary>Ver de dónde sale el cierre</summary>
        <p>Ingreso recibido: {formatMoney(period.income)} · Saldo anterior: {formatMoney(period.openingBalance ?? 0)}</p>
        <p>Pagos y gastos ya registrados: −{formatMoney(plan.paid)}</p>
        <p>Ahorros ya apartados: −{formatMoney(period.setAside)}</p>
        <p>Pendiente en efectivo: −{formatMoney(plan.pending.cash)}</p>
        <p>Pendiente desde cuenta: −{formatMoney(plan.pending.account)}</p>
        {plan.sundayReserve > 0 && <p>Reserva de domingos: −{formatMoney(plan.sundayReserve)}</p>}
        {plan.deferred > 0 && <p>Sin incluir {formatMoney(plan.deferred)} que están pendientes para la otra quincena.</p>}
      </details>
      {plan.adjustment < 0 && <p>Faltante del conteo · −{formatMoney(-plan.adjustment)}</p>}
      <p className="mt-2"><strong>Total esperado al cierre: {formatMoney(plan.availableAtClose)}</strong></p>
      {plan.availableAtClose < 0 && <p>Te faltarían {formatMoney(-plan.availableAtClose)} para completar el plan.</p>}
      <p>Estimado si completás los pagos y ahorros previstos en esta quincena.</p>
    </section>}
    <section className="daily-note" aria-label="Referencia de la comparación">
      <h3>¿Con qué comparar?</h3>
      {!edit && <div className="daily-switch mb-2" role="group" aria-label="Comparar con">
        <button type="button" aria-pressed={reference === "plan"} onClick={() => setReference("plan")}>Reparto previsto</button>
        <button type="button" aria-pressed={reference === "book"} onClick={() => setReference("book")}>Movimientos registrados</button>
      </div>}
      <p>{edit ? "Se conserva la referencia guardada en ese conteo." : reference === "plan"
        ? "Compara con lo previsto para efectivo y cuenta, antes de pagar lo que aún tenés pendiente."
        : "Compara con el saldo de hoy según tus ingresos, pagos, ahorros apartados y traslados registrados."}</p>
      {!edit && reference === "book" && cashDeficit && <p className="mt-2">Hay {formatMoney(-book.cash)} más en salidas de efectivo que en efectivo registrado. Revisá los movimientos de la quincena.</p>}
    </section>
    <h3>{edit ? "Corregir montos reales" : "Comparar con lo que tenés"}</h3>
    <p>{edit && editedCheck ? `Conteo del ${shortDate(editedCheck.date)}.` : "Ingresá lo que contaste en efectivo y lo que muestra tu banco. El último conteo reduce tu disponible si falta dinero. Los sobrantes no se suman al presupuesto."}</p>
    <BankAccess />
    <form className="daily-form" onSubmit={e => { e.preventDefault(); if (c !== null && a !== null && checkBalances(period.id, { cash: c, account: a }, edit, reference)) {
      clearForm(); toast.success(edit ? "Conteo corregido" : "Comparación guardada");
    } }}>
      {(["cash", "account"] as const).map(k => {
        const value = k === "cash" ? c : a;
        return <label key={k}>{k === "cash" ? "Efectivo contado" : "Saldo que muestra tu banco"}
          <input ref={k === "cash" ? cashField : undefined} inputMode="decimal" placeholder="C$ 0.00" required value={k === "cash" ? cash : account} onChange={e => (k === "cash" ? setCash : setAccount)(e.target.value)} />
          {(k === "cash" ? cash : account).trim() && value === null && <small role="alert">Revisá el monto. Por ejemplo, 1,915.50.</small>}
          {expected && <small>{(k === "cash" ? "Efectivo esperado " : "En cuenta se esperan ") + formatMoney(expected[k]) +
              (value !== null ? " · " + balanceDifference(subtractMoney(value, expected[k])) : "")}</small>}
        </label>;
      })}
      {expected && a !== null && c !== null && <ComparisonResult expected={expected} actual={{ cash: c, account: a }} />}
      <Button type="submit" disabled={a === null || c === null}>{edit ? "Guardar corrección" : "Guardar comparación"}</Button>
      {edit && <Button variant="ghost" onClick={clearForm}>Cancelar edición</Button>}
    </form>
    {record && <div className="daily-note"><strong>{lastExpected ? "Última comparación" : "Conteo anterior"} · {shortDate(record.last.date)}</strong>
      <p>Efectivo real: {formatMoney(record.last.counted.cash)} · Cuenta real: {formatMoney(record.last.counted.account)}</p>
      {lastExpected && <><p>{record.last.planExpected ? "Comparado con el reparto previsto." : "Comparado con los movimientos registrados."}</p>
        <ComparisonResult expected={lastExpected} actual={record.last.counted} /></>}
      {!edit && <div className="mt-2 flex flex-wrap gap-1">
        <Button variant="quiet" onClick={() => editCheck("last")}>Corregir conteo</Button>
        {!record.first.basis && hasComparison(record) && <Button variant="ghost" onClick={() => editCheck("first")}>Corregir conteo inicial anterior</Button>}
        <Button variant="ghost" onClick={() => setConfirmDelete(true)}>Borrar conteo</Button>
      </div>}
      {confirmDelete && <div className="mt-3"><p>¿Borrar el último conteo guardado?</p>
        <div className="flex flex-wrap gap-2"><Button variant="quiet" onClick={() => {
          if (removeLastCheck(period.id)) { clearForm(); toast.undo("Conteo borrado"); }
        }}>Sí, borrar conteo</Button><Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancelar</Button></div></div>}
    </div>}


  </div>;
}

function Calendar({ period }: { period: Period }) {
  const today = todayInManagua();
  const { dueThrough, rows, undated } = forecast(period, today);
  const setPayday = useFinance(s => s.setPayday);
  return <div className="daily-form">
    {period.income <= 0 && <details><summary>Fecha prevista de pago</summary>
      <label>Revisar vencimientos hasta<input type="date" value={dueThrough} onChange={e => { if (e.target.value) setPayday(period.id, e.target.value); }} /></label>
    </details>}
    <h3>Vencimientos hasta el {shortDate(dueThrough)}</h3>
    {rows.length === 0 && <p>Sin pagos pendientes con fecha hasta ese día.</p>}
    {rows.map(row => <div className="daily-row" key={row.id}><div><strong>{row.name}</strong><small>{shortDate(row.date)} · {row.date < today ? "Vencido" : row.date === today ? "Hoy" : "Pendiente"}</small></div>
      <div className="text-right"><strong>{formatMoney(row.amount)}</strong><small className={row.balance < 0 ? "text-bad" : ""}>Al pagar: {formatMoney(row.balance)}</small></div></div>)}
    {undated > 0 && <p>Además tenés {formatMoney(undated)} pendientes sin fecha.</p>}
    <p>El saldo proyectado toma en cuenta el último conteo, los movimientos posteriores y los pagos con fecha que no aplazaste.</p>
  </div>;
}

function MovementEditor({ period, movement, close }: { period: Period; movement: Movement; close: () => void }) {
  const [name, setName] = useState(movement.name);
  const [amount, setAmount] = useState(Math.abs(movement.amount));
  const [location, setLocation] = useState(movement.location);
  const [date, setDate] = useState(movement.date);
  const [error, setError] = useState("");
  const edit = useFinance(s => s.editMovement);
  return <form className="daily-form" onSubmit={e => {
    e.preventDefault();
    const message = edit(period.id, movement, { name, amount: amount * Math.sign(movement.amount), date, location });
    if (message) { setError(message); return; }
    toast.success("Movimiento actualizado"); close();
  }}>
    <label>Concepto<input required maxLength={40} value={name} onChange={e => setName(e.target.value)} /></label>
    <div>Monto del movimiento<MoneyField value={amount} onChange={setAmount} label="Monto del movimiento" /></div>
    {movement.kind === "transfer" && <div><p>¿Desde dónde salió el dinero?</p>
      <LocationSwitch value={location} change={next => {
        setLocation(next); setError("");
        if (name === "Retiro de efectivo" || name === "Depósito a cuenta") setName(next === "account" ? "Retiro de efectivo" : "Depósito a cuenta");
      }} />
      <p>{location === "account" ? "Retiro de cuenta a efectivo." : "Depósito de efectivo a cuenta."}</p>
    </div>}
    <label>Fecha del movimiento<input type="date" required value={date} onChange={e => setDate(e.target.value)} /></label>
    {error && <p role="alert">{error}</p>}
    <Button type="submit" disabled={!amount || !name.trim()}>Guardar cambios</Button>
  </form>;
}

export function DailyTools({ period }: { period: Period }) {
  const [tool, setTool] = useState<Tool>(null);
  const [showAll, setShowAll] = useState(false);
  const [onlyMatches, setOnlyMatches] = useState(false);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [query, setQuery] = useState("");
  const restore = useFinance(s => s.restoreMovement);
  const entries = period.movements;
  const future = period.start.slice(0, 10) > todayInManagua();
  const recent = useMemo(() => [...(entries ?? [])].reverse(), [entries]);
  const matches = useMemo(() => duplicateIds(entries ?? []), [entries]);
  const search = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const filtered = recent.filter(m => (!onlyMatches || !matches.size || matches.has(m.id)) &&
    search([m.name, m.date, shortDate(m.date), place[m.location], m.amount].join(" ")).includes(search(query.trim())));
  return <section className="daily-tools card" aria-labelledby="daily-tools-title">
    <header className="tools-heading">
      <p className="page-eyebrow">Día a día</p>
      <h2 id="daily-tools-title">Movimientos y pagos</h2>
    </header>
    <div className="daily-actions daily-actions-main">
      <Button disabled={future} title={future ? "Disponible al comenzar esta quincena" : undefined} aria-haspopup="dialog" onClick={() => setTool("expense")}><Plus className="size-4" /> Gasto rápido</Button>
      <Button variant="quiet" aria-haspopup="dialog" onClick={() => setTool("check")}><Scale className="size-4" /> Conciliar</Button>
      <Button variant="quiet" aria-haspopup="dialog" onClick={() => setTool("calendar")}><CalendarDays className="size-4" /> Calendario</Button>
    </div>
    {recent.length > 0 && <details className="mt-3"><summary>Movimientos de la quincena ({recent.length})</summary>
      <label className="daily-form mb-2">Buscar movimiento<input type="search" value={query} placeholder="Concepto, fecha o monto" onChange={e => setQuery(e.target.value)} /></label>
      {!filtered.length && <p className="text-sm text-muted">Ningún movimiento coincide.</p>}
      {matches.size > 0 && <Button variant="quiet" className="mb-2" aria-pressed={onlyMatches} onClick={() => setOnlyMatches(!onlyMatches)}>{onlyMatches ? "Mostrar todos los movimientos" : "Revisar posibles repetidos (" + matches.size + ")"}</Button>}
      {(showAll ? filtered : filtered.slice(0, 5)).map(m => <div className="daily-row" key={m.id}>
        <div><strong>{m.name}</strong><small>{shortDate(m.date)} · {place[m.location]}{m.kind === "transfer" ? " → " + place[m.location === "cash" ? "account" : "cash"] : ""}{matches.has(m.id) && " · Posible repetido"}</small></div>
        <span className={m.kind === "transfer" ? "" : m.amount >= 0 ? "text-bad" : "text-good"}>{formatMoney(m.kind === "transfer" ? m.amount : -m.amount)}</span>
        <button type="button" className="daily-undo" aria-label={"Editar movimiento " + m.name} onClick={() => setEditing(m)}><Pencil className="size-4" /></button>
        <button type="button" className="daily-undo" aria-label={"Deshacer " + m.name} onClick={() => undo(period.id, m.id)}><Undo2 className="size-4" /></button>
      </div>)}
      {filtered.length > 5 && <Button variant="ghost" onClick={() => setShowAll(!showAll)}>{showAll ? "Ver menos" : "Ver todos"}</Button>}
    </details>}
    {Boolean(period.trash?.length) && <details className="mt-2"><summary>Papelera de movimientos ({period.trash!.length})</summary>
      {[...period.trash!].reverse().map(({ movement: m, note }) => <div className="daily-row flex-wrap" key={m.id}>
        <div><strong>{m.name}</strong><small>{shortDate(m.date)} · {formatMoney(m.amount)} · {place[m.location]}</small>
        {note && <small>{note}</small>}</div>
        <Button variant="quiet" onClick={() => {
          if (restore(period.id, m.id)) toast.success("Movimiento restaurado");
          else if (m.kind === "transfer") toast.info("El saldo de origen no alcanza para restaurar este traslado.");
          else toast.info("Revisá los abonos de este rubro. Restaurá primero el abono anterior y comprobá el monto del rubro.");
        }}>Restaurar</Button></div>)}
    </details>}
    <Modal open={editing !== null} onOpenChange={open => { if (!open) setEditing(null); }} title="Editar movimiento">
      {editing && <MovementEditor key={editing.id} movement={editing} period={period} close={() => setEditing(null)} />}
    </Modal>
    <Modal open={tool !== null} onOpenChange={open => { if (!open) setTool(null); }} title={tool === "expense" ? "Gasto rápido" : tool === "check" ? "Conciliar saldos" : "Calendario de la quincena"}>
      {tool === "expense" ? <QuickExpense period={period} close={() => setTool(null)} /> : tool === "check" ? <Reconcile period={period} /> : tool === "calendar" ? <Calendar period={period} /> : null}
    </Modal>
  </section>;
}
