import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { createHash, randomBytes } from "node:crypto";

function sbAdmin() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function hashCode(code: string) {
  return createHash("sha256").update(code.trim().toUpperCase()).digest("hex");
}

function makeAccessCode() {
  // Senha provisória de 4 dígitos (1º acesso)
  return String(1000 + (randomBytes(2).readUInt16BE(0) % 9000));
}

function syntheticEmail(username: string) {
  const u =
    username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, "") || "moto";
  return `moto.${u}@lambda-flow.app`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Use POST" });
  }

  const sb = sbAdmin();
  if (!sb) {
    return res.status(503).json({
      ok: false,
      error: "Servidor sem SUPABASE_SERVICE_ROLE_KEY.",
    });
  }

  const body =
    typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const action = String(body.action || "provision");

  try {
    if (action === "resolve-login") {
      const login = String(body.login || "").trim();
      if (!login) {
        return res.status(400).json({ ok: false, error: "Informe usuário ou e-mail." });
      }
      if (login.includes("@")) {
        return res.status(200).json({ ok: true, email: login.toLowerCase() });
      }
      const { data } = await sb
        .from("profiles")
        .select("email, username")
        .ilike("username", login)
        .maybeSingle();
      if (!data?.email) {
        const moto = await sb
          .from("motoboys")
          .select("email, username")
          .ilike("username", login)
          .maybeSingle();
        if (!moto.data?.email) {
          return res.status(404).json({
            ok: false,
            error: "Usuário não encontrado.",
          });
        }
        return res.status(200).json({
          ok: true,
          email: String(moto.data.email).toLowerCase(),
        });
      }
      return res.status(200).json({
        ok: true,
        email: String(data.email).toLowerCase(),
      });
    }

    if (action === "first-access") {
      const login = String(body.login || "").trim();
      const accessCode = String(body.accessCode || "").trim().toUpperCase();
      const password = String(body.password || "");
      if (!login || !accessCode || password.length < 6) {
        return res.status(400).json({
          ok: false,
          error: "Informe usuário/e-mail, código de 1º acesso e senha (mín. 6).",
        });
      }

      let motoboyQuery = sb.from("motoboys").select("*");
      if (login.includes("@")) {
        motoboyQuery = motoboyQuery.ilike("email", login);
      } else {
        motoboyQuery = motoboyQuery.ilike("username", login);
      }
      const { data: moto, error: motoErr } = await motoboyQuery.maybeSingle();
      if (motoErr || !moto) {
        return res.status(404).json({ ok: false, error: "Motoboy não encontrado." });
      }
      if (moto.password_set) {
        return res.status(400).json({
          ok: false,
          error: "Senha já definida. Faça login normalmente.",
        });
      }
      const hash = hashCode(accessCode);
      if (!moto.access_code_hash || moto.access_code_hash !== hash) {
        return res.status(403).json({ ok: false, error: "Código de 1º acesso inválido." });
      }
      if (
        moto.access_code_expires_at &&
        new Date(moto.access_code_expires_at).getTime() < Date.now()
      ) {
        return res.status(403).json({ ok: false, error: "Código expirado. Peça um novo ao admin." });
      }

      const email =
        String(moto.email || "").toLowerCase() ||
        syntheticEmail(String(moto.username || login));
      if (!email) {
        return res.status(400).json({
          ok: false,
          error: "Motoboy sem usuário cadastrado.",
        });
      }

      let userId = moto.user_id as string | null;
      if (!userId) {
        const created = await sb.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: {
            full_name: moto.name,
            role: "motoboy",
            motoboy_id: moto.id,
            username: moto.username,
          },
        });
        if (created.error) throw created.error;
        userId = created.data.user?.id || null;
      } else {
        const upd = await sb.auth.admin.updateUserById(userId, {
          password,
          email_confirm: true,
        });
        if (upd.error) throw upd.error;
      }
      if (!userId) throw new Error("Falha ao criar usuário.");

      await sb.from("profiles").upsert({
        user_id: userId,
        role: "motoboy",
        company_id: moto.company_id || null,
        motoboy_id: moto.id,
        full_name: moto.name || "",
        email,
        username: moto.username || null,
        must_set_password: false,
      });

      await sb
        .from("motoboys")
        .update({
          user_id: userId,
          password_set: true,
          access_code_hash: null,
          access_code_expires_at: null,
        })
        .eq("id", moto.id);

      return res.status(200).json({
        ok: true,
        email,
        message: "Senha criada. Entre com usuário/e-mail e a senha.",
      });
    }

    if (action === "admin-set-password") {
      const motoboyId = String(body.motoboyId || "");
      const newPassword = String(body.newPassword || "");
      if (!motoboyId || newPassword.length < 6) {
        return res.status(400).json({
          ok: false,
          error: "Informe o motoboy e a nova senha (mín. 6).",
        });
      }
      const { data: moto } = await sb
        .from("motoboys")
        .select("*")
        .eq("id", motoboyId)
        .maybeSingle();
      if (!moto) {
        return res.status(404).json({ ok: false, error: "Motoboy não encontrado." });
      }

      const username = String(moto.username || "").trim().toLowerCase();
      const name = String(moto.name || "").trim();
      const email =
        String(moto.email || "").trim().toLowerCase() ||
        (username ? syntheticEmail(username) : "");

      let userId = (moto.user_id as string) || null;
      if (!userId) {
        if (!email) {
          return res.status(400).json({
            ok: false,
            error: "Cadastre o usuário do motoboy antes de criar a senha.",
          });
        }
        const created = await sb.auth.admin.createUser({
          email,
          password: newPassword,
          email_confirm: true,
          user_metadata: {
            full_name: name,
            role: "motoboy",
            motoboy_id: motoboyId,
            username: username || undefined,
          },
        });
        if (created.error) {
          if (/already|registered|exists/i.test(created.error.message)) {
            const listed = await sb.auth.admin.listUsers({ perPage: 200 });
            const found = listed.data?.users?.find(
              (u) => u.email?.toLowerCase() === email,
            );
            if (!found?.id) throw created.error;
            userId = found.id;
            const updExist = await sb.auth.admin.updateUserById(userId, {
              password: newPassword,
              email_confirm: true,
            });
            if (updExist.error) throw updExist.error;
          } else {
            throw created.error;
          }
        } else {
          userId = created.data.user?.id || null;
        }
      } else {
        const upd = await sb.auth.admin.updateUserById(userId, {
          password: newPassword,
        });
        if (upd.error) throw upd.error;
      }

      if (!userId) throw new Error("Falha ao criar usuário do motoboy.");

      await sb.from("profiles").upsert({
        user_id: userId,
        role: "motoboy",
        company_id: moto.company_id || null,
        motoboy_id: motoboyId,
        full_name: name,
        email: email || null,
        username: username || null,
        must_set_password: false,
      });

      await sb
        .from("motoboys")
        .update({
          user_id: userId,
          password_set: true,
          access_code_hash: null,
          access_code_expires_at: null,
        })
        .eq("id", motoboyId);

      return res.status(200).json({
        ok: true,
        message:
          "Senha definida pelo admin. Ela não fica visível depois de salva. O motoboy pode alterá-la no perfil.",
      });
    }

    if (action === "reset-all-logins") {
      const companyId = String(body.companyId || "").trim();
      if (!companyId) {
        return res.status(400).json({
          ok: false,
          error: "Informe companyId para zerar só os motoboys desta empresa.",
        });
      }
      const { data: motos, error: listErr } = await sb
        .from("motoboys")
        .select("id, user_id, email, username, name")
        .eq("company_id", companyId);
      if (listErr) throw listErr;

      const deletedUsers: string[] = [];
      for (const m of motos || []) {
        const uid = m.user_id as string | null;
        if (uid) {
          const del = await sb.auth.admin.deleteUser(uid);
          if (!del.error) deletedUsers.push(uid);
        }
      }

      // Perfis de motoboy desta empresa
      const { data: motoProfiles } = await sb
        .from("profiles")
        .select("user_id")
        .eq("role", "motoboy")
        .eq("company_id", companyId);
      for (const p of motoProfiles || []) {
        const uid = String(p.user_id);
        if (!deletedUsers.includes(uid)) {
          await sb.auth.admin.deleteUser(uid);
          deletedUsers.push(uid);
        }
      }
      await sb
        .from("profiles")
        .delete()
        .eq("role", "motoboy")
        .eq("company_id", companyId);

      const clear = await sb
        .from("motoboys")
        .update({
          email: null,
          username: null,
          user_id: null,
          password_set: false,
          access_code_hash: null,
          access_code_expires_at: null,
        })
        .eq("company_id", companyId);
      if (clear.error && /column|email|username/i.test(clear.error.message)) {
        return res.status(500).json({
          ok: false,
          error:
            "Rode supabase/migration_motoboy_accounts.sql antes de zerar acessos.",
          detail: clear.error.message,
        });
      }
      if (clear.error) throw clear.error;

      await sb
        .from("invite_codes")
        .update({ active: false })
        .eq("role", "motoboy")
        .eq("company_id", companyId);

      return res.status(200).json({
        ok: true,
        cleared: (motos || []).length,
        deletedAuthUsers: deletedUsers.length,
        message:
          "Acessos de motoboy zerados. Ficaram só os nomes — cadastre e-mail/usuário e gere o 1º acesso.",
      });
    }

    if (action === "reset-one-login") {
      const motoboyId = String(body.motoboyId || "");
      if (!motoboyId) {
        return res.status(400).json({ ok: false, error: "Informe o motoboy." });
      }
      const { data: moto } = await sb
        .from("motoboys")
        .select("*")
        .eq("id", motoboyId)
        .maybeSingle();
      if (!moto) {
        return res.status(404).json({ ok: false, error: "Motoboy não encontrado." });
      }
      const userId = moto.user_id as string | null;
      if (userId) {
        await sb.from("profiles").delete().eq("user_id", userId);
        await sb.auth.admin.deleteUser(userId);
      }
      const up = await sb
        .from("motoboys")
        .update({
          user_id: null,
          password_set: false,
          access_code_hash: null,
          access_code_expires_at: null,
          // Mantém username/telefone; e-mail sintético pode permanecer
        })
        .eq("id", motoboyId);
      if (up.error) throw up.error;
      return res.status(200).json({
        ok: true,
        message:
          "Acesso deste motoboy resetado. Gere um novo 1º acesso (senha de 4 dígitos).",
      });
    }

    // provision / regenerate access code
    const motoboyId = String(body.motoboyId || "");
    const name = String(body.name || "").trim();
    const username = String(body.username || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]/g, "");
    const phone = String(body.phone || "").trim();
    const emailRaw = String(body.email || "").trim().toLowerCase();
    const email = emailRaw || (username ? syntheticEmail(username) : "");

    if (!motoboyId || !name || !phone) {
      return res.status(400).json({
        ok: false,
        error: "Informe motoboyId, nome e celular.",
      });
    }
    if (!email) {
      return res.status(400).json({
        ok: false,
        error: "Informe o e-mail do motoboy (usuário é opcional).",
      });
    }

    const accessCode = makeAccessCode();
    const expires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const { data: existing } = await sb
      .from("motoboys")
      .select("user_id,password_set,company_id")
      .eq("id", motoboyId)
      .maybeSingle();

    let userId = (existing?.user_id as string) || null;
    const motoboyCompanyId = (existing?.company_id as string) || null;
    // Senha provisória no Auth = 4 dígitos repetidos (mín. 6 no Supabase)
    const tempAuthPassword = `${accessCode}${accessCode}`;
    if (!userId) {
      const created = await sb.auth.admin.createUser({
        email,
        password: tempAuthPassword,
        email_confirm: true,
        user_metadata: {
          full_name: name,
          role: "motoboy",
          motoboy_id: motoboyId,
          username,
          must_set_password: true,
        },
      });
      if (created.error) {
        if (/already|registered|exists/i.test(created.error.message)) {
          const listed = await sb.auth.admin.listUsers({ perPage: 200 });
          const found = listed.data?.users?.find(
            (u) => u.email?.toLowerCase() === email,
          );
          userId = found?.id || null;
          if (!userId) throw created.error;
          const upd = await sb.auth.admin.updateUserById(userId, {
            password: tempAuthPassword,
            email_confirm: true,
          });
          if (upd.error) throw upd.error;
        } else {
          throw created.error;
        }
      } else {
        userId = created.data.user?.id || null;
      }
    } else {
      const upd = await sb.auth.admin.updateUserById(userId, {
        password: tempAuthPassword,
        email_confirm: true,
        email,
      });
      if (upd.error) throw upd.error;
    }

    if (!userId) throw new Error("Não foi possível criar o usuário.");

    await sb.from("profiles").upsert({
      user_id: userId,
      role: "motoboy",
      company_id: motoboyCompanyId,
      motoboy_id: motoboyId,
      full_name: name,
      email,
      username,
      must_set_password: true,
    });

    const patch: Record<string, unknown> = {
      name,
      email,
      username,
      phone: phone || null,
      user_id: userId,
      password_set: false,
      access_code_hash: hashCode(accessCode),
      access_code_expires_at: expires,
    };
    const up = await sb.from("motoboys").update(patch).eq("id", motoboyId);
    if (up.error && /column|email|username|access_code/i.test(up.error.message)) {
      return res.status(500).json({
        ok: false,
        error:
          "Rode supabase/migration_motoboy_accounts.sql no Supabase e tente de novo.",
        detail: up.error.message,
      });
    }
    if (up.error) throw up.error;

    return res.status(200).json({
      ok: true,
      accessCode,
      expiresAt: expires,
      email,
      username,
      message:
        "1º acesso gerado. Entregue a senha de 4 dígitos ao motoboy — no 1º login ele cria a senha definitiva.",
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : "Falha na operação",
    });
  }
}
