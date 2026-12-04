export type Weekday =
  | "seg"
  | "ter"
  | "qua"
  | "qui"
  | "sex"
  | "sab"
  | "dom";

export const WEEKDAYS: { id: Weekday; label: string; short: string }[] = [
  { id: "seg", label: "Segunda-feira", short: "Seg" },
  { id: "ter", label: "Terça-feira", short: "Ter" },
  { id: "qua", label: "Quarta-feira", short: "Qua" },
  { id: "qui", label: "Quinta-feira", short: "Qui" },
  { id: "sex", label: "Sexta-feira", short: "Sex" },
  { id: "sab", label: "Sábado", short: "Sáb" },
  { id: "dom", label: "Domingo", short: "Dom" },
];

import type { PayDayPreference, PayMethod } from "./payPrefs";

export type Motoboy = {
  id: string;
  name: string;
  phone?: string;
  /** Empresa / frota do motoboy. */
  company?: string;
  /** Valor por km deste motoboy (não é global). */
  pricePerKm?: number;
  /** Conta de acesso (admin preenche; senha só no 1º acesso do boy). */
  email?: string;
  username?: string;
  userId?: string;
  passwordSet?: boolean;
  /** Preferência de quando receber (padrão: fim da rota). */
  payDayPreference?: PayDayPreference;
  /** Preferência de forma de pagamento. */
  payMethodPreference?: PayMethod;
  pixKey?: string;
};

export type { HoursPeriod } from "./hours";
import type { HoursPeriod } from "./hours";

export type SavedAddress = {
  id: string;
  label: string;
  address: string;
  /** Ex.: sala, andar, portão — ajuda o motoboy a achar. */
  complement?: string;
  /** WhatsApp do destino (dentista) — aviso de entrega. */
  whatsapp?: string;
  /** Horários de funcionamento (padrão 9–12 e 13–17). */
  hours?: HoursPeriod[];
  lat: number | null;
  lng: number | null;
  /** false = inativo (escondido na rota; reativável na busca). */
  active?: boolean;
  createdAt?: string;
};

export type StopKind = "entrega" | "retirada";

export type StopKindFlags = {
  entrega: boolean;
  retirada: boolean;
};

/** Corrida de Uber vinculada ao dia (custo fixo + tipo). */
export type UberTrip = {
  id: string;
  amount: number;
  kinds: StopKind[];
  notes?: string;
};

/** Resultado da visita do boy neste endereço. */
export type StopVisitOutcome =
  | "ok"
  | "destinatario_ausente"
  | "consultorio_fechado";

export type Stop = {
  id: string;
  addressId?: string | null;
  address: string;
  label?: string;
  kind?: StopKind;
  kinds?: StopKind[];
  /** @deprecated use notesEntrega / notesRetirada */
  notes?: string;
  notesEntrega?: string;
  notesRetirada?: string;
  /** Quantidade de caixas a serem entregues neste endereço. */
  boxes?: number;
  /** WhatsApp do destino (copiado do cadastro na montagem da rota). */
  whatsapp?: string;
  /** ok = entregue/retirado; ausente / consultório fechado. */
  visitOutcome?: StopVisitOutcome | null;
  complement?: string;
  hours?: HoursPeriod[];
  lat: number | null;
  lng: number | null;
  /** true = manda de Uber (fora da rota do boy / PDF). */
  viaUber?: boolean;
  /** Valor da corrida Uber neste endereço. */
  uberAmount?: number;
};

/** Normaliza observações legadas (notes único) para os dois campos. */
export function resolveStopNotes(stop: {
  notes?: string | null;
  notesEntrega?: string | null;
  notesRetirada?: string | null;
}): { entrega: string; retirada: string } {
  const entrega = (stop.notesEntrega || "").trim();
  const retirada = (stop.notesRetirada || "").trim();
  if (entrega || retirada) return { entrega, retirada };
  const legacy = (stop.notes || "").trim();
  return { entrega: legacy, retirada: "" };
}

export function resolveStopKinds(stop: {
  kind?: string | null;
  kinds?: StopKind[] | null;
}): StopKind[] {
  const fromArr = (stop.kinds || []).filter(
    (k): k is StopKind => k === "entrega" || k === "retirada",
  );
  if (fromArr.length) return [...new Set(fromArr)];
  const raw = (stop.kind || "").toLowerCase();
  if (raw.includes("entrega") && raw.includes("retirada")) {
    return ["entrega", "retirada"];
  }
  if (raw === "retirada") return ["retirada"];
  return ["entrega"];
}

export function stopKindsToFlags(kinds: StopKind[]): StopKindFlags {
  return {
    entrega: kinds.includes("entrega"),
    retirada: kinds.includes("retirada"),
  };
}

export function flagsToStopKinds(flags: StopKindFlags): StopKind[] {
  const out: StopKind[] = [];
  if (flags.entrega) out.push("entrega");
  if (flags.retirada) out.push("retirada");
  return out.length ? out : ["entrega"];
}

export function normalizeBoxes(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

export function totalBoxes(stops: { boxes?: number | null }[]): number {
  return stops.reduce((sum, s) => sum + normalizeBoxes(s.boxes), 0);
}

/** Rota de um dia do calendário (chave YYYY-MM-DD). */
export type RouteCompletionStatus = "open" | "completed" | "verified";

export type DayRoute = {
  date: string;
  startAddress: string;
  startLat: number | null;
  startLng: number | null;
  motoboyId: string | null;
  stops: Stop[];
  totalKm: number;
  returnToStart: boolean;
  optimizedAt: string | null;
  /** open = em andamento; completed = boy concluiu (aguarda admin); verified = admin conferiu */
  completionStatus?: RouteCompletionStatus;
  motoboyReport?: string;
  motoboyCompletedAt?: string | null;
  motoboyCompletedBy?: string;
  adminReport?: string;
  adminVerifiedAt?: string | null;
  adminVerifiedBy?: string;
  /** Corridas de Uber do dia (valor fixo + entrega/retirada). */
  uberTrips?: UberTrip[];
};

export type FinanceStatus = "open" | "paid";

/** Quanto se deve a um motoboy, ligado a datas de rota. */
export type FinanceEntry = {
  id: string;
  motoboyId: string;
  amount: number;
  routeDates: string[];
  description?: string;
  status: FinanceStatus;
  createdAt: string;
  /** Lançamento gerado automaticamente ao criar/atualizar rota. */
  source?: "auto-route" | "manual";
  /** Km usados no cálculo automático. */
  km?: number;
  /** Forma usada ao marcar como recebido/acertado. */
  paymentMethod?: PayMethod;
  paidAt?: string | null;
};

export type AppData = {
  motoboys: Motoboy[];
  addresses: SavedAddress[];
  /** Rotas por data YYYY-MM-DD (mês inteiro / histórico). */
  routesByDate: Record<string, DayRoute>;
  /**
   * Templates legados por dia da semana (migração / fallback de partida).
   * Mantidos só para leitura quando ainda existem no Supabase.
   */
  weekdayLegacy: Partial<Record<Weekday, DayRoute>>;
  /** Partida padrão (editável no painel). */
  presetStartAddress: string;
  presetStartLat: number | null;
  presetStartLng: number | null;
  /** Motoboy pré-selecionado em rotas novas / sem motoboy. */
  defaultMotoboyId?: string | null;
  pricePerKm: number;
  finance: FinanceEntry[];
  coordCache: Record<string, { lat: number; lng: number }>;
  /**
   * Rascunho geral de retiradas (visão empresa) — não é por dia.
   */
  retiradasDraft?: string;
};

export function emptyRoute(date: string): DayRoute {
  return {
    date,
    startAddress: "",
    startLat: null,
    startLng: null,
    motoboyId: null,
    stops: [],
    totalKm: 0,
    returnToStart: true,
    optimizedAt: null,
    completionStatus: "open",
    motoboyReport: "",
    motoboyCompletedAt: null,
    motoboyCompletedBy: "",
    adminReport: "",
    adminVerifiedAt: null,
    adminVerifiedBy: "",
    uberTrips: [],
  };
}

export function normalizeUberTrips(raw: unknown): UberTrip[] {
  if (!Array.isArray(raw)) return [];
  const out: UberTrip[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<UberTrip>;
    const amount = Number(row.amount);
    if (!Number.isFinite(amount) || amount < 0) continue;
    const kinds = resolveStopKinds({
      kinds: Array.isArray(row.kinds) ? row.kinds : undefined,
      kind: undefined,
    });
    out.push({
      id: typeof row.id === "string" && row.id ? row.id : createId(),
      amount: Math.round(amount * 100) / 100,
      kinds: kinds.length ? kinds : ["entrega"],
      notes: typeof row.notes === "string" ? row.notes.trim() || undefined : undefined,
    });
  }
  return out;
}

export function totalUberAmount(trips: UberTrip[] | null | undefined): number {
  return Math.round(
    (trips || []).reduce((sum, t) => sum + (Number(t.amount) || 0), 0) * 100,
  ) / 100;
}

export function isUberStop(stop: { viaUber?: boolean | null }): boolean {
  return Boolean(stop.viaUber);
}

export function boyStopsOnly<T extends { viaUber?: boolean | null }>(
  stops: T[],
): T[] {
  return stops.filter((s) => !isUberStop(s));
}

export function normalizeUberAmount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100) / 100;
}

/** Soma Uber das paradas (+ corridas avulsas legadas, se houver). */
export function totalUberFromRoute(route: {
  stops?: { viaUber?: boolean | null; uberAmount?: number | null }[] | null;
  uberTrips?: UberTrip[] | null;
}): number {
  const fromStops = (route.stops || [])
    .filter((s) => isUberStop(s))
    .reduce((sum, s) => sum + normalizeUberAmount(s.uberAmount), 0);
  return (
    Math.round((fromStops + totalUberAmount(route.uberTrips)) * 100) / 100
  );
}

export function getRoute(data: AppData, date: string): DayRoute {
  return data.routesByDate[date] ?? emptyRoute(date);
}

export function createId(): string {
  return crypto.randomUUID();
}

export const DEFAULT_PRICE_PER_KM = 2;
