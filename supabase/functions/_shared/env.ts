// Acceso a variables de entorno y cliente de Supabase (service role) para Edge Functions.
import { createClient } from "npm:@supabase/supabase-js@2";

export const env = (k: string, fallback?: string): string => {
  const v = Deno.env.get(k) ?? fallback;
  if (v === undefined || v === "") throw new Error(`Falta la variable de entorno ${k}`);
  return v;
};
export const envOpt = (k: string): string | undefined => Deno.env.get(k) || undefined;

export const serviceClient = () =>
  createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", ...headers } });

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

// Valida que quien llama es un admin del panel (JWT de Supabase Auth + lista admin_users).
export async function requireAdmin(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const db = serviceClient();
  const { data } = await db.auth.getUser(token);
  const email = data.user?.email?.toLowerCase();
  if (!email) return null;
  const { data: row } = await db.from("admin_users").select("email").eq("email", email).maybeSingle();
  return row ? { db, email } : null;
}
