"use client";

import { useEffect, useRef, useState } from "react";

const TZ = "America/Sao_Paulo";
/** Demo única de 5 min a partir do 1º load (dono Lambda). */
const DEMO_KEY = "lambda-anni-demo-until-v2";
const DEMO_MS = 5 * 60 * 1000;

function saoPauloDayHour(now = new Date()) {
  const day = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, day: "numeric" }).format(
      now,
    ),
  );
  const hour = Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: TZ,
      hour: "numeric",
      hour12: false,
    }).format(now),
  );
  const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return { day, hour: hour === 24 ? 0 : hour, dateKey };
}

function readDemoUntil(): number | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(DEMO_KEY);
  if (raw == null) {
    const until = Date.now() + DEMO_MS;
    localStorage.setItem(DEMO_KEY, String(until));
    return until;
  }
  const until = Number(raw);
  if (!Number.isFinite(until)) return null;
  return until > Date.now() ? until : null;
}

type Props = { enabled: boolean };

/**
 * Só para o usuário Lambda:
 * - dias 7 e 8: faixa fixa discreta
 * - dia 9: fogos + aviso a cada 1 hora
 * - demo: 5 min no 1º acesso (mesmo visual do dia 9)
 */
export function AnniversaryForLambda({ enabled }: Props) {
  const [phase, setPhase] = useState<"idle" | "teaser" | "day">("idle");
  const [teaserDay, setTeaserDay] = useState<7 | 8>(7);
  const [showHourly, setShowHourly] = useState(false);
  const [demoActive, setDemoActive] = useState(false);
  const [demoLeftSec, setDemoLeftSec] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) {
      setPhase("idle");
      setDemoActive(false);
      return;
    }

    function sync() {
      const demoUntil = readDemoUntil();
      const demoOn = Boolean(demoUntil && demoUntil > Date.now());
      setDemoActive(demoOn);
      if (demoOn && demoUntil) {
        setDemoLeftSec(Math.max(0, Math.ceil((demoUntil - Date.now()) / 1000)));
        setPhase("day");
        const slice = Math.floor(Date.now() / 90_000); // toast a cada ~1,5 min na demo
        const key = `lambda-wedding-demo-toast:${slice}`;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, "1");
          setShowHourly(true);
        }
        return;
      }

      const { day, hour, dateKey } = saoPauloDayHour();
      if (day === 9) {
        setPhase("day");
        const key = `lambda-wedding-toast:${dateKey}:${hour}`;
        if (!sessionStorage.getItem(key)) {
          sessionStorage.setItem(key, "1");
          setShowHourly(true);
        }
      } else if (day === 7 || day === 8) {
        setPhase("teaser");
        setTeaserDay(day);
        setShowHourly(false);
      } else {
        setPhase("idle");
        setShowHourly(false);
      }
    }

    sync();
    const id = window.setInterval(sync, 5_000);
    return () => window.clearInterval(id);
  }, [enabled]);

  useEffect(() => {
    if (!showHourly) return;
    const t = window.setTimeout(() => setShowHourly(false), 12_000);
    return () => window.clearTimeout(t);
  }, [showHourly]);

  useEffect(() => {
    if (phase !== "day" || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let disposed = false;
    let frame = 0;
    type Particle = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      color: string;
      size: number;
    };
    type Burst = { particles: Particle[] };
    const bursts: Burst[] = [];
    const colors = ["#22d3ee", "#f472b6", "#fbbf24", "#a78bfa", "#34d399", "#fb7185"];

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = window.innerWidth * dpr;
      canvas.height = window.innerHeight * dpr;
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener("resize", resize);

    function spawnBurst() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const cx = 40 + Math.random() * (w - 80);
      const cy = 60 + Math.random() * (h * 0.45);
      const particles: Particle[] = [];
      const n = 28 + Math.floor(Math.random() * 18);
      const color = colors[Math.floor(Math.random() * colors.length)]!;
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
        const speed = 1.2 + Math.random() * 3.2;
        particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * speed,
          vy: Math.sin(a) * speed,
          life: 1,
          color,
          size: 1.5 + Math.random() * 2.5,
        });
      }
      bursts.push({ particles });
      if (bursts.length > 8) bursts.shift();
    }

    let nextBurst = 0;
    const tick = (t: number) => {
      if (disposed) return;
      if (t >= nextBurst) {
        spawnBurst();
        nextBurst = t + 700 + Math.random() * 1400;
      }
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      for (const burst of bursts) {
        for (const p of burst.particles) {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.035;
          p.life -= 0.012;
          if (p.life <= 0) continue;
          ctx.globalAlpha = Math.max(0, p.life);
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, [phase]);

  if (!enabled || phase === "idle") return null;

  if (phase === "teaser") {
    return (
      <div className="lambda-anni-teaser" role="status">
        <span className="lambda-anni-dot" aria-hidden />
        {teaserDay === 7
          ? "Daqui a 2 dias: aniversário de casamento"
          : "Amanhã: aniversário de casamento"}
      </div>
    );
  }

  const mins = Math.floor(demoLeftSec / 60);
  const secs = demoLeftSec % 60;

  return (
    <>
      <canvas
        ref={canvasRef}
        className="lambda-anni-fireworks"
        aria-hidden
      />
      {demoActive ? (
        <div className="lambda-anni-teaser" role="status">
          <span className="lambda-anni-dot" aria-hidden />
          Demo · assim fica no dia 9 · {mins}:{String(secs).padStart(2, "0")}
        </div>
      ) : null}
      {showHourly ? (
        <div className="lambda-anni-toast" role="status">
          <strong>Aniversário de casamento</strong>
          <p>
            {demoActive
              ? "Demo do aviso horário do dia 9 — só você vê."
              : "Feliz data — com carinho, só para você."}
          </p>
          <button
            type="button"
            className="lambda-anni-dismiss"
            onClick={() => setShowHourly(false)}
          >
            Fechar
          </button>
        </div>
      ) : null}
    </>
  );
}
