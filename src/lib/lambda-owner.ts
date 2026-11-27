/** Contas do dono Lambda — únicos que veem o easter egg de aniversário. */
const OWNER_EMAILS = new Set([
  "geral@lambdadentallab.com",
  "geral@lambdaddentallab.com",
  "lambdadentallab@outlook.com",
]);

export function isLambdaOwnerEmail(email?: string | null) {
  const e = (email || "").trim().toLowerCase();
  if (!e) return false;
  if (OWNER_EMAILS.has(e)) return true;
  // domínio / variações de digitação do lab
  return (
    e.includes("lambdadentallab") ||
    e.includes("lambdaddentallab") ||
    e.includes("lambdadental")
  );
}
