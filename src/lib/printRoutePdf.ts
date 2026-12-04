import { formatKm } from "./geo";
import { formatMoneyBRL, motoboyStopTitle } from "./labels";
import { formatDateLabel, formatDateShort } from "./dates";
import { formatHoursLabel, normalizeHoursPeriods } from "./hours";
import {
  googleMapsDirectionsUrl,
  googleMapsNavigateToUrl,
  pointFromCoords,
  wazeNavigateUrl,
} from "./mapsLinks";
import { esc, printHtmlDocument } from "./printHtml";
import { stopKindsLabel } from "./labels";
import type { DayRoute, Motoboy } from "./types";
import {
  DEFAULT_PRICE_PER_KM,
  normalizeBoxes,
  normalizeUberTrips,
  resolveStopKinds,
  resolveStopNotes,
  totalBoxes,
  totalUberAmount,
} from "./types";

/** Logo embutido (badge) para o PDF — não depende de rede. */
const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="40" height="40" aria-hidden="true">
  <rect width="64" height="64" rx="14" fill="#38E8FF"/>
  <g fill="#031018" transform="translate(8 8) scale(0.75)">
    <path d="M18 54 L32 10 L38 10 L24 54 Z"/>
    <path d="M28 34 L50 54 L42 54 L26 38 Z"/>
  </g>
</svg>`;

function navButtonsHtml(
  mapsUrl: string,
  wazeUrl: string,
  mapsLabel = "Maps",
  wazeLabel = "Waze",
): string {
  return `
    <div class="nav-btns">
      <a class="nav-btn maps" href="${esc(mapsUrl)}" target="_blank" rel="noreferrer">${esc(mapsLabel)}</a>
      <a class="nav-btn waze" href="${esc(wazeUrl)}" target="_blank" rel="noreferrer">${esc(wazeLabel)}</a>
    </div>`;
}

/** Nome do arquivo: Rota-dia-DD-MM-AAAA */
export function dayRouteFileName(dateKey: string): string {
  const short = formatDateShort(dateKey).replace(/\//g, "-");
  return `Rota-dia-${short}`;
}

function outcomeText(o?: string | null): string {
  if (o === "ok") return "Entregue / retirado";
  if (o === "destinatario_ausente") return "Destinatário ausente";
  if (o === "consultorio_fechado") return "Consultório fechado";
  return "";
}

/** Texto completo da rota do dia — para copiar / WhatsApp. */
export function buildDayRouteText(input: {
  date: string;
  route: DayRoute;
  motoboys: Motoboy[];
  pricePerKm: number;
  /** Rascunho geral de retiradas (empresa). */
  retiradasDraft?: string;
}): string {
  const dayLabel = formatDateLabel(input.date);
  const motoboy = input.motoboys.find((m) => m.id === input.route.motoboyId);
  const rate =
    Number.isFinite(input.pricePerKm) && input.pricePerKm > 0
      ? input.pricePerKm
      : DEFAULT_PRICE_PER_KM;
  const fare = input.route.totalKm * rate;
  const boxesSum = totalBoxes(input.route.stops);
  const completion = input.route.completionStatus || "open";
  const lines: string[] = [];

  lines.push(`Rota Rotaz — ${dayLabel}`);
  lines.push("");
  lines.push(
    `Motoboy: ${motoboy?.name || "Não atribuído"}${
      motoboy?.company ? ` · ${motoboy.company}` : ""
    }`,
  );
  if (motoboy?.pixKey?.trim()) {
    lines.push(`Chave PIX: ${motoboy.pixKey.trim()}`);
  }
  lines.push(`Km: ${formatKm(input.route.totalKm || 0)}`);
  lines.push(
    `Valor estimado: ${formatMoneyBRL(fare)} (${formatMoneyBRL(rate)}/km)`,
  );
  lines.push(`Paradas: ${input.route.stops.length}`);
  if (boxesSum > 0) {
    lines.push(
      `Total de caixas: ${boxesSum} ${boxesSum === 1 ? "caixa" : "caixas"}`,
    );
  }
  const uberTrips = normalizeUberTrips(input.route.uberTrips);
  if (uberTrips.length) {
    lines.push(
      `Uber: ${formatMoneyBRL(totalUberAmount(uberTrips))} (${uberTrips.length} corrida${
        uberTrips.length === 1 ? "" : "s"
      })`,
    );
  }
  lines.push(
    `Status: ${
      completion === "verified"
        ? "Verificada"
        : completion === "completed"
          ? "Concluída"
          : "Em andamento"
    }${
      input.route.motoboyCompletedBy
        ? ` · ${input.route.motoboyCompletedBy}`
        : ""
    }`,
  );
  if (input.route.returnToStart) {
    lines.push("Retorno ao ponto de partida: sim");
  }
  if (input.retiradasDraft?.trim()) {
    lines.push("");
    lines.push("— Rascunho de retiradas —");
    lines.push(input.retiradasDraft.trim());
  }
  lines.push("");

  lines.push("— Partida —");
  lines.push(input.route.startAddress.trim() || "(sem endereço de partida)");
  lines.push("");

  lines.push("— Paradas —");
  if (!input.route.stops.length) {
    lines.push("(nenhuma)");
  } else {
    input.route.stops.forEach((stop, index) => {
      const kinds = resolveStopKinds(stop);
      const notes = resolveStopNotes(stop);
      const boxes = normalizeBoxes(stop.boxes);
      const kindLabel =
        kinds.includes("entrega") && kinds.includes("retirada")
          ? "Entrega e Retirada"
          : kinds.includes("retirada")
            ? "Retirada"
            : "Entrega";
      const title = motoboyStopTitle(index, stop.label, stop.address);
      lines.push(`${index + 1}. ${title}`);
      lines.push(`   Endereço: ${stop.address}`);
      if (stop.complement?.trim()) {
        lines.push(`   Complemento: ${stop.complement.trim()}`);
      }
      lines.push(
        `   Horário: ${formatHoursLabel(normalizeHoursPeriods(stop.hours))}`,
      );
      lines.push(`   Tipo: ${kindLabel}`);
      if (boxes > 0) {
        lines.push(
          `   Caixas: ${boxes} ${boxes === 1 ? "caixa" : "caixas"}`,
        );
      }
      if (notes.entrega) lines.push(`   Obs. entrega: ${notes.entrega}`);
      if (notes.retirada) lines.push(`   Obs. retirada: ${notes.retirada}`);
      if (stop.whatsapp?.trim()) {
        lines.push(`   WhatsApp: ${stop.whatsapp.trim()}`);
      }
      const out = outcomeText(stop.visitOutcome);
      if (out) lines.push(`   Resultado: ${out}`);
      lines.push("");
    });
  }

  if (input.route.returnToStart && input.route.startAddress.trim()) {
    lines.push("— Retorno —");
    lines.push(input.route.startAddress.trim());
    lines.push("");
  }

  if (uberTrips.length) {
    lines.push("— Uber —");
    uberTrips.forEach((trip, index) => {
      lines.push(
        `${index + 1}. ${formatMoneyBRL(trip.amount)} · ${stopKindsLabel(trip.kinds)}`,
      );
    });
    lines.push("");
  }

  if (input.route.motoboyReport?.trim()) {
    lines.push("— Relatório do motoboy —");
    lines.push(input.route.motoboyReport.trim());
    lines.push("");
  }
  if (input.route.adminReport?.trim()) {
    lines.push("— Relatório do administrador —");
    lines.push(input.route.adminReport.trim());
    lines.push("");
  }

  lines.push("— Rotaz");
  return lines.join("\n");
}

export function printDayRoutePdf(input: {
  date: string;
  route: DayRoute;
  motoboys: Motoboy[];
  pricePerKm: number;
  /** Rascunho geral de retiradas (empresa). */
  retiradasDraft?: string;
}): void {
  const dayLabel = formatDateLabel(input.date);
  const fileName = dayRouteFileName(input.date);
  const motoboy = input.motoboys.find((m) => m.id === input.route.motoboyId);
  const rate =
    Number.isFinite(input.pricePerKm) && input.pricePerKm > 0
      ? input.pricePerKm
      : DEFAULT_PRICE_PER_KM;
  const fare = input.route.totalKm * rate;
  const boxesSum = totalBoxes(input.route.stops);
  const uberTripsPdf = normalizeUberTrips(input.route.uberTrips);
  const uberTotalPdf = totalUberAmount(uberTripsPdf);
  const generatedAt = new Date().toLocaleString("pt-BR");

  const startPoint = pointFromCoords(
    input.route.startLat,
    input.route.startLng,
    input.route.startAddress,
  );
  const stopPoints = input.route.stops.map((s) =>
    pointFromCoords(s.lat, s.lng, s.address),
  );

  const fullRouteUrl =
    input.route.startAddress.trim() && input.route.stops.length
      ? googleMapsDirectionsUrl(startPoint, stopPoints, {
          returnToStart: input.route.returnToStart,
        })
      : null;

  const stopsHtml = input.route.stops
    .map((stop, index) => {
      const kinds = resolveStopKinds(stop);
      const notes = resolveStopNotes(stop);
      const boxes = normalizeBoxes(stop.boxes);
      const point = pointFromCoords(stop.lat, stop.lng, stop.address);
      const complement = stop.complement?.trim();
      const hoursLabel = formatHoursLabel(normalizeHoursPeriods(stop.hours));
      const tags = [
        kinds.includes("entrega")
          ? `<span class="tag entrega">Entrega</span>`
          : "",
        kinds.includes("retirada")
          ? `<span class="tag retirada">Retirada</span>`
          : "",
        boxes > 0
          ? `<span class="boxes-qty">${boxes} ${
              boxes === 1 ? "caixa a entregar" : "caixas a entregar"
            }</span>`
          : "",
      ]
        .filter(Boolean)
        .join(" ");

      const notesHtml = [
        notes.entrega
          ? `<div class="notes"><strong>Obs. entrega:</strong> ${esc(
              notes.entrega,
            ).replace(/\n/g, "<br/>")}</div>`
          : "",
        notes.retirada
          ? `<div class="notes"><strong>Obs. retirada:</strong> ${esc(
              notes.retirada,
            ).replace(/\n/g, "<br/>")}</div>`
          : "",
      ].join("");

      return `
        <article class="stop-card">
          <div class="num">${index + 1}</div>
          <div class="stop-body">
            <div class="stop-row">
              <div class="stop-info">
                <div class="title">${esc(motoboyStopTitle(index, stop.label, stop.address))}</div>
                <div class="addr">${esc(stop.address)}</div>
                ${
                  complement
                    ? `<div class="extra"><strong>Complemento:</strong> ${esc(complement)}</div>`
                    : ""
                }
                <div class="extra"><strong>Horário:</strong> ${esc(hoursLabel)}</div>
                <div class="meta">${tags}</div>
                ${notesHtml}
                ${navButtonsHtml(
                  googleMapsNavigateToUrl(point),
                  wazeNavigateUrl(point),
                  "Maps",
                  "Waze",
                )}
              </div>
              <div class="stop-sign">
                <div class="sign-label">Assinatura</div>
                <div class="sign-box"></div>
                <div class="sign-hint">Nome / carimbo</div>
              </div>
            </div>
          </div>
        </article>`;
    })
    .join("");

  const returnCard = input.route.returnToStart
    ? `
      <article class="stop-card">
        <div class="num">R</div>
        <div class="stop-body">
          <div class="title">Retorno ao ponto de partida</div>
          <div class="addr">${esc(input.route.startAddress || "—")}</div>
          <div class="meta"><span class="tag retorno">Retorno</span></div>
          ${navButtonsHtml(
            googleMapsNavigateToUrl(startPoint),
            wazeNavigateUrl(startPoint),
            "Maps",
            "Waze",
          )}
        </div>
      </article>`
    : "";

  const body = `
  <header class="brand-head">
    <div class="brand-mark">${LOGO_SVG.replace('width="40" height="40"', 'width="28" height="28"')}</div>
    <div class="brand-text">
      <div class="brand-name">Rotaz</div>
      <h1>Rota · ${esc(dayLabel)}</h1>
      <p class="sub">${esc(generatedAt)}</p>
    </div>
  </header>

  ${
    fullRouteUrl
      ? `<div class="route-cta">
          <a class="nav-btn maps" href="${esc(fullRouteUrl)}" target="_blank" rel="noreferrer">
            Rota completa · Maps
          </a>
          ${
            input.route.stops[0]
              ? `<a class="nav-btn waze" href="${esc(
                  wazeNavigateUrl(
                    pointFromCoords(
                      input.route.stops[0].lat,
                      input.route.stops[0].lng,
                      input.route.stops[0].address,
                    ),
                  ),
                )}" target="_blank" rel="noreferrer">
                  Waze · 1ª
                </a>`
              : ""
          }
        </div>`
      : ""
  }

  <div class="boxes-banner">
    <span>Caixas a entregar</span>
    <strong class="boxes-qty">${boxesSum}</strong>
  </div>

  ${
    input.retiradasDraft?.trim()
      ? `<div class="draft-box"><strong>Rascunho de retiradas</strong><p>${esc(
          input.retiradasDraft.trim(),
        )}</p></div>`
      : ""
  }

  <div class="grid">
    <div>
      <strong>Motoboy</strong>${esc(motoboy?.name ?? "Não atribuído")}
      ${
        motoboy?.pixKey?.trim()
          ? `<div class="pix-key"><strong>Chave PIX</strong>${esc(motoboy.pixKey.trim())}</div>`
          : ""
      }
    </div>
    <div><strong>Paradas</strong>${input.route.stops.length}${
      input.route.returnToStart ? " + retorno" : ""
    }</div>
    <div><strong>Km estimado</strong>${esc(formatKm(input.route.totalKm))}</div>
    <div><strong>Valor estimado</strong>${esc(formatMoneyBRL(fare))} (${esc(
      formatMoneyBRL(rate),
    )}/km)</div>
    ${
      uberTripsPdf.length
        ? `<div><strong>Uber</strong>${esc(formatMoneyBRL(uberTotalPdf))} · ${
            uberTripsPdf.length
          } corrida${uberTripsPdf.length === 1 ? "" : "s"}</div>`
        : ""
    }
    <div style="grid-column:1/-1"><strong>Partida</strong>${esc(
      input.route.startAddress || "—",
    )}</div>
  </div>

  ${
    uberTripsPdf.length
      ? `<div class="uber-box"><strong>Uber do dia</strong>${uberTripsPdf
          .map(
            (trip, index) =>
              `<div class="uber-line"><span>Uber ${index + 1}</span><strong>${esc(
                formatMoneyBRL(trip.amount),
              )}</strong><em>${esc(stopKindsLabel(trip.kinds))}</em></div>`,
          )
          .join("")}</div>`
      : ""
  }

  <div class="stops-list">
    <article class="stop-card">
      <div class="num">P</div>
      <div class="stop-body">
        <div class="title">Ponto de partida</div>
        <div class="addr">${esc(input.route.startAddress || "—")}</div>
        ${
          input.route.startAddress.trim()
            ? navButtonsHtml(
                googleMapsNavigateToUrl(startPoint),
                wazeNavigateUrl(startPoint),
                "Maps",
                "Waze",
              )
            : ""
        }
      </div>
    </article>
    ${stopsHtml}
    ${returnCard}
  </div>

  <div class="fare">
    <strong>Valor estimado:</strong> ${esc(formatMoneyBRL(fare))}
    (${esc(formatKm(input.route.totalKm))} × ${esc(formatMoneyBRL(rate))}/km)
    ${
      uberTripsPdf.length
        ? ` · <strong>Uber:</strong> ${esc(formatMoneyBRL(uberTotalPdf))}`
        : ""
    }
    <span class="disclaimer"> — estimativa; o valor real pode variar.</span>
  </div>`;

  const styles = `
    @page { size: A4; margin: 8mm; }
    body { font-size: 9.5pt; line-height: 1.25; padding: 6px; }
    .brand-head {
      display: flex; align-items: center; gap: 8px;
      margin: 0 0 6px; padding-bottom: 5px;
      border-bottom: 1.5px solid #0d6e7a;
    }
    .brand-mark { flex-shrink: 0; line-height: 0; }
    .brand-mark svg { display: block; width: 28px; height: 28px; }
    .brand-name {
      font-size: 9pt; font-weight: 800; letter-spacing: 0.03em;
      color: #0d6e7a; margin: 0;
    }
    h1 { font-size: 12pt; margin: 0; line-height: 1.15; }
    .sub { color: #4a5b66; margin: 0; font-size: 7.5pt; }
    .route-cta {
      display: flex; flex-wrap: wrap; gap: 5px; align-items: center;
      margin: 0 0 6px; padding: 5px 7px;
      border: 1px solid #0d6e7a; border-radius: 5px; background: #eef9fb;
      break-inside: avoid; page-break-inside: avoid;
    }
    .nav-btns {
      display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px;
    }
    .nav-btn {
      display: inline-block; text-decoration: none; font-weight: 700;
      font-size: 7.5pt; padding: 3px 7px; border-radius: 4px;
      border: 1px solid transparent; color: #fff !important;
      -webkit-print-color-adjust: exact; print-color-adjust: exact;
    }
    .nav-btn.maps { background: #1a73e8; border-color: #1557b0; }
    .nav-btn.waze { background: #33c3f0; border-color: #1a9ec4; color: #062028 !important; }
    .boxes-banner {
      display: flex; align-items: center; justify-content: space-between;
      gap: 8px; margin: 0 0 6px; padding: 5px 8px;
      border: 1.5px solid #111; border-radius: 5px; background: #f7f7f7;
    }
    .boxes-banner span {
      font-size: 8pt; text-transform: uppercase; letter-spacing: 0.04em;
      font-weight: 700; color: #111;
    }
    .boxes-qty {
      color: #000 !important;
      font-weight: 800;
      font-size: 12pt;
    }
    .boxes-banner .boxes-qty { font-size: 14pt; }
    .grid {
      display: grid; grid-template-columns: 1fr 1fr; gap: 3px 10px;
      margin-bottom: 6px; border: 1px solid #c9d3d9; padding: 5px 7px; border-radius: 4px;
      font-size: 9pt;
    }
    .grid div strong {
      display: inline; font-size: 7pt; text-transform: uppercase;
      letter-spacing: 0.03em; color: #5a6b75; font-weight: 600;
      margin-right: 0.35rem;
    }
    .pix-key {
      margin-top: 2px; padding-top: 2px;
      border-top: 1px dashed #c9d3d9;
      word-break: break-all; font-size: 8pt;
    }
    .draft-box {
      margin: 0 0 6px; padding: 5px 7px; border-radius: 4px;
      border: 1px solid #e0a84a; background: #fff8eb;
    }
    .draft-box strong {
      display: block; font-size: 7pt; text-transform: uppercase;
      letter-spacing: 0.03em; color: #9a6200; margin-bottom: 2px;
    }
    .draft-box p {
      margin: 0; white-space: pre-wrap; color: #1a2a33; font-size: 8.5pt;
      line-height: 1.25;
    }
    .uber-box {
      margin: 0 0 6px; padding: 5px 7px; border-radius: 4px;
      border: 1px solid #c5dce1; background: #f7fcfd;
    }
    .uber-box > strong {
      display: block; font-size: 7pt; text-transform: uppercase;
      letter-spacing: 0.03em; color: #0d6e7a; margin-bottom: 3px;
    }
    .uber-line {
      display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline;
      font-size: 8.5pt; padding: 1px 0;
    }
    .uber-line em { font-style: normal; color: #0d6e7a; font-weight: 700; }
    .stops-list { display: flex; flex-direction: column; gap: 0; }
    .stop-card {
      display: flex; gap: 5px; align-items: flex-start;
      padding: 4px 0;
      border-bottom: 1px solid #dde4e8;
      break-inside: avoid;
      page-break-inside: avoid;
      -webkit-column-break-inside: avoid;
    }
    .stop-card .num {
      width: 18px; flex-shrink: 0;
      font-weight: 700; color: #0d6e7a; padding-top: 1px; font-size: 9pt;
    }
    .stop-body { flex: 1; min-width: 0; }
    .title { font-weight: 700; font-size: 9.5pt; line-height: 1.2; }
    .addr { color: #334650; margin-top: 1px; font-size: 8.5pt; line-height: 1.25; }
    .extra { margin-top: 1px; font-size: 8pt; color: #1a2a33; line-height: 1.25; }
    .meta { margin-top: 2px; display: flex; flex-wrap: wrap; gap: 3px; align-items: center; }
    .tag {
      display: inline-block; border-radius: 3px;
      padding: 0 5px; font-size: 7pt; text-transform: uppercase;
      letter-spacing: 0.02em; font-weight: 700; line-height: 1.5;
    }
    .tag.entrega {
      color: #0a7a2f;
      border: 1px solid #0a7a2f;
      background: #e8f8ee;
    }
    .tag.retirada {
      color: #c45a00;
      border: 1px solid #c45a00;
      background: #fff0e4;
    }
    .tag.retorno {
      color: #0d6e7a;
      border: 1px solid #9bb0ba;
    }
    .meta .boxes-qty { font-size: 9pt; }
    .notes {
      margin-top: 2px; padding: 2px 5px; background: #f3f7f9;
      border-left: 2px solid #0d6e7a; font-size: 8pt; white-space: pre-wrap;
      line-height: 1.25;
    }
    .stop-row {
      display: flex; gap: 6px; align-items: stretch;
    }
    .stop-info { flex: 1; min-width: 0; }
    .stop-sign {
      width: 108px; flex-shrink: 0;
      border: 1px solid #9bb0ba; border-radius: 4px;
      padding: 4px; background: #fafcfd;
      display: flex; flex-direction: column;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .sign-label {
      font-size: 6.5pt; font-weight: 700; text-transform: uppercase;
      letter-spacing: 0.03em; color: #5a6b75; margin-bottom: 2px;
    }
    .sign-box {
      flex: 1; min-height: 28px;
      border-bottom: 1px solid #334650; margin: 2px 0 3px;
    }
    .sign-hint {
      font-size: 6pt; color: #7a8b94; text-align: center;
    }
    .fare {
      margin-top: 6px; padding: 5px 7px;
      border: 1px solid #c9d3d9; border-radius: 4px;
      font-size: 9pt;
      break-inside: avoid; page-break-inside: avoid;
    }
    .disclaimer { font-size: 7.5pt; color: #5a6b75; }
  `;

  printHtmlDocument(fileName, body, styles, {
    fileName,
    fitOnePage: false,
  });
}
