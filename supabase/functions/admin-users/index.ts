// Gestión de administradores del panel con email y contraseña.
// Solo un admin puede crear, cambiar la contraseña de otro o quitar acceso. El registro público está cerrado.
import { CORS, json, requireAdmin } from "../_shared/env.ts";

const MIN = 8;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const admin = await requireAdmin(req);
  if (!admin) return json({ error: "No autorizado" }, 401, CORS);
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  const db = admin.db;

  // auth.admin no busca por email: recorremos la lista (pocos admins).
  const findUser = async () => {
    const { data, error } = await db.auth.admin.listUsers({ perPage: 1000 });
    if (error) throw error;
    return data.users.find((u) => u.email?.toLowerCase() === email) ?? null;
  };

  try {
    switch (body.action) {
      case "save": {
        if (!/^\S+@\S+\.\S+$/.test(email)) return json({ error: "Email no válido" }, 400, CORS);
        if (password.length < MIN) return json({ error: `La contraseña necesita al menos ${MIN} caracteres` }, 400, CORS);
        const existing = await findUser();
        if (existing) {
          const { error } = await db.auth.admin.updateUserById(existing.id, { password, email_confirm: true });
          if (error) throw error;
        } else {
          const { error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
          if (error) throw error;
        }
        const { error } = await db.from("admin_users").upsert({ email });
        if (error) throw error;
        return json({ ok: true, created: !existing }, 200, CORS);
      }
      case "remove": {
        if (email === admin.email) return json({ error: "No puedes quitarte el acceso a ti mismo" }, 400, CORS);
        const { count } = await db.from("admin_users").select("email", { count: "exact", head: true });
        if ((count ?? 0) <= 1) return json({ error: "Debe quedar al menos un administrador" }, 400, CORS);
        await db.from("admin_users").delete().eq("email", email);
        const u = await findUser();
        if (u) await db.auth.admin.deleteUser(u.id);
        return json({ ok: true }, 200, CORS);
      }
      default:
        return json({ error: "Acción desconocida" }, 400, CORS);
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 500, CORS);
  }
});
