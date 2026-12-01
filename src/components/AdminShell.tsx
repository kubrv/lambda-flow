import { MonthCalendar } from "./MonthCalendar";
import { AddressesAdmin } from "./admin/AddressesAdmin";
import { FinanceAdmin } from "./admin/FinanceAdmin";
import { MotoboysAdmin } from "./admin/MotoboysAdmin";
import { RouteEditor } from "./admin/RouteEditor";
import { ValuesAdmin } from "./admin/ValuesAdmin";
import { BillingScreen } from "./billing/BillingScreen";
import type { Company } from "../lib/auth";
import type { AppData } from "../lib/types";

export type AdminTab =
  | "rotas"
  | "enderecos"
  | "motoboys"
  | "valores"
  | "financeiro"
  | "plano";

type Props = {
  data: AppData;
  date: string;
  year: number;
  monthIndex: number;
  tab: AdminTab;
  company: Company | null;
  onTabChange: (tab: AdminTab) => void;
  onChange: (next: AppData) => void;
  onSelectDate: (date: string) => void;
  onMonthChange: (year: number, monthIndex: number) => void;
  onRefreshCompany: () => void;
};

const TABS: { id: AdminTab; label: string }[] = [
  { id: "rotas", label: "Rotas" },
  { id: "enderecos", label: "Endereços" },
  { id: "motoboys", label: "Motoboys" },
  { id: "valores", label: "Padrões" },
  { id: "financeiro", label: "Financeiro" },
  { id: "plano", label: "Plano" },
];

export function AdminShell({
  data,
  date,
  year,
  monthIndex,
  tab,
  company,
  onTabChange,
  onChange,
  onSelectDate,
  onMonthChange,
  onRefreshCompany,
}: Props) {
  return (
    <div className="admin-shell">
      <div className="admin-shell-head">
        <div>
          <h1>{company?.name || "Empresa"}</h1>
          <p className="lede" style={{ margin: 0 }}>
            Rotas, endereços, motoboys e financeiro no mesmo painel.
          </p>
        </div>
      </div>

      <nav className="admin-tabs" aria-label="Seções do painel">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`admin-tab${tab === t.id ? " active" : ""}`}
            onClick={() => onTabChange(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "rotas" ? (
        <div className="admin-rotas-layout">
          <label className="notes-field retiradas-draft-field retiradas-draft-above-cal">
            <span>Rascunho de retiradas</span>
            <textarea
              className="notes-input"
              rows={3}
              value={data.retiradasDraft || ""}
              onChange={(e) => {
                onChange({
                  ...data,
                  retiradasDraft: e.target.value,
                });
              }}
              placeholder="Anote aqui o que ainda falta retirar (clínicas, OS, caixas…). Rascunho geral da empresa — não é por dia."
            />
          </label>
          <MonthCalendar
            year={year}
            monthIndex={monthIndex}
            selectedDate={date}
            data={data}
            onMonthChange={onMonthChange}
            onSelectDate={onSelectDate}
          />
          <RouteEditor
            data={data}
            date={date}
            year={year}
            monthIndex={monthIndex}
            onChange={onChange}
            actorName={company?.name || "Admin"}
          />
        </div>
      ) : null}

      {tab === "enderecos" ? (
        <AddressesAdmin data={data} onChange={onChange} />
      ) : null}
      {tab === "motoboys" && company ? (
        <MotoboysAdmin data={data} companyId={company.id} onChange={onChange} />
      ) : null}
      {tab === "valores" ? (
        <ValuesAdmin data={data} onChange={onChange} />
      ) : null}
      {tab === "financeiro" ? (
        <FinanceAdmin data={data} onChange={onChange} />
      ) : null}
      {tab === "plano" && company ? (
        <BillingScreen company={company} onRefresh={onRefreshCompany} />
      ) : null}
    </div>
  );
}
