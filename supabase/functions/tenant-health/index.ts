// Comprueba tokens de Meta y Google y la suscripción del webhook; actualiza el estado que muestra el panel.
import { CORS, env, envOpt, json, requireAdmin } from "../_shared/env.ts";
import { decrypt } from "../_shared/crypto.ts";
import { accessTokenFromRefresh } from "../_shared/google.ts";
import { graphUrl } from "../_shared/whatsapp.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const admin = await requireAdmin(req);
  if (!admin) return json({ error: "unauthorized" }, 401, CORS);
  const { tenant_id } = await req.json().catch(() => ({}));
  const q = admin.db.from("tenants").select("id, phone_number_id, waba_id, meta_access_token_enc");
  const { data: tenants } = tenant_id ? await q.eq("id", tenant_id) : await q;
  const version = envOpt("META_GRAPH_VERSION") ?? "v23.0";
  const results = [];
  for (const t of tenants ?? []) {
    const r: Record<string, unknown> = { tenant_id: t.id };
    if (t.meta_access_token_enc && t.phone_number_id) {
      try {
        const token = await decrypt(t.meta_access_token_enc, env("ENCRYPTION_KEY"));
        const res = await fetch(graphUrl(t.phone_number_id, version), { headers: { Authorization: `Bearer ${token}` } });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.error?.message ?? `HTTP ${res.status}`);
        const subs = await (await fetch(graphUrl(`${t.waba_id}/subscribed_apps`, version), { headers: { Authorization: `Bearer ${token}` } })).json().catch(() => ({}));
        r.meta = "ok"; r.webhook_subscribed = (subs?.data?.length ?? 0) > 0;
        await admin.db.from("tenants").update({ meta_token_status: "ok", meta_token_error: null }).eq("id", t.id);
      } catch (e) {
        r.meta = "error"; r.meta_error = (e as Error).message;
        await admin.db.from("tenants").update({ meta_token_status: "error", meta_token_error: (e as Error).message.slice(0, 300) }).eq("id", t.id);
      }
    }
    const { data: integ } = await admin.db.from("tenant_integrations").select("refresh_token_enc").eq("tenant_id", t.id).eq("provider", "google_calendar").maybeSingle();
    if (integ?.refresh_token_enc) {
      try {
        await accessTokenFromRefresh({ refreshToken: await decrypt(integ.refresh_token_enc, env("ENCRYPTION_KEY")), clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET") });
        r.google = "ok";
        await admin.db.from("tenants").update({ google_token_status: "ok", google_token_error: null }).eq("id", t.id);
      } catch (e) {
        r.google = "error"; r.google_error = (e as Error).message;
        await admin.db.from("tenants").update({ google_token_status: "error", google_token_error: (e as Error).message.slice(0, 300) }).eq("id", t.id);
      }
    }
    results.push(r);
  }
  return json({ results }, 200, CORS);
});
