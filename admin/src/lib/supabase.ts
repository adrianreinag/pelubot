import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL ?? "http://127.0.0.1:54321", import.meta.env.VITE_SUPABASE_ANON_KEY ?? "");

export async function callFn<T = Record<string, unknown>>(name: string, body: Record<string, unknown>, path = ""): Promise<T> {
  const { data, error } = await supabase.functions.invoke(path ? `${name}/${path}` : name, { body });
  if (error) {
    // deno-lint-ignore no-explicit-any
    const ctx = (error as any).context;
    const msg = ctx?.json ? (await ctx.json().catch(() => null))?.error : null;
    throw new Error(msg ?? error.message);
  }
  if (data && typeof data === "object" && "error" in data) throw new Error(String((data as { error: string }).error));
  return data as T;
}

export type Service = { name: string; duration_min: number; price_eur?: number | null };
export type Tenant = {
  id: string; name: string; phone_number_id: string | null; waba_id: string | null; google_place_id: string | null; address: string | null;
  services: Service[]; system_prompt: string; tone: string; timezone: string; is_active: boolean; panel_paused: boolean; bot_pause_minutes: number;
  onboarding_places_done: boolean; onboarding_whatsapp_done: boolean; onboarding_calendar_done: boolean;
  meta_token_status: string; meta_token_error: string | null; google_token_status: string; google_token_error: string | null; webhook_last_at: string | null;
};
export const TENANT_COLS =
  "id,name,phone_number_id,waba_id,google_place_id,address,services,system_prompt,tone,timezone,is_active,panel_paused,bot_pause_minutes,onboarding_places_done,onboarding_whatsapp_done,onboarding_calendar_done,meta_token_status,meta_token_error,google_token_status,google_token_error,webhook_last_at";

// Precio orientativo por millón de tokens (EUR) de claude-haiku-5-5: AJUSTAR con la tarifa vigente.
export const PRICE_IN_PER_M = 0.9;
export const PRICE_OUT_PER_M = 4.5;
export const costEur = (tin: number, tout: number) => (tin * PRICE_IN_PER_M + tout * PRICE_OUT_PER_M) / 1_000_000;
