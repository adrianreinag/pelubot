// Acciones del panel sobre citas: cancelar (también borra el evento de Google Calendar).
import { CORS, json, requireAdmin } from "../_shared/env.ts";
import { makeCalendar } from "../_shared/calendar.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const admin = await requireAdmin(req);
  if (!admin) return json({ error: "unauthorized" }, 401, CORS);
  const body = await req.json().catch(() => ({}));
  if (body.action !== "cancel") return json({ error: "acción desconocida" }, 400, CORS);
  const { data: b } = await admin.db.from("bookings").select("id, tenant_id, google_event_id, status, conversations(is_sandbox)").eq("id", String(body.booking_id ?? "")).maybeSingle();
  if (!b) return json({ error: "Cita no encontrada" }, 404, CORS);
  if (b.status === "cancelled") return json({ ok: true }, 200, CORS);
  try {
    const sandbox = !!(b.conversations as { is_sandbox?: boolean } | null)?.is_sandbox || String(b.google_event_id ?? "").startsWith("sandbox-");
    if (b.google_event_id && !sandbox) {
      const { data: tenant } = await admin.db.from("tenants").select("id, timezone, google_token_status").eq("id", b.tenant_id).single();
      const cal = await makeCalendar(admin.db, tenant);
      await cal.deleteEvent(b.google_event_id);
    }
    await admin.db.from("bookings").update({ status: "cancelled" }).eq("id", b.id);
    return json({ ok: true }, 200, CORS);
  } catch (e) {
    return json({ error: `No se pudo cancelar en Google Calendar: ${(e as Error).message}` }, 502, CORS);
  }
});
