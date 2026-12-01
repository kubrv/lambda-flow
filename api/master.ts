import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";

const LAMBDA_COMPANY_ID = "a0000000-0000-4000-8000-000000000001";

function sbAdmin() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function sbAnon() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const anon =
    process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !anon) return null;
  return createClient(url, anon, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function bearer(req: VercelRequest): string | null {
  const h = req.headers.authorization || req.headers.Authorization;
  if (typeof h !== "string") return null;
  const m = h.match(/^Bearer\s+(.+)$/i);
  return m?.[1]?.trim() || null;
}

async function requireLambdaAdmin(accessToken: string) {
  const anon = sbAnon();
  const admin = sbAdmin();
  if (!anon || !admin) {
    return { error: "Servidor sem Supabase.", status: 503 as const };
  }
  const { data: userData, error } = await anon.auth.getUser(accessToken);
  if (error || !userData.user) {
    return { error: "Faça login.", status: 401 as const };
  }
  const { data: profile } = await admin
    .from("profiles")
    .select("role,company_id")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (
    !profile ||
    profile.role !== "company" ||
    profile.company_id !== LAMBDA_COMPANY_ID
  ) {
    return { error: "Apenas o Painel Master Lambda.", status: 403 as const };
  }
  return { userId: userData.user.id, admin };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const action =
    (typeof req.query.action === "string" && req.query.action) ||
    (typeof req.body === "object" && req.body && (req.body as { action?: string }).action) ||
    "settings";

  // Público: status de manutenção (landing / gate)
  if (req.method === "GET" && action === "public-settings") {
    const sb = sbAdmin() || sbAnon();
    if (!sb) return res.status(503).json({ ok: false, error: "Sem Supabase." });
    const { data } = await sb
      .from("site_settings")
      .select("maintenance,maintenance_message,contact_whatsapp")
      .eq("id", "global")
      .maybeSingle();
    return res.status(200).json({
      ok: true,
      maintenance: Boolean(data?.maintenance),
      message:
        data?.maintenance_message ||
        "Rotaz em manutenção. Já voltamos em breve.",
      whatsapp: data?.contact_whatsapp || "5511947200616",
    });
  }

  // Público: validar cupom no cadastro
  if (req.method === "POST" && action === "validate-coupon") {
    const sb = sbAdmin();
    if (!sb) return res.status(503).json({ ok: false, error: "Sem Supabase." });
    const body =
      typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const code = String(body.code || "")
      .trim()
      .toUpperCase();
    if (!code) {
      return res.status(400).json({ ok: false, error: "Informe o cupom." });
    }
    const { data: coupon } = await sb
      .from("plan_coupons")
      .select("*")
      .ilike("code", code)
      .maybeSingle();
    if (!coupon || !coupon.active) {
      return res.status(404).json({ ok: false, error: "Cupom inválido." });
    }
    if (coupon.uses >= coupon.max_uses) {
      return res.status(400).json({ ok: false, error: "Cupom esgotado." });
    }
    if (coupon.for_first_n) {
      const { count } = await sb
        .from("companies")
        .select("id", { count: "exact", head: true })
        .neq("id", LAMBDA_COMPANY_ID);
      if ((count || 0) >= coupon.for_first_n && coupon.uses === 0) {
        // ainda permite se uses < max — first_n is soft limit via max_uses
      }
    }
    return res.status(200).json({
      ok: true,
      code: coupon.code,
      percentOff: Number(coupon.percent_off),
      label: coupon.label,
      remaining: Math.max(0, coupon.max_uses - coupon.uses),
    });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Método inválido." });
  }

  const token = bearer(req);
  if (!token) {
    return res.status(401).json({ ok: false, error: "Sem autenticação." });
  }
  const auth = await requireLambdaAdmin(token);
  if ("error" in auth && auth.error) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }
  const sb = auth.admin!;

  const body =
    typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const act = String(body.action || action || "");

  if (act === "list-companies" || (req.method === "GET" && act === "list-companies")) {
    const { data: companies, error } = await sb
      .from("companies")
      .select(
        "id,name,slug,plan_price,plan_status,plan_paid_until,phone,address,plan_method,created_at,last_seen_at,owner_user_id",
      )
      .order("created_at", { ascending: false });
    if (error) {
      return res.status(500).json({ ok: false, error: error.message });
    }
    const ids = (companies || []).map((c) => c.id);
    const { data: profiles } = await sb
      .from("profiles")
      .select("company_id,email,full_name")
      .eq("role", "company")
      .in("company_id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
    const { data: payments } = await sb
      .from("payments")
      .select("company_id,method,status,paid_at,created_at")
      .order("created_at", { ascending: false });

    const now = Date.now();
    const day30 = 30 * 24 * 60 * 60 * 1000;
    const rows = (companies || []).map((c) => {
      const owner = (profiles || []).find((p) => p.company_id === c.id);
      const lastPay = (payments || []).find(
        (p) => p.company_id === c.id && p.status === "paid",
      );
      const paidUntil = c.plan_paid_until
        ? new Date(c.plan_paid_until).getTime()
        : 0;
      const active =
        c.plan_status === "active" && (!paidUntil || paidUntil > now);
      const lastSeen = c.last_seen_at
        ? new Date(c.last_seen_at).getTime()
        : c.created_at
          ? new Date(c.created_at).getTime()
          : 0;
      const inactive30 = !active || (lastSeen > 0 && now - lastSeen > day30);
      const daysLeft =
        paidUntil > now
          ? Math.ceil((paidUntil - now) / (24 * 60 * 60 * 1000))
          : 0;
      const clientDays = c.created_at
        ? Math.max(
            0,
            Math.floor(
              (now - new Date(c.created_at).getTime()) / (24 * 60 * 60 * 1000),
            ),
          )
        : 0;
      return {
        id: c.id,
        name: c.name,
        slug: c.slug,
        email: owner?.email || "",
        ownerName: owner?.full_name || "",
        phone: c.phone || "",
        address: c.address || "",
        planStatus: c.plan_status,
        planPrice: Number(c.plan_price || 40),
        planPaidUntil: c.plan_paid_until,
        daysLeft,
        planMethod: c.plan_method || lastPay?.method || "",
        active,
        inactive30,
        clientDays,
        createdAt: c.created_at,
        isLambda: c.id === LAMBDA_COMPANY_ID,
      };
    });
    return res.status(200).json({ ok: true, companies: rows });
  }

  if (act === "list-coupons") {
    const { data, error } = await sb
      .from("plan_coupons")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) return res.status(500).json({ ok: false, error: error.message });
    return res.status(200).json({ ok: true, coupons: data || [] });
  }

  if (act === "upsert-coupon") {
    const code = String(body.code || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "");
    if (!code) {
      return res.status(400).json({ ok: false, error: "Código obrigatório." });
    }
    const row = {
      code,
      label: String(body.label || "").trim() || code,
      percent_off: Number(body.percentOff ?? 100),
      max_uses: Math.max(1, Number(body.maxUses || 10)),
      active: body.active !== false,
      for_first_n: body.forFirstN ? Number(body.forFirstN) : null,
      notes: String(body.notes || "").trim() || null,
    };
    const { data, error } = await sb
      .from("plan_coupons")
      .upsert(row, { onConflict: "code" })
      .select()
      .maybeSingle();
    if (error) return res.status(500).json({ ok: false, error: error.message });
    return res.status(200).json({ ok: true, coupon: data });
  }

  if (act === "toggle-coupon") {
    const id = String(body.id || "");
    const { data: cur } = await sb
      .from("plan_coupons")
      .select("active")
      .eq("id", id)
      .maybeSingle();
    if (!cur) return res.status(404).json({ ok: false, error: "Cupom não encontrado." });
    const { error } = await sb
      .from("plan_coupons")
      .update({ active: !cur.active })
      .eq("id", id);
    if (error) return res.status(500).json({ ok: false, error: error.message });
    return res.status(200).json({ ok: true, active: !cur.active });
  }

  if (act === "get-settings") {
    const { data } = await sb
      .from("site_settings")
      .select("*")
      .eq("id", "global")
      .maybeSingle();
    return res.status(200).json({
      ok: true,
      settings: data || {
        maintenance: false,
        maintenance_message:
          "Rotaz em manutenção rápida. Já voltamos — fale conosco no WhatsApp.",
        contact_whatsapp: "5511947200616",
      },
    });
  }

  if (act === "set-maintenance") {
    const maintenance = Boolean(body.maintenance);
    const message = String(body.message || "").trim();
    const whatsapp = String(body.whatsapp || "").replace(/\D/g, "") || "5511947200616";
    const { error } = await sb.from("site_settings").upsert({
      id: "global",
      maintenance,
      maintenance_message:
        message ||
        "Rotaz em manutenção rápida. Já voltamos — fale conosco no WhatsApp se precisar.",
      contact_whatsapp: whatsapp,
      updated_at: new Date().toISOString(),
    });
    if (error) return res.status(500).json({ ok: false, error: error.message });
    return res.status(200).json({ ok: true, maintenance });
  }

  if (act === "create-company") {
    const companyName = String(body.companyName || "").trim();
    const ownerName = String(body.ownerName || "").trim();
    const email = String(body.email || "")
      .trim()
      .toLowerCase();
    const phone = String(body.phone || "").trim();
    const address = String(body.address || "").trim();
    const password = String(body.password || "");
    const planDays = Math.max(1, Math.min(3650, Number(body.planDays) || 30));
    const planPrice = Math.max(0, Number(body.planPrice) || 40);
    const planStatus =
      String(body.planStatus || "active") === "pending" ? "pending" : "active";

    if (!companyName || !ownerName || !email || password.length < 6) {
      return res.status(400).json({
        ok: false,
        error: "Preencha empresa, responsável, e-mail e senha (mín. 6).",
      });
    }

    function slugify(name: string) {
      return name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 48);
    }

    const baseSlug = slugify(companyName) || "empresa";
    const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;
    const planPaidUntil =
      planStatus === "active"
        ? new Date(Date.now() + planDays * 24 * 60 * 60 * 1000).toISOString()
        : null;

    let companyId: string | undefined;
    const insertFull = await sb
      .from("companies")
      .insert({
        name: companyName,
        slug,
        plan_price: planPrice,
        plan_status: planStatus,
        plan_paid_until: planPaidUntil,
        plan_method: "master",
        phone: phone || null,
        address: address || null,
      })
      .select("id")
      .single();

    if (insertFull.error) {
      if (/phone|address|plan_method|column/i.test(insertFull.error.message)) {
        const retry = await sb
          .from("companies")
          .insert({
            name: companyName,
            slug,
            plan_price: planPrice,
            plan_status: planStatus,
            plan_paid_until: planPaidUntil,
          })
          .select("id")
          .single();
        if (retry.error) {
          return res.status(500).json({ ok: false, error: retry.error.message });
        }
        companyId = retry.data.id;
      } else {
        return res
          .status(500)
          .json({ ok: false, error: insertFull.error.message });
      }
    } else {
      companyId = insertFull.data.id;
    }

    if (!companyId) {
      return res.status(500).json({ ok: false, error: "Empresa não criada." });
    }

    const created = await sb.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: ownerName,
        role: "company",
        company_id: companyId,
        phone,
      },
    });
    if (created.error) {
      await sb.from("companies").delete().eq("id", companyId);
      return res.status(400).json({ ok: false, error: created.error.message });
    }
    const userId = created.data.user?.id;
    if (!userId) {
      await sb.from("companies").delete().eq("id", companyId);
      return res.status(500).json({ ok: false, error: "Usuário não criado." });
    }

    await sb.from("profiles").upsert({
      user_id: userId,
      role: "company",
      company_id: companyId,
      full_name: ownerName,
      email,
    });
    await sb
      .from("companies")
      .update({ owner_user_id: userId })
      .eq("id", companyId);

    await sb.from("app_settings").upsert(
      {
        company_id: companyId,
        price_per_km: 2,
        retiradas_draft: "",
      },
      { onConflict: "company_id" },
    );

    const codeSuffix = Math.random().toString(36).slice(2, 8).toUpperCase();
    await sb.from("invite_codes").insert([
      {
        company_id: companyId,
        code: `ADM-${codeSuffix}`,
        role: "company",
        label: "Equipe",
        max_uses: 20,
        active: true,
      },
    ]);

    if (planStatus === "active") {
      await sb.from("payments").insert({
        company_id: companyId,
        amount: 0,
        method: "master",
        status: "paid",
        provider: "master",
        paid_at: new Date().toISOString(),
        raw: { source: "master", planDays },
      });
    }

    return res.status(200).json({
      ok: true,
      companyId,
      email,
      planStatus,
      planPaidUntil,
      planDays,
      inviteCode: `ADM-${codeSuffix}`,
    });
  }

  if (act === "extend-plan") {
    const companyId = String(body.companyId || "").trim();
    const days = Math.max(1, Math.min(3650, Number(body.days) || 30));
    if (!companyId) {
      return res.status(400).json({ ok: false, error: "Informe a empresa." });
    }
    const { data: cur, error: curErr } = await sb
      .from("companies")
      .select("id,plan_paid_until,plan_status")
      .eq("id", companyId)
      .maybeSingle();
    if (curErr || !cur) {
      return res.status(404).json({ ok: false, error: "Empresa não encontrada." });
    }
    const now = Date.now();
    const base = cur.plan_paid_until
      ? Math.max(now, new Date(cur.plan_paid_until).getTime())
      : now;
    const planPaidUntil = new Date(
      base + days * 24 * 60 * 60 * 1000,
    ).toISOString();
    const { error } = await sb
      .from("companies")
      .update({
        plan_status: "active",
        plan_paid_until: planPaidUntil,
      })
      .eq("id", companyId);
    if (error) return res.status(500).json({ ok: false, error: error.message });
    return res.status(200).json({ ok: true, planPaidUntil, days });
  }

  return res.status(400).json({ ok: false, error: `Ação desconhecida: ${act}` });
}
