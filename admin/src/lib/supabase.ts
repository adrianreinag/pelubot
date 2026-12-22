import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54421",
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "",
);

// Llama a una Edge Function con el JWT del admin y devuelve un error legible.
export async function callFn<T = Record<string, unknown>>(name: string, body: Record<string, unknown>, path = ""): Promise<T> {
  const { data, error } = await supabase.functions.invoke(path ? `${name}/${path}` : name, { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    let msg: string | null = null;
    try { msg = ctx ? (await ctx.clone().json())?.error : null; } catch { /* respuesta sin JSON */ }
    throw new Error(msg ?? error.message);
  }
  if (data && typeof data === "object" && "error" in data) throw new Error(String((data as { error: string }).error));
  return data as T;
}

export function unwrap<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

export type Service = { name: string; duration_min: number; price_eur?: number | null };
export type Period = { open: { day: number; hour: number; minute?: number }; close?: { day: number; hour: number; minute?: number } };
export type OpeningHours = { periods?: Period[]; weekdayDescriptions?: string[] } | null;

export type Tenant = {
  id: string; name: string; phone_number_id: string | null; waba_id: string | null; google_place_id: string | null; google_review_url: string | null;
  address: string | null; opening_hours: OpeningHours; services: Service[]; system_prompt: string; tone: string; timezone: string;
  is_active: boolean; panel_paused: boolean; bot_pause_minutes: number;
  onboarding_places_done: boolean; onboarding_whatsapp_done: boolean; onboarding_calendar_done: boolean;
  meta_token_status: "unknown" | "ok" | "error"; meta_token_error: string | null;
  google_token_status: "unknown" | "ok" | "error"; google_token_error: string | null;
  webhook_last_at: string | null; created_at: string;
};
export const TENANT_COLS =
  "id,name,phone_number_id,waba_id,google_place_id,google_review_url,address,opening_hours,services,system_prompt,tone,timezone,is_active,panel_paused,bot_pause_minutes,onboarding_places_done,onboarding_whatsapp_done,onboarding_calendar_done,meta_token_status,meta_token_error,google_token_status,google_token_error,webhook_last_at,created_at";

export type Conversation = {
  id: string; tenant_id: string; customer_phone: string; customer_name: string | null; bot_paused_until: string | null;
  last_customer_msg_at: string | null; needs_human: boolean; handoff_reason: string | null; is_sandbox: boolean; created_at: string;
};
export type ToolCall = { name: string; input: Record<string, unknown>; output: Record<string, unknown> };
export type Message = {
  id: string; conversation_id: string; role: "user" | "assistant" | "owner_echo"; content: string; tool_calls: ToolCall[] | null;
  tokens_in: number; tokens_out: number; created_at: string;
};
export type Booking = {
  id: string; tenant_id: string; conversation_id: string | null; service_name: string; customer_name: string | null;
  start_at: string; end_at: string; status: "confirmed" | "cancelled"; review_requested_at: string | null; google_event_id: string | null; created_at: string;
};

export const isOnboarded = (t: Tenant) => t.onboarding_places_done && t.onboarding_whatsapp_done && t.onboarding_calendar_done;

// Precio orientativo por millón de tokens (EUR) del modelo del bot. Ajústalo a la tarifa vigente.
export const PRICE_IN_PER_M = 0.9;
export const PRICE_OUT_PER_M = 4.5;
export const costEur = (tin: number, tout: number) => (tin * PRICE_IN_PER_M + tout * PRICE_OUT_PER_M) / 1_000_000;
