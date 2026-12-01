import { BrandLogo } from "./BrandLogo";
import { ThemeToggle } from "./ThemeToggle";

type AppView = "home" | "account" | "master";

type Props = {
  subtitle?: string;
  companyName?: string | null;
  onSignOut?: () => void;
  onOpenHome?: () => void;
  onOpenAccount?: () => void;
  onOpenMaster?: () => void;
  showMasterLink?: boolean;
  showHomeLink?: boolean;
  view?: AppView;
  role?: "company" | "motoboy";
};

export function Header({
  subtitle = "Rotas · Waze & Maps",
  companyName,
  onSignOut,
  onOpenHome,
  onOpenAccount,
  onOpenMaster,
  showMasterLink,
  showHomeLink = true,
  view = "home",
  role = "company",
}: Props) {
  const homeLabel = role === "company" ? "Painel" : "Rotas";

  return (
    <header className="site-header">
      <button
        type="button"
        className="logo-hit"
        aria-label="Rotaz"
        onClick={onOpenHome}
      >
        <BrandLogo
          height={40}
          companyName={companyName || undefined}
          tagline={subtitle || undefined}
        />
      </button>

      <nav className="header-actions" aria-label="Navegação da conta">
        {showHomeLink ? (
          <button
            type="button"
            className={view === "home" ? "is-active" : undefined}
            onClick={onOpenHome}
          >
            {homeLabel}
          </button>
        ) : null}

        <button
          type="button"
          className={view === "account" ? "is-active" : undefined}
          onClick={onOpenAccount}
        >
          Minha conta
        </button>

        {showMasterLink ? (
          <button
            type="button"
            className={view === "master" ? "is-active" : undefined}
            onClick={onOpenMaster}
          >
            Master
          </button>
        ) : null}

        <ThemeToggle />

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
