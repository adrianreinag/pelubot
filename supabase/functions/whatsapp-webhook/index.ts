// Webhook único de Meta: verifica, identifica la peluquería, decide si responde el bot o calla.
import { env, envOpt, json, serviceClient } from "../_shared/env.ts";
import { verifySignature } from "../_shared/signature.ts";
import { parseWebhook, sendText, type InboundEvent } from "../_shared/whatsapp.ts";
import { botGate, pauseUntil } from "../_shared/pause.ts";
import { buildSystemPrompt } from "../_shared/prompt.ts";
import { buildHistory, runAgent } from "../_shared/llm.ts";
import { executeTool, TOOL_DEFS, type ToolCtx } from "../_shared/tools.ts";
import { makeCalendar } from "../_shared/calendar.ts";
import { decrypt } from "../_shared/crypto.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const FALLBACK = "Ahora mismo no puedo ayudarte con eso; el dueño de la peluquería te contestará en cuanto pueda 🙏";

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // 1) Verificación del webhook (Meta hace un GET con hub.challenge al registrarlo).
  if (req.method === "GET") {
    if (url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === env("META_VERIFY_TOKEN"))
      return new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 });
    return new Response("forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("method not allowed", { status: 405 });

  // 2) Firma HMAC sobre el cuerpo crudo y 200 inmediato.
  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256"), env("META_APP_SECRET")))) return new Response("bad signature", { status: 401 });
  let events: InboundEvent[] = [];
  try { events = parseWebhook(JSON.parse(raw)); } catch { return json({ ok: true }); }

  const work = processEvents(events).catch((e) => console.error("webhook error", e));
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(work); else await work;
  return json({ ok: true });
});

async function processEvents(events: InboundEvent[]) {
  for (const ev of events) {
    try { await processEvent(ev); } catch (e) { console.error("event error", ev.waMessageId, e); }
  }
}

// deno-lint-ignore no-explicit-any
async function processEvent(ev: InboundEvent) {
  const db = serviceClient();
  const now = new Date();
  const { data: tenant } = await db.from("tenants").select("*").eq("phone_number_id", ev.phoneNumberId).maybeSingle();
  if (!tenant) return; // número desconocido
  await db.from("tenants").update({ webhook_last_at: now.toISOString() }).eq("id", tenant.id);

  // Conversación (tenant + teléfono).
  const upsert = await db.from("conversations").upsert(
    { tenant_id: tenant.id, customer_phone: ev.customerPhone, ...(ev.kind === "message" && ev.customerName ? {} : {}) },
    { onConflict: "tenant_id,customer_phone", ignoreDuplicates: true },
  );
  if (upsert.error) throw upsert.error;
  const { data: conv } = await db.from("conversations").select("*").eq("tenant_id", tenant.id).eq("customer_phone", ev.customerPhone).single();

  if (ev.kind === "echo") {
    // Eco del dueño. Ignora los que son nuestras propias respuestas (mismo wa id o mismo texto reciente).
    const { data: lastBot } = await db.from("messages").select("content, created_at").eq("conversation_id", conv.id).eq("role", "assistant")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (lastBot && lastBot.content === ev.text && now.getTime() - new Date(lastBot.created_at).getTime() < 120_000) return;
    const ins = await db.from("messages").insert({ conversation_id: conv.id, tenant_id: tenant.id, role: "owner_echo", content: ev.text, wa_message_id: ev.waMessageId || null });
    if (ins.error) { if (ins.error.code === "23505") return; throw ins.error; } // duplicado o nuestro propio mensaje
    await db.from("conversations").update({ bot_paused_until: pauseUntil(now, tenant.bot_pause_minutes).toISOString() }).eq("id", conv.id);
    return; // no se llama al modelo
  }

  // Mensaje de la clienta: dedupe por id de WhatsApp.
  const ins = await db.from("messages").insert({ conversation_id: conv.id, tenant_id: tenant.id, role: "user", content: ev.text || "[mensaje vacío]", wa_message_id: ev.waMessageId || null });
  if (ins.error) { if (ins.error.code === "23505") return; throw ins.error; }
  await db.from("conversations").update({
    last_customer_msg_at: now.toISOString(), ...(conv.customer_name ? {} : ev.customerName ? { customer_name: ev.customerName } : {}),
  }).eq("id", conv.id);
  if (!conv.customer_name && ev.customerName) conv.customer_name = ev.customerName;

  const { data: gp } = await db.from("app_settings").select("value").eq("key", "global_pause").maybeSingle();
  const gate = botGate({ tenantActive: tenant.is_active, tenantPanelPaused: tenant.panel_paused, globalPause: gp?.value === true, botPausedUntil: conv.bot_paused_until, now });
  if (!gate.respond) return; // se guarda en el historial y el bot calla

  await respond({ db, tenant, conv, now });
}

// deno-lint-ignore no-explicit-any
async function respond(a: { db: any; tenant: any; conv: any; now: Date }) {
  const { db, tenant, conv, now } = a;
  const { data: rows } = await db.from("messages").select("role, content").eq("conversation_id", conv.id).order("created_at", { ascending: false }).limit(30);
  const history = buildHistory((rows ?? []).reverse());
  const system = buildSystemPrompt({
    name: tenant.name, address: tenant.address, tone: tenant.tone, system_prompt: tenant.system_prompt, services: tenant.services ?? [],
    opening_hours: tenant.opening_hours, timezone: tenant.timezone, customerName: conv.customer_name, now,
  });
  const calendar = await makeCalendar(db, tenant);
  const ctx: ToolCtx = { db, now, tenant, conversation: { id: conv.id }, calendar };

  let text = "", toolCalls: unknown[] = [], tokensIn = 0, tokensOut = 0, failed = false;
  try {
    const r = await runAgent({
      apiKey: env("ANTHROPIC_API_KEY"), model: envOpt("LLM_MODEL") ?? "claude-haiku-5-5", system, messages: history, tools: TOOL_DEFS,
      executeTool: (name, input) => executeTool(ctx, name, input),
    });
    text = r.text; toolCalls = r.toolCalls; tokensIn = r.tokensIn; tokensOut = r.tokensOut;
  } catch (e) { console.error("llm error", e); failed = true; }

  if (failed || !text) {
    text = FALLBACK;
    await db.from("conversations").update({ needs_human: true, handoff_reason: failed ? "Error del modelo" : "Sin respuesta del modelo", bot_paused_until: pauseUntil(now, tenant.bot_pause_minutes).toISOString() }).eq("id", conv.id);
  }

  let waId: string | undefined;
  try {
    if (!tenant.meta_access_token_enc) throw new Error("Sin token de Meta");
    const token = await decrypt(tenant.meta_access_token_enc, env("ENCRYPTION_KEY"));
    const sent = await sendText({ phoneNumberId: tenant.phone_number_id, accessToken: token, to: conv.customer_phone, body: text, version: envOpt("META_GRAPH_VERSION") });
    if (!sent.ok) throw new Error(sent.error);
    waId = sent.id;
    if (tenant.meta_token_status !== "ok") await db.from("tenants").update({ meta_token_status: "ok", meta_token_error: null }).eq("id", tenant.id);
  } catch (e) {
    console.error("send error", e);
    await db.from("tenants").update({ meta_token_status: "error", meta_token_error: String((e as Error).message).slice(0, 300) }).eq("id", tenant.id);
  }
  await db.from("messages").insert({
    conversation_id: conv.id, tenant_id: tenant.id, role: "assistant", content: text, wa_message_id: waId ?? null,
    tool_calls: toolCalls.length ? toolCalls : null, tokens_in: tokensIn, tokens_out: tokensOut, tokens_used: tokensIn + tokensOut,
  });
}
