import { useCallback, useEffect, useState } from "react";
import { callFn, costEur, supabase, TENANT_COLS, type Tenant } from "../lib/supabase";

type Stats = { tenant_id: string; bookings_month: number; reviews_sent_month: number; tokens_in_month: number; tokens_out_month: number };
const pill = (s: string) => <span className={`pill ${s}`}>{s === "ok" ? "OK" : s === "error" ? "Error" : "—"}</span>;

export default function Tenants({ onContinueSetup }: { onContinueSetup: (id: string) => void }) {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [stats, setStats] = useState<Record<string, Stats>>({});
  const [globalPause, setGlobalPause] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [t, s, g] = await Promise.all([
      supabase.from("tenants").select(TENANT_COLS).order("created_at"),
      supabase.rpc("tenant_stats"),
      supabase.from("app_settings").select("value").eq("key", "global_pause").maybeSingle(),
    ]);
    if (t.error) setErr(t.error.message);
    setTenants((t.data ?? []) as unknown as Tenant[]);
    setStats(Object.fromEntries(((s.data ?? []) as Stats[]).map((x) => [x.tenant_id, x])));
    setGlobalPause(g.data?.value === true);
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(""); try { await fn(); await load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };
  const hook = (t: Tenant) => t.webhook_last_at ? new Date(t.webhook_last_at).toLocaleString("es-ES") : "nunca";

  return (
    <div>
      <div className="card row">
        <strong>Pausa global del bot</strong>
        <span className={`pill ${globalPause ? "error" : "ok"}`}>{globalPause ? "PAUSADO" : "activo"}</span>
        <button className={globalPause ? "" : "danger"} disabled={busy} onClick={() => act(async () => { const { error } = await supabase.rpc("set_global_pause", { p_paused: !globalPause }); if (error) throw error; })}>
          {globalPause ? "Reanudar todo" : "Pausar todo"}
        </button>
        <span style={{ flex: 1 }} />
        <button className="ghost" disabled={busy} onClick={() => act(() => callFn("tenant-health", {}))}>Comprobar tokens</button>
      </div>
      {err && <p className="warn">{err}</p>}
      <table>
        <thead><tr><th>Peluquería</th><th>Estado</th><th>Webhook (último)</th><th>Meta</th><th>Google</th><th>Citas mes</th><th>Reseñas</th><th>Tokens</th><th>Coste</th><th></th></tr></thead>
        <tbody>
          {tenants.map((t) => {
            const s = stats[t.id]; const done = t.onboarding_places_done && t.onboarding_whatsapp_done && t.onboarding_calendar_done;
            return (
              <tr key={t.id}>
                <td><strong>{t.name}</strong><br /><small>{t.address}</small></td>
                <td>{!done ? <span className="pill">alta incompleta</span> : t.panel_paused ? <span className="pill error">pausada</span> : t.is_active ? <span className="pill ok">activa</span> : <span className="pill">inactiva</span>}</td>
                <td>{hook(t)}</td>
                <td title={t.meta_token_error ?? ""}>{pill(t.meta_token_status)}</td>
                <td title={t.google_token_error ?? ""}>{pill(t.google_token_status)}</td>
                <td>{s?.bookings_month ?? 0}</td><td>{s?.reviews_sent_month ?? 0}</td>
                <td>{((s?.tokens_in_month ?? 0) + (s?.tokens_out_month ?? 0)).toLocaleString("es-ES")}</td>
                <td>{costEur(s?.tokens_in_month ?? 0, s?.tokens_out_month ?? 0).toFixed(3)} €</td>
                <td className="row">
                  {!done ? <button onClick={() => onContinueSetup(t.id)}>Continuar alta</button> :
                    <button className={t.panel_paused ? "" : "ghost"} disabled={busy} onClick={() => act(async () => { const { error } = await supabase.from("tenants").update({ panel_paused: !t.panel_paused }).eq("id", t.id); if (error) throw error; })}>
                      {t.panel_paused ? "Activar" : "Pausar"}
                    </button>}
                </td>
              </tr>
            );
          })}
          {!tenants.length && <tr><td colSpan={10}>Aún no hay peluquerías. Usa «Alta rápida».</td></tr>}
        </tbody>
      </table>
    </div>
  );
}
