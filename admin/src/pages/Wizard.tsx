import { useCallback, useEffect, useState } from "react";
import { callFn, supabase, TENANT_COLS, type Service, type Tenant } from "../lib/supabase";
import { ConnectWhatsApp } from "../lib/whatsappSignup";

export default function Wizard({ initialTenantId, onFinish }: { initialTenantId: string | null; onFinish: () => void }) {
  const [tenantId, setTenantId] = useState<string | null>(initialTenantId);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [calendars, setCalendars] = useState<{ id: string; summary: string }[]>([]);
  const [calId, setCalId] = useState("primary");
  const [link, setLink] = useState("");
  const [services, setServices] = useState<Service[]>([{ name: "Corte", duration_min: 30, price_eur: null }]);

  const load = useCallback(async () => {
    if (!tenantId) return;
    const { data } = await supabase.from("tenants").select(TENANT_COLS).eq("id", tenantId).single();
    if (data) { setTenant(data as unknown as Tenant); if ((data as { services: Service[] }).services?.length) setServices((data as { services: Service[] }).services); }
  }, [tenantId]);
  useEffect(() => { load(); }, [load]);

  const run = async (fn: () => Promise<void>) => { setBusy(true); setErr(""); try { await fn(); await load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); } };

  const step = !tenant ? 1 : !tenant.onboarding_places_done ? 1 : !tenant.onboarding_whatsapp_done ? 2 : !tenant.onboarding_calendar_done ? 3 : 4;

  const createAndLookup = () => run(async () => {
    let id = tenantId;
    if (!id) {
      const { data, error } = await supabase.from("tenants").insert({ name: input.slice(0, 80) || "Nueva peluquería" }).select("id").single();
      if (error) throw error; id = data.id; setTenantId(id);
    }
    await callFn("places-lookup", { tenant_id: id, input });
  });

  return (
    <div>
      <div className="steps">
        {["1. Google Places", "2. WhatsApp", "3. Google Calendar"].map((s, i) => <div key={s} className={`step ${step === i + 1 ? "on" : step > i + 1 ? "done" : ""}`}>{s}</div>)}
      </div>
      {err && <p className="warn">{err}</p>}

      {step === 1 && <div className="card">
        <h3>Pega el nombre o el enlace de Google Maps del negocio</h3>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Peluquería Lola, Madrid" />
        <p><button disabled={busy || !input.trim()} onClick={createAndLookup}>{busy ? "Importando…" : "Importar datos"}</button></p>
      </div>}

      {step === 2 && tenant && <div className="card">
        <h3>Conecta el WhatsApp de {tenant.name}</h3>
        <p>Embedded Signup con coexistence: el dueño sigue usando su app WhatsApp Business. Hazlo con el dueño delante o envíale un enlace temporal de un solo uso (24 h).</p>
        <ConnectWhatsApp tenantId={tenant.id} onDone={load} />
        <p><button className="ghost" disabled={busy} onClick={() => run(async () => {
          const r = await callFn<{ token: string }>("meta-signup", { action: "create_link", tenant_id: tenant.id });
          setLink(`${window.location.origin}/connect/${r.token}`);
        })}>Generar enlace para el dueño</button></p>
        {link && <p>Enlace (un solo uso, caduca en 24 h): <input readOnly value={link} onFocus={(e) => e.target.select()} /></p>}
      </div>}

      {step === 3 && tenant && <div className="card">
        <h3>Conecta Google Calendar</h3>
        <p><button disabled={busy} onClick={() => run(async () => { const r = await callFn<{ url: string }>("google-oauth", { tenant_id: tenant.id }, "start"); window.location.href = r.url; })}>Conectar Google Calendar</button>
          {" "}<button className="ghost" disabled={busy} onClick={() => run(async () => { const r = await callFn<{ calendars: { id: string; summary: string }[] }>("google-oauth", { tenant_id: tenant.id }, "calendars"); setCalendars(r.calendars); if (r.calendars[0]) setCalId((r.calendars.find((c) => (c as { primary?: boolean }).primary) ?? r.calendars[0]).id); })}>Ya conectado: elegir calendario</button></p>
        {calendars.length > 0 && <>
          <label>Calendario</label>
          <select value={calId} onChange={(e) => setCalId(e.target.value)}>{calendars.map((c) => <option key={c.id} value={c.id}>{c.summary}</option>)}</select>
          <label>Servicios (nombre · minutos · precio €)</label>
          {services.map((s, i) => (
            <div className="row" key={i} style={{ marginBottom: 4 }}>
              <input style={{ flex: 3 }} value={s.name} onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
              <input style={{ flex: 1 }} type="number" min={5} step={5} value={s.duration_min} onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, duration_min: Number(e.target.value) } : x))} />
              <input style={{ flex: 1 }} type="number" min={0} placeholder="€" value={s.price_eur ?? ""} onChange={(e) => setServices(services.map((x, j) => j === i ? { ...x, price_eur: e.target.value === "" ? null : Number(e.target.value) } : x))} />
              <button className="ghost" onClick={() => setServices(services.filter((_, j) => j !== i))}>✕</button>
            </div>
          ))}
          <p><button className="ghost" onClick={() => setServices([...services, { name: "", duration_min: 30, price_eur: null }])}>+ Servicio</button></p>
          <p><button disabled={busy || services.some((s) => !s.name.trim())} onClick={() => run(async () => {
            const { error } = await supabase.from("tenants").update({ services: services.filter((s) => s.name.trim()) }).eq("id", tenant.id);
            if (error) throw error;
            await callFn("google-oauth", { tenant_id: tenant.id, calendar_id: calId, timezone: tenant.timezone }, "select");
          })}>Guardar y terminar</button></p>
        </>}
      </div>}

      {step === 4 && tenant && <div className="card">
        <h3>✅ {tenant.name} está activa</h3>
        <p>El bot ya responde en su WhatsApp. Recuerda comprobar el webhook en la app de Meta.</p>
        <button onClick={onFinish}>Ir a Establecimientos</button>
      </div>}
    </div>
  );
}
