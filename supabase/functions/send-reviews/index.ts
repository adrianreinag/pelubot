// Cada 15 min (pg_cron): envía el enlace de reseña una sola vez por cita terminada hace 1-3 h.
import { env, envOpt, json, serviceClient } from "../_shared/env.ts";
import { safeEqual } from "../_shared/signature.ts";
import { reviewRange, reviewSendMode, reviewText } from "../_shared/reviews.ts";
import { sendTemplate, sendText } from "../_shared/whatsapp.ts";
import { decrypt } from "../_shared/crypto.ts";

Deno.serve(async (req) => {
  if (!safeEqual(req.headers.get("x-cron-secret") ?? "", env("CRON_SECRET"))) return json({ error: "unauthorized" }, 401);
  const db = serviceClient();
  const now = new Date();
  const { from, to } = reviewRange(now);
  const { data: gp } = await db.from("app_settings").select("value").eq("key", "global_pause").maybeSingle();
  if (gp?.value === true) return json({ skipped: "global_pause" });

  const { data: due } = await db.from("bookings")
    .select("id, end_at, tenant_id, conversation_id, tenants!inner(id, is_active, panel_paused, phone_number_id, meta_access_token_enc, google_review_url), conversations!inner(customer_phone, customer_name, last_customer_msg_at)")
    .eq("status", "confirmed").is("review_requested_at", null).gte("end_at", from.toISOString()).lte("end_at", to.toISOString()).limit(200);

  const out = { sent: 0, skipped: 0, failed: 0 };
  for (const b of due ?? []) {
    // deno-lint-ignore no-explicit-any
    const t: any = b.tenants, c: any = b.conversations;
    if (!t.is_active || t.panel_paused || !t.google_review_url || !t.meta_access_token_enc) { out.skipped++; continue; }
    const mode = reviewSendMode({ lastCustomerMsgAt: c.last_customer_msg_at, now, templateName: envOpt("REVIEW_TEMPLATE_NAME") });
    if (mode === "skip") { out.skipped++; continue; }
    // Reclama la cita antes de enviar: dos ejecuciones solapadas no duplican el aviso.
    const claim = await db.from("bookings").update({ review_requested_at: now.toISOString() }).eq("id", b.id).is("review_requested_at", null).select("id");
    if (!claim.data?.length) continue;
    try {
      const token = await decrypt(t.meta_access_token_enc, env("ENCRYPTION_KEY"));
      const base = { phoneNumberId: t.phone_number_id, accessToken: token, to: c.customer_phone, version: envOpt("META_GRAPH_VERSION") };
      const r = mode === "freeform"
        ? await sendText({ ...base, body: reviewText(c.customer_name, t.google_review_url) })
        : await sendTemplate({ ...base, name: env("REVIEW_TEMPLATE_NAME"), language: "es", params: [c.customer_name ?? "", t.google_review_url] });
      if (!r.ok) throw new Error(r.error);
      await db.from("messages").insert({ conversation_id: b.conversation_id, tenant_id: b.tenant_id, role: "assistant", content: reviewText(c.customer_name, t.google_review_url), wa_message_id: r.id ?? null });
      out.sent++;
    } catch (e) {
      console.error("review error", b.id, e);
      await db.from("bookings").update({ review_requested_at: null }).eq("id", b.id); // se reintenta en la siguiente pasada (mientras siga en rango)
      out.failed++;
    }
  }
  return json(out);
});
