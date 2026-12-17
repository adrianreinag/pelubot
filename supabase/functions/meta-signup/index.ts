// Paso 2 del alta: completa el Embedded Signup (coexistence). Acciones: create_link | complete.
// `complete` acepta JWT de admin o un link_token de un solo uso (dueño delante del móvil sin acceso al panel).
import { CORS, env, envOpt, json, requireAdmin, serviceClient } from "../_shared/env.ts";
import { encrypt } from "../_shared/crypto.ts";
import { graphUrl } from "../_shared/whatsapp.ts";

async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const body = await req.json().catch(() => ({}));
  const version = envOpt("META_GRAPH_VERSION") ?? "v23.0";
  const db = serviceClient();

  if (body.action === "create_link") {
    const admin = await requireAdmin(req);
    if (!admin) return json({ error: "unauthorized" }, 401, CORS);
    const token = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "");
    const expires = new Date(Date.now() + 24 * 3600_000);
    await db.from("signup_links").insert({ token_hash: await sha256(token), tenant_id: body.tenant_id, expires_at: expires.toISOString() });
    return json({ token, expires_at: expires.toISOString() }, 200, CORS);
  }

  if (body.action === "link_info") { // la página pública del enlace necesita saber el nombre de la peluquería
    const { data: l } = await db.from("signup_links").select("tenant_id, expires_at, used_at").eq("token_hash", await sha256(String(body.link_token ?? ""))).maybeSingle();
    if (!l || l.used_at || new Date(l.expires_at) < new Date()) return json({ error: "Enlace no válido o caducado" }, 400, CORS);
    const { data: t } = await db.from("tenants").select("name").eq("id", l.tenant_id).single();
    return json({ tenant_name: t?.name ?? "" }, 200, CORS);
  }

  if (body.action !== "complete") return json({ error: "acción desconocida" }, 400, CORS);

  let tenantId = String(body.tenant_id ?? "");
  let linkHash: string | null = null;
  if (body.link_token) {
    linkHash = await sha256(String(body.link_token));
    const { data: l } = await db.from("signup_links").select("tenant_id, expires_at, used_at").eq("token_hash", linkHash).maybeSingle();
    if (!l || l.used_at || new Date(l.expires_at) < new Date()) return json({ error: "Enlace no válido o caducado" }, 400, CORS);
    tenantId = l.tenant_id;
  } else if (!(await requireAdmin(req))) return json({ error: "unauthorized" }, 401, CORS);

  const { code, waba_id, phone_number_id } = body;
  if (!tenantId || !code || !waba_id || !phone_number_id) return json({ error: "faltan code, waba_id o phone_number_id" }, 400, CORS);
  try {
    // 1) code -> token de negocio (en servidor, con el app secret).
    const q = new URLSearchParams({ client_id: env("META_APP_ID"), client_secret: env("META_APP_SECRET"), code: String(code) });
    const tokRes = await fetch(`${graphUrl("oauth/access_token", version)}?${q}`);
    const tok = await tokRes.json();
    if (!tokRes.ok) throw new Error(tok?.error?.message ?? "No se pudo canjear el code de Meta");
    // 2) suscribir la app a los webhooks de la WABA del cliente (coexistence no registra número).
    const sub = await fetch(graphUrl(`${waba_id}/subscribed_apps`, version), { method: "POST", headers: { Authorization: `Bearer ${tok.access_token}` } });
    const subJ = await sub.json().catch(() => ({}));
    if (!sub.ok) throw new Error(subJ?.error?.message ?? "No se pudo suscribir la app a la WABA");
    // 3) guardar.
    const { error } = await db.from("tenants").update({
      phone_number_id: String(phone_number_id), waba_id: String(waba_id), meta_access_token_enc: await encrypt(tok.access_token, env("ENCRYPTION_KEY")),
      meta_token_status: "ok", meta_token_error: null, onboarding_whatsapp_done: true,
    }).eq("id", tenantId);
    if (error) throw error;
    if (linkHash) await db.from("signup_links").update({ used_at: new Date().toISOString() }).eq("token_hash", linkHash);
    return json({ ok: true }, 200, CORS);
  } catch (e) {
    return json({ error: (e as Error).message }, 400, CORS);
  }
});
