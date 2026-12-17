// Flujo común de un mensaje: lo usan el webhook de WhatsApp y el simulador del panel.
import { env, envOpt } from "./env.ts";
import { sendText, type InboundEvent } from "./whatsapp.ts";
import { botGate, pauseUntil, type Gate } from "./pause.ts";
import { buildSystemPrompt } from "./prompt.ts";
import { buildHistory, runAgent, type ToolCallLog } from "./llm.ts";
import { executeTool, TOOL_DEFS, type ToolCtx } from "./tools.ts";
import { makeCalendar } from "./calendar.ts";
import { decrypt } from "./crypto.ts";

export const FALLBACK = "Ahora mismo no puedo ayudarte con eso; el dueño de la peluquería te contestará en cuanto pueda 🙏";

// deno-lint-ignore no-explicit-any
type Db = any;
// deno-lint-ignore no-explicit-any
type Row = any;

export interface Outcome {
  status: "duplicate" | "echo_saved" | "echo_ignored" | "silenced" | "replied";
  gate?: Gate;
  reply?: string;
  toolCalls?: ToolCallLog[];
  tokens?: { in: number; out: number };
  llmError?: string;
}

export async function handleEvent(db: Db, tenant: Row, ev: InboundEvent, opts: { now?: Date; sandbox?: boolean } = {}): Promise<Outcome> {
  const now = opts.now ?? new Date();

  await db.from("conversations").upsert(
    { tenant_id: tenant.id, customer_phone: ev.customerPhone, is_sandbox: !!opts.sandbox },
    { onConflict: "tenant_id,customer_phone", ignoreDuplicates: true },
  );
  const { data: conv } = await db.from("conversations").select("*").eq("tenant_id", tenant.id).eq("customer_phone", ev.customerPhone).single();

  if (ev.kind === "echo") {
    // Ignora los ecos que son nuestras propias respuestas (mismo texto que la última del bot, hace < 2 min).
    const { data: lastBot } = await db.from("messages").select("content, created_at").eq("conversation_id", conv.id).eq("role", "assistant")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (lastBot && lastBot.content === ev.text && now.getTime() - new Date(lastBot.created_at).getTime() < 120_000) return { status: "echo_ignored" };
    const ins = await db.from("messages").insert({ conversation_id: conv.id, tenant_id: tenant.id, role: "owner_echo", content: ev.text, wa_message_id: ev.waMessageId || null });
    if (ins.error) { if (ins.error.code === "23505") return { status: "duplicate" }; throw ins.error; }
    await db.from("conversations").update({ bot_paused_until: pauseUntil(now, tenant.bot_pause_minutes).toISOString() }).eq("id", conv.id);
    return { status: "echo_saved" };
  }

  const ins = await db.from("messages").insert({ conversation_id: conv.id, tenant_id: tenant.id, role: "user", content: ev.text || "[mensaje vacío]", wa_message_id: ev.waMessageId || null });
  if (ins.error) { if (ins.error.code === "23505") return { status: "duplicate" }; throw ins.error; }
  const name = conv.customer_name ?? ev.customerName ?? null;
  await db.from("conversations").update({ last_customer_msg_at: now.toISOString(), customer_name: name }).eq("id", conv.id);
  conv.customer_name = name;

  const { data: gp } = await db.from("app_settings").select("value").eq("key", "global_pause").maybeSingle();
  const gate = botGate({
    tenantActive: opts.sandbox ? true : tenant.is_active, // el simulador funciona antes de terminar el alta
    tenantPanelPaused: tenant.panel_paused, globalPause: gp?.value === true, botPausedUntil: conv.bot_paused_until, now,
  });
  if (!gate.respond) return { status: "silenced", gate };

  return await respond(db, tenant, conv, now, !!opts.sandbox);
}

async function respond(db: Db, tenant: Row, conv: Row, now: Date, sandbox: boolean): Promise<Outcome> {
  const { data: rows } = await db.from("messages").select("role, content").eq("conversation_id", conv.id).order("created_at", { ascending: false }).limit(30);
  const history = buildHistory((rows ?? []).reverse());
  const system = buildSystemPrompt({
    name: tenant.name, address: tenant.address, tone: tenant.tone, system_prompt: tenant.system_prompt, services: tenant.services ?? [],
    opening_hours: tenant.opening_hours, timezone: tenant.timezone, customerName: conv.customer_name, now,
  });
  const calendar = await makeCalendar(db, tenant, { sandbox });
  const ctx: ToolCtx = { db, now, tenant, conversation: { id: conv.id }, calendar };

  let text = "", toolCalls: ToolCallLog[] = [], tokensIn = 0, tokensOut = 0, failure: string | null = null;
  try {
    const r = await runAgent({
      apiKey: env("ANTHROPIC_API_KEY"), model: envOpt("LLM_MODEL") ?? "claude-haiku-5-5", system, messages: history, tools: TOOL_DEFS,
      executeTool: (name, input) => executeTool(ctx, name, input),
    });
    text = r.text; toolCalls = r.toolCalls; tokensIn = r.tokensIn; tokensOut = r.tokensOut;
  } catch (e) { console.error("llm error", e); failure = (e as Error).message; }

  if (failure || !text) {
    text = FALLBACK;
    // En el simulador no se marca la conversación: así se puede seguir probando tras corregir la configuración.
    if (!sandbox) await db.from("conversations").update({
      needs_human: true, handoff_reason: failure ? `Error del modelo: ${failure.slice(0, 160)}` : "El modelo no devolvió respuesta",
      bot_paused_until: pauseUntil(now, tenant.bot_pause_minutes).toISOString(),
    }).eq("id", conv.id);
  }

  let waId: string | undefined;
  if (!sandbox) {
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
  }
  await db.from("messages").insert({
    conversation_id: conv.id, tenant_id: tenant.id, role: "assistant", content: text, wa_message_id: waId ?? null,
    tool_calls: toolCalls.length ? toolCalls : null, tokens_in: tokensIn, tokens_out: tokensOut, tokens_used: tokensIn + tokensOut,
  });
  return { status: "replied", reply: text, toolCalls, tokens: { in: tokensIn, out: tokensOut }, llmError: failure ?? (text === FALLBACK ? "El modelo no devolvió texto" : undefined) };
}
