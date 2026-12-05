import { ArrowUpRight, Landmark } from "lucide-react";
import { officialBanks } from "../lib/official-banks";

export function BankAccess() {
  return (
    <details className="card min-w-0 px-4 py-2">
      <summary className="cursor-pointer py-1.5 text-sm font-semibold">
        <Landmark aria-hidden="true" className="mr-2 inline size-4 text-gold" />
        Abrir banco
      </summary>
      <div className="space-y-3 border-t border-line pb-2 pt-3">
        <p className="text-sm text-muted">
          El banco se abre fuera de Doracash. Usá la pestaña bancaria que ya tenés abierta
          si querés continuar una sesión vigente. El banco decide cuándo se cierra.
        </p>
        <ul className="grid min-w-0 gap-2 sm:grid-cols-3">
          {officialBanks.map(({ name, href, instruction }) => (
            <li className="min-w-0" key={name}>
              <a
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm font-medium text-fg hover:opacity-80"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Abrir ${name} en otra pestaña`}
              >
                <span>{name}</span>
                <ArrowUpRight aria-hidden="true" className="size-4 shrink-0 text-gold" />
              </a>
              {instruction && <p className="mt-1 px-1 text-xs text-muted">{instruction}</p>}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted">
          Doracash no guarda claves ni consulta saldos del banco.
        </p>
      </div>
    </details>
  );
}
