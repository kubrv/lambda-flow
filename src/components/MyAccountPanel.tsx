import { useState } from "react";
import {
  PLAN_PRICE_BRL,
  changeOwnPassword,
  companyHasActivePlan,
  type Company,
  type Profile,
} from "../lib/auth";
import { formatMoneyBRL } from "../lib/labels";
import { MotoboyPrefsPanel } from "./MotoboyPrefsPanel";
import type { AppData } from "../lib/types";

type Props = {
  profile: Profile;
  company: Company | null;
  data?: AppData | null;
  onChangeData?: (next: AppData) => void;
  onRefreshCompany?: () => void;
  onOpenBilling?: () => void;
};

function planLabel(status: Company["planStatus"]): string {
  if (status === "active") return "Ativo";
  if (status === "trial") return "Trial";
  if (status === "expired") return "Expirado";
  return "Pendente";
}

function daysLeft(until: string | null): number | null {
  if (!until) return null;
  const ms = new Date(until).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.ceil(ms / (24 * 60 * 60 * 1000)));
}

export function MyAccountPanel({
  profile,
  company,
  data,
  onChangeData,
  onOpenBilling,
}: Props) {
  const isCompany = profile.role === "company";
  const active = companyHasActivePlan(company);
  const left = daysLeft(company?.planPaidUntil ?? null);
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);
  const [pwdErr, setPwdErr] = useState("");
  const [pwdMsg, setPwdMsg] = useState("");

  async function savePassword() {
    setPwdErr("");
    setPwdMsg("");
    if (newPwd.length < 6) {
      setPwdErr("A nova senha precisa ter ao menos 6 caracteres.");
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdErr("A confirmação não confere com a nova senha.");
      return;
    }
    setPwdBusy(true);
    try {
      await changeOwnPassword(currentPwd, newPwd);
      setCurrentPwd("");
      setNewPwd("");
      setConfirmPwd("");
      setPwdMsg("Senha atualizada.");
    } catch (e) {
      setPwdErr(e instanceof Error ? e.message : "Não foi possível alterar a senha.");
    } finally {
      setPwdBusy(false);
    }
  }

  return (
    <div className="account-shell">
      <section className="panel">
        <h2>Minha conta</h2>
        <p className="lede">
          Dados do seu acesso
          {company?.name ? ` · ${company.name}` : ""}.
        </p>

        <div className="meta-grid account-meta">
          <div className="meta-card">
            <label>Nome</label>
            <strong>{profile.fullName || "—"}</strong>
          </div>
          <div className="meta-card">
            <label>E-mail</label>
            <strong>{profile.email || "—"}</strong>
          </div>
          <div className="meta-card">
            <label>Tipo de acesso</label>
            <strong>{isCompany ? "Administrador da empresa" : "Motoboy"}</strong>
          </div>
          {profile.username ? (
            <div className="meta-card">
              <label>Usuário</label>
              <strong>{profile.username}</strong>
            </div>
          ) : null}
          {company ? (
            <div className="meta-card">
              <label>Empresa</label>
              <strong>{company.name}</strong>
            </div>
          ) : null}
        </div>
      </section>

      {isCompany && company ? (
        <section className="panel">
          <h2>Plano</h2>
          <div className="meta-grid account-meta">
            <div className="meta-card">
              <label>Status</label>
              <strong>
                {active ? "Ativo" : planLabel(company.planStatus)}
              </strong>
            </div>
            <div className="meta-card">
              <label>Valor mensal</label>
              <strong>
                {formatMoneyBRL(company.planPrice || PLAN_PRICE_BRL)}
              </strong>
            </div>
            <div className="meta-card">
              <label>Válido até</label>
              <strong>
                {company.planPaidUntil
                  ? new Date(company.planPaidUntil).toLocaleDateString("pt-BR")
                  : "—"}
              </strong>
            </div>
            <div className="meta-card">
              <label>Dias restantes</label>
              <strong>{left == null ? "—" : `${left} dia(s)`}</strong>
            </div>
          </div>
          {onOpenBilling ? (
            <div className="row-actions" style={{ marginTop: "0.85rem" }}>
              <button type="button" className="btn primary" onClick={onOpenBilling}>
                Gerenciar plano / pagamento
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="panel">
        <h2>Alterar senha</h2>
        <div className="form-grid">
          <div className="field">
            <label>Senha atual</label>
            <input
              type="password"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <div className="field">
            <label>Nova senha</label>
            <input
              type="password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div className="field">
            <label>Confirmar nova senha</label>
            <input
              type="password"
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={pwdBusy}
            onClick={() => void savePassword()}
          >
            {pwdBusy ? "Salvando…" : "Salvar senha"}
          </button>
          {pwdErr ? <div className="status err">{pwdErr}</div> : null}
          {pwdMsg ? <div className="status ok">{pwdMsg}</div> : null}
        </div>
      </section>

      {!isCompany && data && onChangeData ? (
        <MotoboyPrefsPanel
          data={data}
          motoboyId={profile.motoboyId}
          onChange={onChangeData}
          hidePassword
        />
      ) : null}
    </div>
  );
}
