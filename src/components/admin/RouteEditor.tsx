import { useEffect, useMemo, useState } from "react";
import {
  dateKeysInMonth,
  formatDateLabel,
  formatDateShort,
  localDateKey,
} from "../../lib/dates";
import {
  removeAutoRouteFinance,
  upsertAutoRouteFinance,
} from "../../lib/finance";
import { formatKm } from "../../lib/geo";
import {
  cleanNickname,
  formatMoneyBRL,
  isPresetStart,
  resolveMotoboyPricePerKm,
  resolvePresetStart,
} from "../../lib/labels";
import {
  googleMapsDirectionsUrl,
  pointFromCoords,
} from "../../lib/mapsLinks";
import { optimizeRouteApi } from "../../lib/optimizeApi";
import { normalizeAddress, parsePlaceLine } from "../../lib/parseAddress";
import { buildDayRouteText, printDayRoutePdf } from "../../lib/printRoutePdf";
import { deleteDateRoute, upsertSavedAddress } from "../../lib/storage";
import type {
  AppData,
  DayRoute,
  SavedAddress,
  Stop,
  StopKind,
  StopKindFlags,
} from "../../lib/types";
import {
  DEFAULT_PRICE_PER_KM,
  boyStopsOnly,
  createId,
  emptyRoute,
  flagsToStopKinds,
  getRoute,
  isUberStop,
  normalizeBoxes,
  normalizeUberAmount,
  resolveStopKinds,
  resolveStopNotes,
  stopKindsToFlags,
  totalBoxes,
  totalUberFromRoute,
} from "../../lib/types";
import { GoogleMapsIcon } from "../NavBrandIcons";
import { RouteCompletionPanel } from "../RouteCompletionPanel";
import { AddressLookupField } from "./AddressLookupField";

type Props = {
  data: AppData;
  date: string;
  year?: number;
  monthIndex?: number;
  onChange: (next: AppData) => void;
  actorName?: string;
};

type Status = { kind: "idle" | "ok" | "err" | "busy"; text: string };
type StartMode = "default" | "manual";

const DEFAULT_FLAGS: StopKindFlags = { entrega: true, retirada: false };

function hydrateFromRoute(route: DayRoute, addresses: SavedAddress[]) {
  const selectedIds: string[] = [];
  const stopKinds: Record<string, StopKindFlags> = {};
  const stopNotesEntrega: Record<string, string> = {};
  const stopNotesRetirada: Record<string, string> = {};
  const stopBoxes: Record<string, number> = {};
  const stopViaUber: Record<string, boolean> = {};
  const stopUberAmount: Record<string, number> = {};

  for (const s of route.stops) {
    const id =
      s.addressId ||
      addresses.find(
        (a) => normalizeAddress(a.address) === normalizeAddress(s.address),
      )?.id;
    if (!id) continue;
    selectedIds.push(id);
    stopKinds[id] = stopKindsToFlags(resolveStopKinds(s));
    const notes = resolveStopNotes(s);
    if (notes.entrega) stopNotesEntrega[id] = notes.entrega;
    if (notes.retirada) stopNotesRetirada[id] = notes.retirada;
    stopBoxes[id] = normalizeBoxes(s.boxes);
    if (isUberStop(s)) {
      stopViaUber[id] = true;
      stopUberAmount[id] = normalizeUberAmount(s.uberAmount);
    }
  }

  return {
    selectedIds,
    stopKinds,
    stopNotesEntrega,
    stopNotesRetirada,
    stopBoxes,
    stopViaUber,
    stopUberAmount,
  };
}

export function RouteEditor({
  data,
  date,
  year,
  monthIndex,
  onChange,
  actorName = "Admin",
}: Props) {
  const saved = getRoute(data, date);
  const dayLabel = formatDateLabel(date);
  const preset = resolvePresetStart(data);
  const completion = saved.completionStatus || "open";
  const locked = completion === "completed" || completion === "verified";
  const completedBy =
    saved.motoboyCompletedBy ||
    data.motoboys.find((m) => m.id === saved.motoboyId)?.name ||
    "";
  const calYear = year ?? Number(date.slice(0, 4));
  const calMonth = monthIndex ?? Number(date.slice(5, 7)) - 1;

  const [startMode, setStartMode] = useState<StartMode>("default");
  const [startAddress, setStartAddress] = useState(preset.address);
  const [startLat, setStartLat] = useState<number | null>(preset.lat);
  const [startLng, setStartLng] = useState<number | null>(preset.lng);
  const [motoboyId, setMotoboyId] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [stopKinds, setStopKinds] = useState<Record<string, StopKindFlags>>({});
  const [stopNotesEntrega, setStopNotesEntrega] = useState<
    Record<string, string>
  >({});
  const [stopNotesRetirada, setStopNotesRetirada] = useState<
    Record<string, string>
  >({});
  const [stopBoxes, setStopBoxes] = useState<Record<string, number>>({});
  const [returnToStart, setReturnToStart] = useState(true);
  const [filter, setFilter] = useState("");
  const [addrSort, setAddrSort] = useState<"added" | "alpha">("alpha");
  const [showAddPicker, setShowAddPicker] = useState(false);
  const [moveTarget, setMoveTarget] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<Status>({ kind: "idle", text: "" });
  const [formEpoch, setFormEpoch] = useState(0);
  const [liveKm, setLiveKm] = useState(0);
  const [expandedIds, setExpandedIds] = useState<string[]>([]);
  const [routeText, setRouteText] = useState("");
  const [textCopied, setTextCopied] = useState(false);
  const [stopViaUber, setStopViaUber] = useState<Record<string, boolean>>({});
  const [stopUberAmount, setStopUberAmount] = useState<Record<string, number>>(
    {},
  );

  // Recarrega ao trocar a data ou após limpar (formEpoch).
  useEffect(() => {
    const route = getRoute(data, date);
    const p = resolvePresetStart(data);
    if (!route.startAddress.trim() || isPresetStart(route.startAddress, data)) {
      setStartMode("default");
      setStartAddress(p.address);
      setStartLat(p.lat);
      setStartLng(p.lng);
    } else {
      setStartMode("manual");
      setStartAddress(route.startAddress);
      setStartLat(route.startLat);
      setStartLng(route.startLng);
    }
    setMotoboyId(
      route.motoboyId || data.defaultMotoboyId || "",
    );
    // Novas rotas: retorno ligado por padrão; rotas já salvas respeitam o valor gravado.
    setReturnToStart(
      route.stops.length > 0 || route.optimizedAt
        ? Boolean(route.returnToStart)
        : true,
    );
    const h = hydrateFromRoute(route, data.addresses);
    setSelectedIds(h.selectedIds);
    setStopKinds(h.stopKinds);
    setStopNotesEntrega(h.stopNotesEntrega);
    setStopNotesRetirada(h.stopNotesRetirada);
    setStopBoxes(h.stopBoxes);
    setStopViaUber(h.stopViaUber);
    setStopUberAmount(h.stopUberAmount);
    setLiveKm(Number(route.totalKm) || 0);
    setExpandedIds([]);
    setFilter("");
    setShowAddPicker(false);
    setMoveTarget({});
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intencional
  }, [date, formEpoch]);

  useEffect(() => {
    setStatus({ kind: "idle", text: "" });
  }, [date]);

  const draftBoxesTotal = useMemo(
    () =>
      selectedIds.reduce(
        (sum, id) => sum + normalizeBoxes(stopBoxes[id]),
        0,
      ),
    [selectedIds, stopBoxes],
  );

  const selectedMotoboy = data.motoboys.find((m) => m.id === motoboyId);
  const liveRate = resolveMotoboyPricePerKm(
    selectedMotoboy,
    data.pricePerKm || DEFAULT_PRICE_PER_KM,
  );
  const liveFare = Math.round(liveKm * liveRate * 100) / 100;
  const draftUberTotal = Math.round(
    selectedIds
      .filter((id) => stopViaUber[id])
      .reduce((sum, id) => sum + normalizeUberAmount(stopUberAmount[id]), 0) *
      100,
  ) / 100;
  const uberTotal =
    draftUberTotal > 0 || selectedIds.some((id) => stopViaUber[id])
      ? draftUberTotal
      : totalUberFromRoute(saved);
  const boySelectedCount = selectedIds.filter((id) => !stopViaUber[id]).length;
  const uberSelectedCount = selectedIds.filter((id) => stopViaUber[id]).length;
  const savedFare =
    Math.round(
      (saved.totalKm || 0) *
        resolveMotoboyPricePerKm(
          data.motoboys.find((m) => m.id === (motoboyId || saved.motoboyId)),
          data.pricePerKm || DEFAULT_PRICE_PER_KM,
        ) *
        100,
    ) / 100;
  const shownRouteFare = liveKm > 0 ? liveFare : savedFare;
  const dayTotalFare =
    Math.round((shownRouteFare + uberTotal) * 100) / 100;

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    let list = data.addresses.filter((a) => {
      const selected = selectedIds.includes(a.id);
      if (a.active === false && !selected) {
        // Inativos só aparecem se já estiverem na rota ou na busca
        if (!q) return false;
      }
      if (!q) return a.active !== false || selected;
      const nick = cleanNickname(a.label, a.address).toLowerCase();
      return (
        nick.includes(q) ||
        a.address.toLowerCase().includes(q) ||
        (a.complement || "").toLowerCase().includes(q)
      );
    });
    if (addrSort === "alpha") {
      list = [...list].sort((a, b) =>
        cleanNickname(a.label, a.address).localeCompare(
          cleanNickname(b.label, b.address),
          "pt-BR",
          { sensitivity: "base" },
        ),
      );
    } else {
      list = [...list].sort((a, b) => {
        const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
        const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
        if (ta && tb && ta !== tb) return ta - tb;
        return (
          data.addresses.findIndex((x) => x.id === a.id) -
          data.addresses.findIndex((x) => x.id === b.id)
        );
      });
    }
    return list;
  }, [data.addresses, filter, addrSort, selectedIds]);

  useEffect(() => {
    if (locked) return;
    const boyIds = selectedIds.filter((id) => !stopViaUber[id]);
    if (!boyIds.length) {
      setLiveKm(0);
      return;
    }
    const start = resolvedStart();
    if (!start.address.trim()) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const selected = boyIds
            .map((id) => data.addresses.find((a) => a.id === id))
            .filter((a): a is SavedAddress => Boolean(a));
          if (!selected.length) {
            if (!cancelled) setLiveKm(0);
            return;
          }
          const parsedStart = parsePlaceLine(start.address);
          const cached =
            data.coordCache[normalizeAddress(parsedStart.address)];
          const result = await optimizeRouteApi({
            startAddress: parsedStart.address.trim(),
            startLat: start.lat ?? parsedStart.lat ?? cached?.lat ?? null,
            startLng: start.lng ?? parsedStart.lng ?? cached?.lng ?? null,
            returnToStart,
            stops: selected.map((a) => {
              const kinds = flagsToStopKinds(
                stopKinds[a.id] || { ...DEFAULT_FLAGS },
              );
              return {
                id: a.id,
                addressId: a.id,
                address: a.address,
                label: cleanNickname(a.label, a.address),
                kinds,
                kind: kinds.length === 1 ? kinds[0] : undefined,
                ...notesFor(a.id),
                boxes: normalizeBoxes(stopBoxes[a.id]),
                complement: a.complement?.trim() || undefined,
                whatsapp: a.whatsapp?.trim() || undefined,
                hours: a.hours,
                lat: a.lat,
                lng: a.lng,
              };
            }),
          });
          if (!cancelled) setLiveKm(Number(result.totalKm) || 0);
        } catch {
          // Mantém o último km conhecido no preview.
        }
      })();
    }, 450);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- preview ao mudar seleção
  }, [
    selectedIds,
    stopViaUber,
    returnToStart,
    startMode,
    startAddress,
    startLat,
    startLng,
    locked,
    date,
  ]);

  function resolvedStart() {
    if (startMode === "default") {
      const p = resolvePresetStart(data);
      return { address: p.address, lat: p.lat, lng: p.lng };
    }
    return { address: startAddress.trim(), lat: startLat, lng: startLng };
  }

  function notesFor(id: string) {
    const entrega = (stopNotesEntrega[id] || "").trim();
    const retirada = (stopNotesRetirada[id] || "").trim();
    return {
      notesEntrega: entrega || undefined,
      notesRetirada: retirada || undefined,
      notes: entrega || retirada || undefined,
    };
  }

  function toggleAddress(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        setStopKinds((k) => {
          const n = { ...k };
          delete n[id];
          return n;
        });
        setStopNotesEntrega((n) => {
          const x = { ...n };
          delete x[id];
          return x;
        });
        setStopNotesRetirada((n) => {
          const x = { ...n };
          delete x[id];
          return x;
        });
        setStopBoxes((b) => {
          const x = { ...b };
          delete x[id];
          return x;
        });
        setStopViaUber((u) => {
          const x = { ...u };
          delete x[id];
          return x;
        });
        setStopUberAmount((u) => {
          const x = { ...u };
          delete x[id];
          return x;
        });
        setExpandedIds((e) => e.filter((x) => x !== id));
        return prev.filter((x) => x !== id);
      }
      setStopKinds((k) => ({ ...k, [id]: k[id] || { ...DEFAULT_FLAGS } }));
      setStopBoxes((b) => ({ ...b, [id]: b[id] ?? 0 }));
      setStopViaUber((u) => ({ ...u, [id]: u[id] ?? false }));
      setShowAddPicker(false);
      return [...prev, id];
    });
  }

  function moveStopToDate(addressId: string, targetDate: string) {
    if (!targetDate || targetDate === date) {
      setStatus({ kind: "err", text: "Escolha outro dia no calendário." });
      return;
    }
    if (locked) {
      setStatus({
        kind: "err",
        text: "Rota concluída — reabra para mover endereços.",
      });
      return;
    }
    const addr = data.addresses.find((a) => a.id === addressId);
    if (!addr) return;
    const kinds = flagsToStopKinds(stopKinds[addressId] || DEFAULT_FLAGS);
    const n = notesFor(addressId);
    const viaUber = Boolean(stopViaUber[addressId]);
    const stop: Stop = {
      id: createId(),
      addressId,
      address: addr.address,
      label: cleanNickname(addr.label, addr.address),
      kinds,
      kind: kinds.length === 1 ? kinds[0] : undefined,
      notes: n.notes,
      notesEntrega: n.notesEntrega,
      notesRetirada: n.notesRetirada,
      boxes: normalizeBoxes(stopBoxes[addressId]),
      complement: addr.complement?.trim() || undefined,
      whatsapp: addr.whatsapp?.trim() || undefined,
      hours: addr.hours,
      lat: addr.lat,
      lng: addr.lng,
      viaUber: viaUber || undefined,
      uberAmount: viaUber
        ? normalizeUberAmount(stopUberAmount[addressId])
        : undefined,
    };

    const target = getRoute(data, targetDate);
    const targetStops = target.stops.filter(
      (s) =>
        s.addressId !== addressId &&
        normalizeAddress(s.address) !== normalizeAddress(addr.address),
    );
    const nextTarget: DayRoute = {
      ...emptyRoute(targetDate),
      ...target,
      date: targetDate,
      stops: [...targetStops, stop],
      // Mantém km antigo até reotimizar o dia destino
      totalKm: target.totalKm || 0,
      optimizedAt: target.optimizedAt,
    };

    const current = getRoute(data, date);
    const nextCurrentStops = current.stops.filter(
      (s) =>
        s.addressId !== addressId &&
        normalizeAddress(s.address) !== normalizeAddress(addr.address),
    );
    const nextCurrent: DayRoute = {
      ...current,
      date,
      stops: nextCurrentStops,
    };

    const routesByDate = { ...data.routesByDate };
    if (nextCurrentStops.length || nextCurrent.startAddress.trim()) {
      routesByDate[date] = nextCurrent;
    } else {
      delete routesByDate[date];
    }
    routesByDate[targetDate] = nextTarget;

    onChange({ ...data, routesByDate });
    toggleAddress(addressId);
    setStatus({
      kind: "ok",
      text: `Endereço movido para ${formatDateShort(targetDate)} (com observações). Reotimize aquele dia se precisar.`,
    });
    setFormEpoch((n) => n + 1);
  }

  function toggleExpanded(id: string) {
    setExpandedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleKindFlag(id: string, flag: StopKind) {
    setStopKinds((prev) => {
      const current = prev[id] || { ...DEFAULT_FLAGS };
      const next = { ...current, [flag]: !current[flag] };
      if (!next.entrega && !next.retirada) next[flag] = true;
      return { ...prev, [id]: next };
    });
  }

  function setStopCarrier(id: string, viaUber: boolean) {
    if (locked) return;
    setStopViaUber((prev) => ({ ...prev, [id]: viaUber }));
    if (viaUber) {
      setStopUberAmount((prev) => ({
        ...prev,
        [id]: normalizeUberAmount(prev[id]),
      }));
    }
  }

  async function clearRoute() {
    if (locked) {
      setStatus({
        kind: "err",
        text: "Rota concluída — reabra a conclusão para editar ou limpar.",
      });
      return;
    }
    if (status.kind === "busy") {
      setStatus({
        kind: "err",
        text: "Aguarde o cálculo terminar antes de limpar.",
      });
      return;
    }
    const ok = window.confirm(
      `Limpar a rota de ${dayLabel}? Isso remove paradas, km, atribuições e o valor automático deste dia.`,
    );
    if (!ok) return;

    try {
      await deleteDateRoute(date);
    } catch (e) {
      setStatus({
        kind: "err",
        text:
          e instanceof Error
            ? e.message
            : "Falha ao limpar a rota no banco.",
      });
      return;
    }

    const nextRoutes = { ...data.routesByDate };
    delete nextRoutes[date];

    onChange({
      ...data,
      routesByDate: nextRoutes,
      finance: removeAutoRouteFinance(data.finance, date),
    });
    setStatus({ kind: "ok", text: "Rota limpa. Pode montar de novo." });
    setFormEpoch((n) => n + 1);
  }

  async function optimizeAndSave() {
    if (locked) {
      setStatus({
        kind: "err",
        text: "Rota concluída — reabra a conclusão para alterar ordem, valores ou motoboy.",
      });
      return;
    }
    const start = resolvedStart();
    if (!start.address) {
      setStatus({ kind: "err", text: "Informe o ponto de partida." });
      return;
    }
    if (!selectedIds.length) {
      setStatus({ kind: "err", text: "Selecione ao menos um endereço." });
      return;
    }

    const selected = selectedIds
      .map((id) => data.addresses.find((a) => a.id === id))
      .filter((a): a is SavedAddress => Boolean(a));

    if (!selected.length) {
      setStatus({ kind: "err", text: "Nenhum endereço válido." });
      return;
    }

    const boyAddrs = selected.filter((a) => !stopViaUber[a.id]);
    const uberAddrs = selected.filter((a) => stopViaUber[a.id]);

    if (boyAddrs.length && !motoboyId) {
      setStatus({
        kind: "err",
        text: "Selecione um motoboy para as paradas da rota.",
      });
      return;
    }

    setStatus({
      kind: "busy",
      text: boyAddrs.length
        ? "Calculando melhor ordem e km…"
        : "Salvando endereços de Uber…",
    });

    try {
      const parsedStart = parsePlaceLine(start.address);
      const cached = data.coordCache[normalizeAddress(parsedStart.address)];
      let addresses = [...data.addresses];
      const cache = { ...data.coordCache };

      let boyStops: Stop[] = [];
      let totalKm = 0;
      let startLat = start.lat ?? parsedStart.lat ?? cached?.lat ?? null;
      let startLng = start.lng ?? parsedStart.lng ?? cached?.lng ?? null;
      let provider = "manual";

      function buildStopFromAddr(
        a: SavedAddress,
        viaUber: boolean,
        coords?: { lat: number | null; lng: number | null },
        id?: string,
      ): Stop {
        const kinds = flagsToStopKinds(
          stopKinds[a.id] || { ...DEFAULT_FLAGS },
        );
        const lat = coords?.lat ?? a.lat;
        const lng = coords?.lng ?? a.lng;
        addresses = upsertSavedAddress(addresses, {
          id: a.id,
          label: cleanNickname(a.label, a.address),
          address: a.address,
          lat,
          lng,
        });
        if (lat != null && lng != null) {
          cache[normalizeAddress(a.address)] = { lat, lng };
        }
        return {
          id: id || createId(),
          addressId: a.id,
          address: a.address,
          label: cleanNickname(a.label, a.address),
          kinds,
          kind: kinds.length === 1 ? kinds[0] : undefined,
          ...notesFor(a.id),
          boxes: normalizeBoxes(stopBoxes[a.id]),
          complement: a.complement?.trim() || undefined,
          whatsapp: a.whatsapp?.trim() || undefined,
          hours: a.hours,
          lat,
          lng,
          viaUber: viaUber || undefined,
          uberAmount: viaUber
            ? normalizeUberAmount(stopUberAmount[a.id])
            : undefined,
        };
      }

      if (boyAddrs.length) {
        const result = await optimizeRouteApi({
          startAddress: parsedStart.address.trim(),
          startLat,
          startLng,
          returnToStart,
          stops: boyAddrs.map((a) => {
            const kinds = flagsToStopKinds(
              stopKinds[a.id] || { ...DEFAULT_FLAGS },
            );
            return {
              id: createId(),
              addressId: a.id,
              address: a.address,
              label: cleanNickname(a.label, a.address),
              kinds,
              kind: kinds.length === 1 ? kinds[0] : undefined,
              ...notesFor(a.id),
              boxes: normalizeBoxes(stopBoxes[a.id]),
              complement: a.complement?.trim() || undefined,
              whatsapp: a.whatsapp?.trim() || undefined,
              hours: a.hours,
              lat: a.lat,
              lng: a.lng,
            };
          }),
        });
        cache[normalizeAddress(parsedStart.address)] = result.start;
        startLat = result.start.lat;
        startLng = result.start.lng;
        totalKm = result.totalKm;
        provider = result.provider;
        boyStops = result.stops.map((s) => {
          const matched =
            boyAddrs.find(
              (a) =>
                normalizeAddress(a.address) === normalizeAddress(s.address),
            ) ||
            addresses.find(
              (a) =>
                normalizeAddress(a.address) === normalizeAddress(s.address),
            );
          if (!matched) {
            return {
              id: s.id,
              addressId: s.addressId,
              address: s.address,
              label: s.label,
              kinds: resolveStopKinds(s),
              kind: resolveStopKinds(s).length === 1 ? resolveStopKinds(s)[0] : undefined,
              ...resolveStopNotes(s),
              boxes: normalizeBoxes(s.boxes),
              lat: s.lat,
              lng: s.lng,
            } as Stop;
          }
          return buildStopFromAddr(
            matched,
            false,
            { lat: s.lat, lng: s.lng },
            s.id,
          );
        });
      } else if (startLat != null && startLng != null) {
        cache[normalizeAddress(parsedStart.address)] = {
          lat: startLat,
          lng: startLng,
        };
      }

      const uberStops = uberAddrs.map((a) => buildStopFromAddr(a, true));
      const stops = [...boyStops, ...uberStops];

      const next: DayRoute = {
        date,
        startAddress: parsedStart.address.trim(),
        startLat,
        startLng,
        motoboyId: boyAddrs.length ? motoboyId || null : motoboyId || null,
        stops,
        totalKm,
        returnToStart,
        optimizedAt: new Date().toISOString(),
        completionStatus: saved.completionStatus || "open",
        motoboyReport: saved.motoboyReport || "",
        motoboyCompletedAt: saved.motoboyCompletedAt || null,
        motoboyCompletedBy: saved.motoboyCompletedBy || "",
        adminReport: saved.adminReport || "",
        adminVerifiedAt: saved.adminVerifiedAt || null,
        adminVerifiedBy: saved.adminVerifiedBy || "",
        uberTrips: [],
      };

      const price = resolveMotoboyPricePerKm(
        data.motoboys.find((m) => m.id === next.motoboyId),
        data.pricePerKm || DEFAULT_PRICE_PER_KM,
      );
      const finance = upsertAutoRouteFinance(data.finance, {
        date,
        motoboyId: boyAddrs.length ? next.motoboyId : null,
        totalKm: next.totalKm,
        pricePerKm: price,
      });

      onChange({
        ...data,
        addresses,
        coordCache: cache,
        finance,
        routesByDate: { ...data.routesByDate, [date]: next },
      });

      const fare = totalKm * price;
      setLiveKm(Number(totalKm) || 0);
      const uberSum = totalUberFromRoute(next);
      const parts = [
        boyAddrs.length
          ? `${formatKm(totalKm)} · ~${formatMoneyBRL(fare)} (${provider})`
          : "sem paradas do boy",
        uberAddrs.length
          ? `${uberAddrs.length} Uber · ${formatMoneyBRL(uberSum)}`
          : "",
      ].filter(Boolean);
      setStatus({
        kind: "ok",
        text: `Rota atualizada · ${parts.join(" · ")}`,
      });
    } catch (err) {
      setStatus({
        kind: "err",
        text:
          err instanceof Error ? err.message : "Falha ao otimizar a rota.",
      });
    }
  }

  const hasSavedRoute =
    Boolean(saved.startAddress.trim()) || saved.stops.length > 0;
  const exportRate = resolveMotoboyPricePerKm(
    data.motoboys.find((m) => m.id === saved.motoboyId),
    data.pricePerKm || DEFAULT_PRICE_PER_KM,
  );
  const startPoint = pointFromCoords(
    saved.startLat,
    saved.startLng,
    saved.startAddress,
  );
  const boySavedStops = boyStopsOnly(saved.stops);
  const stopPoints = boySavedStops.map((s) =>
    pointFromCoords(s.lat, s.lng, s.address),
  );
  const googleUrl =
    saved.startAddress.trim() && boySavedStops.length > 0
      ? googleMapsDirectionsUrl(startPoint, stopPoints, {
          returnToStart: saved.returnToStart,
        })
      : null;

  function handlePrintPdf() {
    try {
      printDayRoutePdf({
        date,
        route: saved,
        motoboys: data.motoboys,
        pricePerKm: exportRate,
        retiradasDraft: data.retiradasDraft || "",
      });
    } catch (err) {
      window.alert(
        err instanceof Error ? err.message : "Não foi possível gerar o PDF.",
      );
    }
  }

  function handleGenerateRouteText() {
    const text = buildDayRouteText({
      date,
      route: saved,
      motoboys: data.motoboys,
      pricePerKm: exportRate,
      retiradasDraft: data.retiradasDraft || "",
    });
    setRouteText(text);
    setTextCopied(false);
    void navigator.clipboard.writeText(text).then(
      () => setTextCopied(true),
      () => {
        /* mostra o texto para copiar manualmente */
      },
    );
  }

  async function handleCopyRouteText() {
    const text =
      routeText ||
      buildDayRouteText({
        date,
        route: saved,
        motoboys: data.motoboys,
        pricePerKm: exportRate,
        retiradasDraft: data.retiradasDraft || "",
      });
    if (!routeText) setRouteText(text);
    try {
      await navigator.clipboard.writeText(text);
      setTextCopied(true);
    } catch {
      window.alert(
        "Não foi possível copiar. Selecione o texto e copie manualmente.",
      );
    }
  }

  return (
    <section className="panel">
      <h2>Editar rota · {dayLabel}</h2>
      {locked ? (
        <div className="status ok" style={{ marginBottom: "0.75rem" }}>
          Rota {completion === "verified" ? "verificada" : "concluída"}
          {completedBy ? (
            <>
              {" "}
              por <strong>{completedBy}</strong>
            </>
          ) : null}
          . Ordem, valores e motoboy estão bloqueados — use{" "}
          <strong>Reabrir</strong> em Conclusão da rota para editar.
        </div>
      ) : (
        <p className="lede">
          <strong>Salvar alterações</strong> já recalcula a ordem e os km
          automaticamente (e lança o valor na conta do motoboy).
        </p>
      )}

      <fieldset
        disabled={locked}
        style={{
          border: 0,
          margin: 0,
          padding: 0,
          minWidth: 0,
          opacity: locked ? 0.72 : 1,
        }}
      >
      <div className="form-grid">
        <div className="field">
          <label htmlFor="start-mode">Ponto de partida</label>
          <select
            id="start-mode"
            value={startMode}
            onChange={(e) => {
              const mode = e.target.value as StartMode;
              setStartMode(mode);
              if (mode === "default") {
                const p = resolvePresetStart(data);
                setStartAddress(p.address);
                setStartLat(p.lat);
                setStartLng(p.lng);
              }
            }}
          >
            <option value="default">Padrão: {preset.address}</option>
            <option value="manual">Buscar outro endereço</option>
          </select>
        </div>

        {startMode === "manual" ? (
          <div className="field">
            <label>Endereço de partida</label>
            <AddressLookupField
              idPrefix={`route-start-${date}`}
              initialAddress={startAddress}
              initialLat={startLat}
              initialLng={startLng}
              resetKey={`${date}-${formEpoch}-${startMode}`}
              onResolved={(place) => {
                if (!place) {
                  setStartLat(null);
                  setStartLng(null);
                  return;
                }
                setStartAddress(place.address);
                setStartLat(place.lat);
                setStartLng(place.lng);
              }}
            />
            {startAddress.trim() && startLat != null && startLng != null ? (
              <p className="hint" style={{ marginTop: "0.45rem" }}>
                Partida desta rota: <strong>{startAddress}</strong>
              </p>
            ) : (
              <p className="hint" style={{ marginTop: "0.45rem" }}>
                Digite a rua ou cole um link do Maps e confirme o ponto.
              </p>
            )}
          </div>
        ) : (
          <p className="hint">
            Usando a partida padrão. Para outro lugar, escolha{" "}
            <strong>Outro endereço</strong> e busque no mapa.
          </p>
        )}

        <div className="field">
          <label htmlFor="motoboy">Motoboy (obrigatório)</label>
          <select
            id="motoboy"
            value={motoboyId}
            onChange={(e) => setMotoboyId(e.target.value)}
            required
          >
            <option value="">Selecionar…</option>
            {data.motoboys.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.company ? ` · ${m.company}` : ""} —{" "}
                {formatMoneyBRL(
                  resolveMotoboyPricePerKm(m, data.pricePerKm || DEFAULT_PRICE_PER_KM),
                )}
                /km
              </option>
            ))}
          </select>
          {!motoboyId ? (
            <p className="hint">Escolha o motoboy para poder salvar a rota.</p>
          ) : null}
        </div>

        <label className="address-check return-check">
          <input
            type="checkbox"
            checked={returnToStart}
            onChange={(e) => setReturnToStart(e.target.checked)}
          />
          <span>
            <strong>Retornar ao ponto de partida no fim</strong>
            <small>Ligado por padrão</small>
          </span>
        </label>

        <div className="live-fare-bar" role="status">
          <div className="live-fare-money">
            <div className="live-fare-pair">
              <div>
                <label>Valor estimado da rota</label>
                <strong>{formatMoneyBRL(shownRouteFare)}</strong>
              </div>
              <div>
                <label>Uber</label>
                <strong>{formatMoneyBRL(uberTotal)}</strong>
              </div>
            </div>
            <p className="live-fare-total">
              Total do dia <strong>{formatMoneyBRL(dayTotalFare)}</strong>
            </p>
          </div>
          <div>
            <label>Km</label>
            <strong>{formatKm(liveKm)}</strong>
          </div>
          <div>
            <label>Paradas</label>
            <strong>{selectedIds.length}</strong>
          </div>
          <div>
            <label>Caixas a entregar</label>
            <strong>{draftBoxesTotal}</strong>
          </div>
        </div>

        <div className="route-stops-head">
          <div>
            <h3 className="route-stops-title">
              Paradas ({selectedIds.length}
              {uberSelectedCount
                ? ` · ${uberSelectedCount} Uber`
                : ""}
              {boySelectedCount
                ? ` · ${boySelectedCount} rota`
                : ""}
              )
            </h3>
            <p className="hint" style={{ margin: 0 }}>
              Em cada endereço escolha <strong>Rota</strong> (motoboy) ou{" "}
              <strong>Uber</strong>. Uber não entra no PDF nem no Maps do boy.
            </p>
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={locked}
            onClick={() => setShowAddPicker((v) => !v)}
          >
            {showAddPicker ? "Fechar busca" : "Adicionar endereço"}
          </button>
        </div>

        {showAddPicker ? (
          <div className="route-addr-picker">
            <div className="addr-list-toolbar">
              <div className="field" style={{ flex: 1, minWidth: "10rem" }}>
                <label htmlFor="filter">Buscar no cadastro</label>
                <input
                  id="filter"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Apelido ou endereço…"
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="route-addr-sort">Ordenar</label>
                <select
                  id="route-addr-sort"
                  value={addrSort}
                  onChange={(e) =>
                    setAddrSort(e.target.value as "added" | "alpha")
                  }
                >
                  <option value="alpha">Alfabética</option>
                  <option value="added">Ordem de adição</option>
                </select>
              </div>
            </div>
            <div className="route-addr-picker-list">
              {filtered.filter((a) => !selectedIds.includes(a.id)).length ===
              0 ? (
                <div className="empty">
                  {filter.trim()
                    ? "Nenhum endereço encontrado."
                    : "Todos os endereços ativos já estão na rota."}
                </div>
              ) : (
                filtered
                  .filter((a) => !selectedIds.includes(a.id))
                  .map((a) => {
                    const nick = cleanNickname(a.label, a.address);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        className="route-addr-pick-item"
                        onClick={() => toggleAddress(a.id)}
                      >
                        <span className="route-addr-pick-plus" aria-hidden>
                          +
                        </span>
                        <span>
                          <strong>{nick}</strong>
                          {a.active === false ? (
                            <small className="addr-extra-hint">Inativo</small>
                          ) : null}
                          <small className="addr-extra-hint">{a.address}</small>
                        </span>
                      </button>
                    );
                  })
              )}
            </div>
          </div>
        ) : null}

        <div className="route-stops-list">
          {selectedIds.length === 0 ? (
            <div className="empty route-stops-empty">
              Nenhuma parada ainda. Clique em <strong>Adicionar endereço</strong>.
            </div>
          ) : (
            selectedIds
              .map((id) => data.addresses.find((a) => a.id === id))
              .filter((a): a is SavedAddress => Boolean(a))
              .sort((a, b) =>
                cleanNickname(a.label, a.address).localeCompare(
                  cleanNickname(b.label, b.address),
                  "pt-BR",
                  { sensitivity: "base" },
                ),
              )
              .map((a) => {
              const expanded = expandedIds.includes(a.id);
              const flags = stopKinds[a.id] || DEFAULT_FLAGS;
              const viaUber = Boolean(stopViaUber[a.id]);
              const nick = cleanNickname(a.label, a.address);
              const n = notesFor(a.id);
              const hasExtras =
                Boolean(n.notesEntrega || n.notesRetirada) ||
                normalizeBoxes(stopBoxes[a.id]) > 0 ||
                flags.retirada ||
                !flags.entrega ||
                viaUber;
              const monthKeys = dateKeysInMonth(calYear, calMonth).filter(
                (k) => k !== date,
              );
              return (
                <div
                  key={a.id}
                  className={`route-stop-card${expanded ? " expanded" : ""}${
                    viaUber ? " via-uber" : ""
                  }`}
                >
                  <div className="route-stop-card-main">
                    <div>
                      <strong>{nick}</strong>
                      {!expanded && hasExtras ? (
                        <small className="addr-extra-hint">
                          {[
                            viaUber ? "Uber" : "Rota",
                            flags.entrega ? "Entrega" : null,
                            flags.retirada ? "Retirada" : null,
                            viaUber
                              ? formatMoneyBRL(
                                  normalizeUberAmount(stopUberAmount[a.id]),
                                )
                              : null,
                            !viaUber && normalizeBoxes(stopBoxes[a.id]) > 0
                              ? `${normalizeBoxes(stopBoxes[a.id])} cx`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      ) : null}
                    </div>
                    <div className="route-stop-card-actions">
                      <button
                        type="button"
                        className={`addr-expand-btn big${expanded ? " open" : ""}`}
                        aria-expanded={expanded}
                        onClick={() => toggleExpanded(a.id)}
                      >
                        {expanded ? "Fechar" : "Detalhes"}
                      </button>
                      <button
                        type="button"
                        className="btn danger ghost"
                        disabled={locked}
                        onClick={() => toggleAddress(a.id)}
                      >
                        Remover
                      </button>
                    </div>
                  </div>
                  <div className="stop-carrier-row">
                    <div
                      className="kind-toggles"
                      role="group"
                      aria-label="Quem leva"
                    >
                      <button
                        type="button"
                        className={`kind-pill${!viaUber ? " on" : ""}`}
                        disabled={locked}
                        onClick={() => setStopCarrier(a.id, false)}
                      >
                        Rota (boy)
                      </button>
                      <button
                        type="button"
                        className={`kind-pill${viaUber ? " on" : ""}`}
                        disabled={locked}
                        onClick={() => setStopCarrier(a.id, true)}
                      >
                        Uber
                      </button>
                    </div>
                    {viaUber ? (
                      <label className="uber-amount-field">
                        <span>Valor</span>
                        <input
                          type="number"
                          min={0}
                          step={0.01}
                          inputMode="decimal"
                          disabled={locked}
                          value={normalizeUberAmount(stopUberAmount[a.id])}
                          onChange={(e) =>
                            setStopUberAmount((prev) => ({
                              ...prev,
                              [a.id]: normalizeUberAmount(e.target.value),
                            }))
                          }
                        />
                        <em>
                          {formatMoneyBRL(
                            normalizeUberAmount(stopUberAmount[a.id]),
                          )}
                        </em>
                      </label>
                    ) : null}
                  </div>
                  {expanded ? (
                    <div className="stop-extra">
                      <div className="kind-toggles" role="group" aria-label="Tipo">
                        <button
                          type="button"
                          className={`kind-pill${flags.entrega ? " on" : ""}`}
                          onClick={() => toggleKindFlag(a.id, "entrega")}
                        >
                          Entrega
                        </button>
                        <button
                          type="button"
                          className={`kind-pill${flags.retirada ? " on" : ""}`}
                          onClick={() => toggleKindFlag(a.id, "retirada")}
                        >
                          Retirada
                        </button>
                      </div>
                      <div className="stop-extra-row">
                        <label className="boxes-field">
                          <span>Caixas a serem entregues</span>
                          <input
                            type="number"
                            min={0}
                            step={1}
                            className="boxes-input"
                            value={stopBoxes[a.id] ?? 0}
                            onChange={(e) =>
                              setStopBoxes((prev) => ({
                                ...prev,
                                [a.id]: normalizeBoxes(e.target.value),
                              }))
                            }
                          />
                        </label>
                      </div>
                      {flags.entrega ? (
                        <label className="notes-field">
                          <span>Observações da entrega</span>
                          <textarea
                            className="notes-input"
                            rows={2}
                            value={stopNotesEntrega[a.id] || ""}
                            onChange={(e) =>
                              setStopNotesEntrega((prev) => ({
                                ...prev,
                                [a.id]: e.target.value,
                              }))
                            }
                            placeholder="Obs. só da entrega (opcional)"
                          />
                        </label>
                      ) : null}
                      {flags.retirada ? (
                        <label className="notes-field">
                          <span>Observações da retirada</span>
                          <textarea
                            className="notes-input"
                            rows={2}
                            value={stopNotesRetirada[a.id] || ""}
                            onChange={(e) =>
                              setStopNotesRetirada((prev) => ({
                                ...prev,
                                [a.id]: e.target.value,
                              }))
                            }
                            placeholder="Obs. só da retirada (opcional)"
                          />
                        </label>
                      ) : null}
                      <div className="move-stop-row">
                        <label className="field" style={{ flex: 1 }}>
                          <span>Mover para outro dia</span>
                          <select
                            value={moveTarget[a.id] || ""}
                            onChange={(e) =>
                              setMoveTarget((prev) => ({
                                ...prev,
                                [a.id]: e.target.value,
                              }))
                            }
                            disabled={locked}
                          >
                            <option value="">Escolher data…</option>
                            {monthKeys.map((k) => (
                              <option key={k} value={k}>
                                {formatDateShort(k)}
                                {k === localDateKey() ? " (hoje)" : ""}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="btn"
                          disabled={locked || !moveTarget[a.id]}
                          onClick={() =>
                            moveStopToDate(a.id, moveTarget[a.id] || "")
                          }
                        >
                          Mover
                        </button>
                      </div>
                      <p className="hint">
                        Leva entrega/retirada, caixas e observações para o dia
                        escolhido.
                      </p>
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>

        <div className="row-actions">
          <button
            type="button"
            className="btn primary"
            onClick={() => void optimizeAndSave()}
            disabled={
              status.kind === "busy" ||
              !selectedIds.length ||
              (boySelectedCount > 0 && !motoboyId)
            }
          >
            Salvar alterações
          </button>
          <button
            type="button"
            className="btn danger"
            onClick={() => void clearRoute()}
            disabled={status.kind === "busy"}
          >
            Limpar rota
          </button>
        </div>

        <p className="hint">
          Distância: <strong>{formatKm(liveKm || saved.totalKm)}</strong>
          {" · "}
          Rota: <strong>{formatMoneyBRL(shownRouteFare)}</strong>
          {" · "}
          Uber: <strong>{formatMoneyBRL(uberTotal)}</strong>
          {" · "}
          Total: <strong>{formatMoneyBRL(dayTotalFare)}</strong>
          {" · "}
          Caixas a entregar:{" "}
          <strong className="boxes-total-inline">{draftBoxesTotal}</strong>
          {saved.stops.length ? (
            <>
              {" "}
              · salvas:{" "}
              <strong className="boxes-total-inline">
                {totalBoxes(saved.stops)}
              </strong>
            </>
          ) : null}
        </p>

        {status.text ? (
          <div
            className={`status ${status.kind === "ok" ? "ok" : ""} ${
              status.kind === "err" ? "err" : ""
            }`}
          >
            {status.text}
          </div>
        ) : null}

        {hasSavedRoute ? (
          <div className="route-export-panel">
            <p className="hint" style={{ marginBottom: "0.45rem" }}>
              Compartilhar a rota salva deste dia (PDF, texto ou Maps):
            </p>
            <div className="route-nav-bar bottom">
              {googleUrl ? (
                <a
                  className="btn primary route-nav-main"
                  href={googleUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <GoogleMapsIcon size={18} />
                  Abrir rota no Google Maps
                </a>
              ) : null}
              <button type="button" className="btn" onClick={handlePrintPdf}>
                Gerar PDF
              </button>
              <button
                type="button"
                className="btn primary"
                onClick={handleGenerateRouteText}
              >
                Copiar em texto
              </button>
            </div>
            {routeText ? (
              <div
                className="period-box report-text-box"
                style={{ marginTop: "0.85rem" }}
              >
                <div className="row-actions" style={{ marginBottom: "0.5rem" }}>
                  <button
                    type="button"
                    className="btn primary"
                    onClick={() => void handleCopyRouteText()}
                  >
                    {textCopied ? "Copiado!" : "Copiar texto"}
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                      setRouteText("");
                      setTextCopied(false);
                    }}
                  >
                    Fechar
                  </button>
                </div>
                <textarea
                  className="report-text-area"
                  rows={12}
                  readOnly
                  value={routeText}
                />
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      </fieldset>

        <RouteCompletionPanel
          route={saved}
          role="company"
          actorName={actorName}
          assignedMotoboyName={
            data.motoboys.find((m) => m.id === saved.motoboyId)?.name || ""
          }
          canComplete={
            Boolean(saved.startAddress.trim()) || saved.stops.length > 0
          }
          onUpdate={(next) => {
            onChange({
              ...data,
              routesByDate: { ...data.routesByDate, [date]: next },
            });
          }}
        />
    </section>
  );
}
