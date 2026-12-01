import { useState } from "react";
import {
  getStoredTheme,
  toggleTheme,
  type ThemeMode,
} from "../lib/theme";

function SunIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 14.5A8.5 8.5 0 0 1 9.5 3 7 7 0 1 0 21 14.5z" />
    </svg>
  );
}

type Props = {
  className?: string;
  labeled?: boolean;
};

export function ThemeToggle({ className = "", labeled = false }: Props) {
  const [theme, setTheme] = useState<ThemeMode>(() => getStoredTheme());
  const nextLabel = theme === "light" ? "Tema escuro" : "Tema claro";

  return (
    <button
      type="button"
      className={`theme-toggle ${className}`.trim()}
      onClick={() => setTheme((t) => toggleTheme(t))}
      aria-label={nextLabel}
      title={nextLabel}
    >
      <span className="theme-toggle-icon" aria-hidden="true">
        {theme === "light" ? <MoonIcon /> : <SunIcon />}
      </span>
      {labeled ? <span className="theme-toggle-label">{nextLabel}</span> : null}
    </button>
  );
}
