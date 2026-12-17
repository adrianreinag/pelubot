// Simulador "Probar bot": mismo flujo que WhatsApp, sin enviar nada y sin escribir en Google Calendar.
import { CORS, json, requireAdmin } from "../_shared/env.ts";
import { handleEvent } from "../_shared/pipeline.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const admin = await requireAdmin(req);
  if (!admin) return json({ error: "unauthorized" }, 401, CORS);
  const body = await req.json().catch(() => ({}));
  const { data: tenant } = await admin.db.from("tenants").select("*").eq("id", String(body.tenant_id ?? "")).maybeSingle();
  if (!tenant) return json({ error: "Peluquería no encontrada" }, 404, CORS);
  // Un hilo de prueba por administrador y peluquería.
  const phone = `prueba-${admin.email.split("@")[0]}`.slice(0, 40);

  if (body.action === "reset") {
    const { data: conv } = await admin.db.from("conversations").select("id").eq("tenant_id", tenant.id).eq("customer_phone", phone).maybeSingle();
    if (conv) {
      await admin.db.from("bookings").delete().eq("conversation_id", conv.id);
      await admin.db.from("conversations").delete().eq("id", conv.id);
    }
    return json({ ok: true }, 200, CORS);
  }

  const text = String(body.text ?? "").trim();
  if (!text) return json({ error: "Escribe un mensaje" }, 400, CORS);
  const as = body.as === "owner" ? "echo" : "message";
  const id = `sandbox.${crypto.randomUUID()}`;
  const ev = as === "echo"
    ? { kind: "echo" as const, phoneNumberId: "sandbox", customerPhone: phone, waMessageId: id, text, timestamp: Date.now() / 1000 }
    : { kind: "message" as const, phoneNumberId: "sandbox", customerPhone: phone, customerName: body.customer_name ? String(body.customer_name) : null, waMessageId: id, text, timestamp: Date.now() / 1000 };
  try {
    const out = await handleEvent(admin.db, tenant, ev, { sandbox: true });
    const { data: conv } = await admin.db.from("conversations").select("id").eq("tenant_id", tenant.id).eq("customer_phone", phone).single();
    return json({ ...out, conversation_id: conv.id }, 200, CORS);
  } catch (e) {
    return json({ error: (e as Error).message }, 500, CORS);
  }
});
