import { useState } from "react";
import { resolvePresetStart } from "../../lib/labels";
import type { AppData } from "../../lib/types";
import {
  AddressLookupField,
  type ResolvedPlace,
} from "./AddressLookupField";

type Props = {
  data: AppData;
  onChange: (next: AppData) => void;
};

export function ValuesAdmin({ data, onChange }: Props) {
  const seed = resolvePresetStart(data);
  const [resolved, setResolved] = useState<ResolvedPlace | null>(() =>
    seed.address.trim() && seed.lat != null && seed.lng != null
      ? {
          address: seed.address.trim(),
          lat: seed.lat,
          lng: seed.lng,
        }
      : null,
  );
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  function save() {
    setErr("");
    if (
      !resolved?.address.trim() ||
      resolved.lat == null ||
      resolved.lng == null ||
      Number.isNaN(resolved.lat) ||
      Number.isNaN(resolved.lng)
    ) {
      setErr("Busque e confirme o endereço no mapa antes de salvar.");
      return;
    }
    onChange({
      ...data,
      presetStartAddress: resolved.address.trim(),
      presetStartLat: resolved.lat,
      presetStartLng: resolved.lng,
    });
    setMsg("Partida padrão salva com ponto no mapa.");
  }

  function clearPreset() {
    setErr("");
    setResolved(null);
    onChange({
      ...data,
      presetStartAddress: "",
      presetStartLat: null,
      presetStartLng: null,
    });
    setMsg("Partida padrão removida.");
  }

  function saveDefaultMotoboy(id: string) {
    onChange({
      ...data,
      defaultMotoboyId: id || null,
    });
    setMsg(
      id
        ? "Motoboy padrão salvo — virá pré-selecionado nas rotas."
        : "Motoboy padrão removido.",
    );
  }

  return (
    <section className="panel">
      <h2>Partida e motoboy padrão</h2>
      <p className="lede">
        Endereço de partida e motoboy usados em novas rotas. O valor por km fica
        no perfil de cada motoboy.
      </p>

      <div className="form-grid">
        <div className="field">
          <label>Partida padrão</label>
          <AddressLookupField
            idPrefix="preset-start"
            initialAddress={seed.address}
            initialLat={seed.lat}
            initialLng={seed.lng}
            resetKey={seed.address}
            onResolved={setResolved}
          />
        </div>

        {resolved?.address ? (
          <p className="hint">
            Selecionado: <strong>{resolved.address}</strong>
          </p>
        ) : null}

        <div className="row-actions">
          <button type="button" className="btn primary" onClick={save}>
            Salvar partida
          </button>
          {seed.address.trim() || resolved?.address ? (
            <button type="button" className="btn ghost" onClick={clearPreset}>
              Limpar partida
            </button>
          ) : null}
        </div>

        <div className="field">
          <label htmlFor="default-motoboy">Motoboy padrão</label>
          <select
            id="default-motoboy"
            value={data.defaultMotoboyId || ""}
            onChange={(e) => saveDefaultMotoboy(e.target.value)}
          >
            <option value="">Nenhum (escolher a cada rota)</option>
            {data.motoboys.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.company ? ` · ${m.company}` : ""}
              </option>
            ))}
          </select>
          <p className="hint" style={{ marginTop: "0.35rem" }}>
            Em dias sem motoboy atribuído, este nome já vem marcado no editor.
          </p>
        </div>

        {err ? <div className="status err">{err}</div> : null}
        {msg ? <div className="status ok">{msg}</div> : null}
      </div>
    </section>
  );
}
