// Webhook único de Meta: verifica, identifica la peluquería y delega en el flujo común.
import { env, json, serviceClient } from "../_shared/env.ts";
import { verifySignature } from "../_shared/signature.ts";
import { parseWebhook, type InboundEvent } from "../_shared/whatsapp.ts";
import { handleEvent } from "../_shared/pipeline.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // 1) Verificación del webhook (Meta hace un GET con hub.challenge al registrarlo).
  if (req.method === "GET") {
    if (url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === env("META_VERIFY_TOKEN"))
      return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
    return new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  // 2) Firma HMAC sobre el cuerpo crudo y 200 inmediato; el trabajo sigue en segundo plano.
  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256"), env("META_APP_SECRET")))) return new Response("bad signature", { status: 401 });
  let events: InboundEvent[] = [];
  try { events = parseWebhook(JSON.parse(raw)); } catch { return json({ ok: true }); }

  const work = processEvents(events).catch((e) => console.error("webhook error", e));
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work); else await work;
  return json({ ok: true });
});

async function processEvents(events: InboundEvent[]) {
  const db = serviceClient();
  for (const ev of events) {
    try {
      const { data: tenant } = await db.from("tenants").select("*").eq("phone_number_id", ev.phoneNumberId).maybeSingle();
      if (!tenant) continue; // número desconocido
      await db.from("tenants").update({ webhook_last_at: new Date().toISOString() }).eq("id", tenant.id);
      await handleEvent(db, tenant, ev);
    } catch (e) { console.error("event error", ev.waMessageId, e); }
  }
}
