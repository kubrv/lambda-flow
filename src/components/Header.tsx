import { useState } from "react";
import { BrandLogo } from "./BrandLogo";
import {
  getStoredTheme,
  toggleTheme,
  type ThemeMode,
} from "../lib/theme";

type Props = {
  title?: string;
  subtitle?: string;
  companyName?: string | null;
  onSignOut?: () => void;
  onOpenAdmin?: () => void;
  onOpenPublic?: () => void;
  onOpenProfile?: () => void;
  showAdminLink?: boolean;
  showProfileLink?: boolean;
  showMasterLink?: boolean;
  onOpenMaster?: () => void;
  view?: "public" | "admin" | "profile" | "master";
};

export function Header({
  subtitle = "Rotas · Waze & Maps",
  companyName,
  onSignOut,
  onOpenAdmin,
  onOpenPublic,
  onOpenProfile,
  onOpenMaster,
  showAdminLink,
  showProfileLink,
  showMasterLink,
  view = "public",
}: Props) {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());

  return (
    <header className="site-header">
      <div className="logo-hit" aria-label="Rotaz">
        <BrandLogo
          height={40}
          companyName={companyName || undefined}
          tagline={subtitle || undefined}
        />
      </div>

      <nav className="header-actions" aria-label="Navegação da conta">
        {showAdminLink ? (
          <>
            <button
              type="button"
              className={view === "public" ? "is-active" : undefined}
              onClick={onOpenPublic}
            >
              Rotas
            </button>
            <button
              type="button"
              className={view === "admin" ? "is-active" : undefined}
              onClick={onOpenAdmin}
            >
              Admin
            </button>
          </>
        ) : null}

        {showProfileLink ? (
          <>
            <button
              type="button"
              className={view === "public" ? "is-active" : undefined}
              onClick={onOpenPublic}
            >
              Rotas
            </button>
            <button
              type="button"
              className={view === "profile" ? "is-active" : undefined}
              onClick={onOpenProfile}
            >
              Perfil
            </button>
          </>
        ) : null}

        {showMasterLink ? (
          <button
            type="button"
            className={view === "master" ? "is-active" : undefined}
            onClick={onOpenMaster}
          >
            Master
          </button>
        ) : null}

        <button
          type="button"
          className="header-theme"
          onClick={() => setTheme((t) => toggleTheme(t))}
          aria-label={
            theme === "light" ? "Ativar tema escuro" : "Ativar tema claro"
          }
          title={theme === "light" ? "Tema escuro" : "Tema claro"}
        >
          {theme === "light" ? "Escuro" : "Claro"}
        </button>

        {onSignOut ? (
          <button
            type="button"
            className="header-logout"
            onClick={onSignOut}
            aria-label="Sair"
          >
            Sair
          </button>
        ) : null}
      </nav>
    </header>
  );
}
