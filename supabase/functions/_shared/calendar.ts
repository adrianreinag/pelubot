// Cliente de calendario por peluquería: descifra el refresh token, pide access token y marca el estado.
import { accessTokenFromRefresh, createEvent, deleteEvent, freeBusy, GoogleAuthError, patchEvent } from "./google.ts";
import { decrypt } from "./crypto.ts";
import { env } from "./env.ts";
import type { ToolCtx } from "./tools.ts";

// deno-lint-ignore no-explicit-any
export async function makeCalendar(db: any, tenant: { id: string; timezone: string; google_token_status: string }): Promise<ToolCtx["calendar"]> {
  const { data: integ } = await db.from("tenant_integrations").select("refresh_token_enc, calendar_id, timezone")
    .eq("tenant_id", tenant.id).eq("provider", "google_calendar").maybeSingle();
  const tz = integ?.timezone ?? tenant.timezone;
  let cached: string | null = null;

  const token = async () => {
    if (cached) return cached;
    if (!integ?.refresh_token_enc) throw new Error("Google Calendar no está conectado");
    try {
      const refresh = await decrypt(integ.refresh_token_enc, env("ENCRYPTION_KEY"));
      cached = await accessTokenFromRefresh({ refreshToken: refresh, clientId: env("GOOGLE_CLIENT_ID"), clientSecret: env("GOOGLE_CLIENT_SECRET") });
      if (tenant.google_token_status !== "ok") {
        await db.from("tenants").update({ google_token_status: "ok", google_token_error: null }).eq("id", tenant.id);
        tenant.google_token_status = "ok";
      }
      return cached;
    } catch (e) {
      if (e instanceof GoogleAuthError) {
        await db.from("tenants").update({ google_token_status: "error", google_token_error: e.message.slice(0, 300) }).eq("id", tenant.id);
      }
      throw e;
    }
  };
  const calendarId = integ?.calendar_id ?? "primary";
  return {
    calendarId,
    freeBusy: async (min, max) => freeBusy(await token(), calendarId, min, max, tz),
    createEvent: async (ev) => createEvent(await token(), calendarId, { ...ev, tz }),
    patchEvent: async (id, s, e) => patchEvent(await token(), calendarId, id, s, e, tz),
    deleteEvent: async (id) => deleteEvent(await token(), calendarId, id),
  };
}
