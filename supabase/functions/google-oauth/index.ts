// Google OAuth del Calendar. Rutas (último segmento): start, callback, calendars, select.
import { CORS, env, envOpt, json, requireAdmin, serviceClient } from "../_shared/env.ts";
import { accessTokenFromRefresh, authUrl, exchangeCode, listCalendars } from "../_shared/google.ts";
import { decrypt, encrypt } from "../_shared/crypto.ts";
import { safeEqual, signBody } from "../_shared/signature.ts";

const STATE_TTL_MS = 15 * 60_000;
async function makeState(tenantId: string) {
  const payload = `${tenantId}.${Date.now() + STATE_TTL_MS}`;
  return `${payload}.${await signBody(payload, env("ENCRYPTION_KEY"))}`;
}
async function readState(state: string): Promise<string | null> {
  const i = state.lastIndexOf(".");
  const payload = state.slice(0, i), sig = state.slice(i + 1);
  if (!safeEqual(await signBody(payload, env("ENCRYPTION_KEY")), sig)) return null;
  const [tenantId, exp] = payload.split(".");
  return Number(exp) > Date.now() ? tenantId : null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const route = new URL(req.url).pathname.split("/").filter(Boolean).pop();
  const back = (qs: string) => Response.redirect(`${envOpt("ADMIN_APP_URL") ?? "http://127.0.0.1:5173"}/?${qs}`, 302);

  if (route === "callback") {
    const u = new URL(req.url);
    const tenantId = await readState(u.searchParams.get("state") ?? "");
    const code = u.searchParams.get("code");
    if (!tenantId || !code) return back("google=error&reason=state");
    try {
      const tok = await exchangeCode({ code, clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET"), redirectUri: env("GOOGLE_OAUTH_REDIRECT_URI") });
      const db = serviceClient();
      if (!tok.refresh_token) return back(`google=error&reason=no_refresh_token&tenant=${tenantId}`);
      await db.from("tenant_integrations").upsert(
        { tenant_id: tenantId, provider: "google_calendar", refresh_token_enc: await encrypt(tok.refresh_token, env("ENCRYPTION_KEY")) },
        { onConflict: "tenant_id,provider" },
      );
      await db.from("tenants").update({ google_token_status: "ok", google_token_error: null }).eq("id", tenantId);
      return back(`google=ok&tenant=${tenantId}`);
    } catch (e) {
      return back(`google=error&reason=${encodeURIComponent((e as Error).message.slice(0, 120))}&tenant=${tenantId}`);
    }
  }

  const admin = await requireAdmin(req);
  if (!admin) return json({ error: "unauthorized" }, 401, CORS);
  const body = await req.json().catch(() => ({}));
  const tenantId = String(body.tenant_id ?? "");
  if (!tenantId) return json({ error: "tenant_id requerido" }, 400, CORS);

  if (route === "start") {
    return json({ url: authUrl({ clientId: env("GOOGLE_CLIENT_ID"), redirectUri: env("GOOGLE_OAUTH_REDIRECT_URI"), state: await makeState(tenantId) }) }, 200, CORS);
  }

  const { data: integ } = await admin.db.from("tenant_integrations").select("refresh_token_enc").eq("tenant_id", tenantId).eq("provider", "google_calendar").maybeSingle();
  if (!integ?.refresh_token_enc) return json({ error: "Google Calendar aún no está conectado" }, 400, CORS);

  if (route === "calendars") {
    const access = await accessTokenFromRefresh({ refreshToken: await decrypt(integ.refresh_token_enc, env("ENCRYPTION_KEY")), clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET") });
    return json({ calendars: await listCalendars(access) }, 200, CORS);
  }
  if (route === "select") {
    const calendarId = String(body.calendar_id ?? "primary");
    const tz = String(body.timezone ?? "Europe/Madrid");
    await admin.db.from("tenant_integrations").update({ calendar_id: calendarId, timezone: tz }).eq("tenant_id", tenantId).eq("provider", "google_calendar");
    await admin.db.from("tenants").update({ timezone: tz, onboarding_calendar_done: true }).eq("id", tenantId);
    return json({ ok: true }, 200, CORS);
  }
  return json({ error: "ruta desconocida" }, 404, CORS);
});
