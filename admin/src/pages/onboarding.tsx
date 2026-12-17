import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Check, CheckCircle2, Clock, Copy, Link2, Loader2, MapPin, MessageCircle, PartyPopper, Scissors, Search, Smartphone, Star, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { callFn, supabase, type Service, type Tenant } from "@/lib/supabase";
import { useTenant } from "@/hooks/use-data";
import { ConnectWhatsApp } from "@/lib/whatsappSignup";
import { ErrorState, ListSkeleton, Surface } from "@/components/page";
import { ServicesEditor, servicesValid } from "@/components/services-editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

const STEPS = [
  { title: "Negocio en Google", hint: "Nombre, dirección, horario y enlace de reseñas", icon: MapPin },
  { title: "WhatsApp", hint: "El número del salón, sin cambiar de app", icon: MessageCircle },
  { title: "Calendario y servicios", hint: "Dónde reservar y cuánto dura cada cosa", icon: CalendarDays },
];

const SUGGESTED: Service[] = [
  { name: "Corte mujer", duration_min: 45, price_eur: null },
  { name: "Corte caballero", duration_min: 30, price_eur: null },
  { name: "Tinte", duration_min: 90, price_eur: null },
  { name: "Peinado", duration_min: 40, price_eur: null },
];

function currentStep(t: Tenant | undefined) {
  if (!t || !t.onboarding_places_done) return 0;
  if (!t.onboarding_whatsapp_done) return 1;
  if (!t.onboarding_calendar_done) return 2;
  return 3;
}

// Pasos del alta como recorrido visual: Google -> WhatsApp -> Calendar.
function Journey({ step, name }: { step: number; name?: string }) {
  return (
    <aside className="relative isolate flex min-h-0 flex-col overflow-hidden rounded-3xl bg-primary p-7 text-primary-foreground lg:p-9">
      {/* Fondo decorativo plano: anillos finos */}
      <svg className="pointer-events-none absolute -top-48 -right-48 -z-10 size-[30rem] opacity-20" viewBox="0 0 200 200" fill="none" aria-hidden>
        {[95, 78, 61, 44, 27].map((r) => <circle key={r} cx="100" cy="100" r={r} stroke="currentColor" strokeWidth=".6" />)}
      </svg>

      <Link to="/" className="inline-flex w-fit items-center gap-1.5 text-[.85rem] font-[500] text-primary-foreground/80 hover:text-primary-foreground hover:no-underline"><ArrowLeft className="size-4" /> Establecimientos</Link>
      <h1 className="mt-5 max-w-[16ch] text-[clamp(1.6rem,2.3vw,2.3rem)] leading-[1.08] font-[600] tracking-[-0.045em]">
        {name && step < 3 ? <>Alta de {name}</> : step === 3 ? "Alta completada" : "Dar de alta una peluquería"}
      </h1>
      <p className="mt-3 max-w-[38ch] text-[.95rem] text-primary-foreground/75">Tres conexiones y el bot empieza a atender. Unos tres minutos; puedes dejarlo a medias y seguir luego.</p>

      <ChatPreview name={name} />

      <ol className="mt-auto flex shrink-0 flex-col pt-6" aria-label="Pasos del alta">
        {STEPS.map((s, i) => {
          const done = i < step, active = i === step, Icon = s.icon;
          return (
            <li key={s.title} aria-current={active ? "step" : undefined} className="relative flex gap-4 pb-5 last:pb-0">
              {i < STEPS.length - 1 && <span className={cn("absolute top-12 bottom-1 left-6 w-px border-l-2 border-dashed", done ? "border-primary-foreground/70" : "border-primary-foreground/25")} aria-hidden />}
              <span className={cn("relative grid size-12 shrink-0 place-items-center rounded-2xl transition-colors",
                active ? "bg-primary-foreground text-primary" : done ? "bg-primary-foreground/20 text-primary-foreground" : "bg-primary-foreground/10 text-primary-foreground/60")}>
                <Icon className="size-5" />
                {done && <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-[#34c38f] text-white ring-2 ring-primary"><Check className="size-3" strokeWidth={3} /></span>}
              </span>
              <span className={cn("min-w-0 pt-1", !active && !done && "opacity-60")}>
                <span className="block text-[.78rem] font-[500] text-primary-foreground/70">Paso {i + 1}{done ? " · hecho" : active ? " · ahora" : ""}</span>
                <span className="block text-[1.02rem] font-[600] tracking-[-0.02em]">{s.title}</span>
                <span className="block text-[.84rem] text-primary-foreground/70">{s.hint}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

// Ilustración: así contestará el bot cuando termine el alta.
function ChatPreview({ name }: { name?: string }) {
  const bubble = "max-w-[85%] rounded-2xl px-3.5 py-2 text-[.84rem] leading-snug";
  return (
    <div className="my-6 hidden min-h-0 w-full max-w-sm shrink flex-col gap-2 self-center overflow-hidden rounded-3xl bg-primary-foreground/10 p-4 lg:[@media(min-height:820px)]:flex" aria-hidden>
      <div className="mb-1 flex items-center gap-2.5">
        <span className="grid size-8 place-items-center rounded-full bg-[#25d366] text-white"><MessageCircle className="size-4" /></span>
        <span className="leading-tight">
          <span className="block text-[.84rem] font-[600]">{name ?? "Tu peluquería"}</span>
          <span className="block text-[.72rem] text-primary-foreground/65">Responde el bot · en línea</span>
        </span>
      </div>
      <p className={cn(bubble, "self-start rounded-bl-md bg-primary-foreground/15")}>Hola! ¿Tenéis hueco el jueves por la tarde para corte?</p>
      <p className={cn(bubble, "self-end rounded-br-md bg-primary-foreground text-primary")}>¡Hola! Tengo el jueves a las 17:00 o a las 18:30. ¿Cuál te viene mejor?</p>
      <p className="flex items-center gap-1.5 self-center rounded-full bg-[#34c38f] px-3 py-1 text-[.75rem] font-[560] text-white"><CalendarDays className="size-3.5 shrink-0" /> Cita creada en su Google Calendar</p>
    </div>
  );
}

// Cabecera común de cada paso (lado derecho).
function StepHead({ n, title, children }: { n?: number; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-7">
      {n !== undefined && <p className="mb-2 text-[.82rem] font-[540] text-primary">Paso {n} de 3</p>}
      <h2 className="text-[clamp(1.4rem,2vw,1.9rem)] leading-tight font-[620] tracking-[-0.04em]">{title}</h2>
      {children && <p className="mt-2 max-w-[60ch] text-[.95rem] text-on-surface-variant">{children}</p>}
    </div>
  );
}

export default function Onboarding() {
  const { id } = useParams();
  const q = useTenant(id);
  const step = currentStep(q.data);

  return (
    <div className="grid flex-1 gap-4 md:-m-[clamp(.5rem,1vw,1.25rem)] md:min-h-0 lg:grid-cols-[minmax(20rem,0.85fr)_minmax(0,1.4fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-[clamp(1.5rem,3vw,3.5rem)]">
      <Journey step={step} name={q.data?.name} />
      <section className="flex min-h-0 flex-col lg:overflow-y-auto lg:pr-2">
        <div className="my-auto w-full max-w-3xl py-2">
          {q.error && <ErrorState error={q.error} />}
          {id && q.isLoading ? <ListSkeleton rows={3} /> : (
            <>
              {step === 0 && <PlacesStep tenant={q.data} />}
              {step === 1 && q.data && <WhatsAppStep t={q.data} />}
              {step === 2 && q.data && <CalendarStep t={q.data} />}
              {step === 3 && q.data && <Done t={q.data} />}
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function PlacesStep({ tenant }: { tenant?: Tenant }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [manual, setManual] = useState(false);
  const [m, setM] = useState({ name: tenant?.name ?? "", address: "" });

  const ensureTenant = async (name: string) => {
    if (tenant) return tenant.id;
    const { data, error } = await supabase.rpc("create_tenant", { p_name: name });
    if (error) throw error;
    return data as string;
  };
  const finish = async (id: string) => {
    await qc.invalidateQueries({ queryKey: ["tenant", id] });
    qc.invalidateQueries({ queryKey: ["tenants"] });
    navigate(`/alta/${id}`, { replace: true });
  };

  const lookup = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    let id: string | null = null;
    try {
      id = await ensureTenant(input.slice(0, 80));
      await callFn("places-lookup", { tenant_id: id, input });
      toast.success("Datos importados de Google");
      await finish(id);
    } catch (e) {
      setErr((e as Error).message);
      if (id && !tenant) navigate(`/alta/${id}`, { replace: true });
    } finally { setBusy(false); }
  };

  const saveManual = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr("");
    try {
      const id = await ensureTenant(m.name);
      const { error } = await supabase.rpc("set_tenant_basics", { p_id: id, p_name: m.name, p_address: m.address });
      if (error) throw error;
      await finish(id);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div>
      {!manual ? (
        <form onSubmit={lookup}>
          <StepHead n={1} title="Busca el negocio en Google">Pega el nombre con la ciudad o el enlace de Google Maps del salón.</StepHead>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-5 size-5 -translate-y-1/2 text-on-surface-variant" />
            <Input autoFocus value={input} onChange={(e) => setInput(e.target.value)} placeholder="Peluquería Lola, Madrid" className="h-14 rounded-full pl-13 text-[1rem]" aria-label="Nombre o enlace de Google Maps" />
          </div>
          {err && <p className="mt-3 flex items-start gap-2 type-body-md text-error"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{err}</p>}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <Button type="submit" size="lg" disabled={busy || input.trim().length < 3}>{busy && <Loader2 className="animate-spin" />}Importar de Google</Button>
            <Button type="button" variant="ghost" onClick={() => setManual(true)}>No está en Google: rellenar a mano</Button>
          </div>
          <div className="mt-10 grid gap-3 sm:grid-cols-3">
            {[
              { icon: MapPin, title: "Nombre y dirección", text: "Tal y como aparecen en Google Maps." },
              { icon: Clock, title: "Horario", text: "El bot no ofrece huecos fuera de él." },
              { icon: Star, title: "Enlace de reseñas", text: "Para pedir 5 estrellas tras cada cita." },
            ].map(({ icon: Icon, title, text }) => (
              <div key={title} className="rounded-2xl bg-surface-container-low p-4">
                <span className="grid size-9 place-items-center rounded-xl bg-primary-container text-primary"><Icon className="size-[18px]" /></span>
                <p className="mt-3 type-title-sm">{title}</p>
                <p className="mt-0.5 type-body-sm text-on-surface-variant">{text}</p>
              </div>
            ))}
          </div>
        </form>
      ) : (
        <form onSubmit={saveManual}>
          <StepHead n={1} title="Datos del salón">Sin ficha de Google no podremos pedir reseñas. El horario lo puedes poner después en la pestaña Horario.</StepHead>
          <div className="grid gap-4">
            <div><Label htmlFor="mname" className="mb-2 block type-label-lg">Nombre</Label><Input id="mname" autoFocus value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} /></div>
            <div><Label htmlFor="maddr" className="mb-2 block type-label-lg">Dirección</Label><Input id="maddr" value={m.address} onChange={(e) => setM({ ...m, address: e.target.value })} /></div>
          </div>
          {err && <p className="mt-3 type-body-md text-error">{err}</p>}
          <div className="mt-6 flex gap-2">
            <Button type="submit" size="lg" disabled={busy || !m.name.trim()}>{busy && <Loader2 className="animate-spin" />}Continuar</Button>
            <Button type="button" variant="ghost" onClick={() => setManual(false)}>Buscar en Google</Button>
          </div>
        </form>
      )}
    </div>
  );
}

function ImportedSummary({ t }: { t: Tenant }) {
  return (
    <div className="mb-6 inline-flex max-w-full items-center gap-2.5 rounded-full bg-success-container py-1.5 pr-4 pl-2 text-on-success-container">
      <CheckCircle2 className="size-5 shrink-0" />
      <span className="truncate type-body-md"><strong className="font-[600]">{t.name}</strong> · {t.address ?? "sin dirección"}{t.opening_hours?.weekdayDescriptions ? " · horario importado" : ""}</span>
    </div>
  );
}

function WhatsAppStep({ t }: { t: Tenant }) {
  const qc = useQueryClient();
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  // El dueño puede completar el enlace en otro dispositivo: revisamos cada 5 s.
  useEffect(() => {
    if (!link) return;
    const i = setInterval(() => qc.invalidateQueries({ queryKey: ["tenant", t.id] }), 5000);
    return () => clearInterval(i);
  }, [link, qc, t.id]);
  return (
    <>
      <ImportedSummary t={t} />
      <div>
        <StepHead n={2} title="Conecta el WhatsApp del salón">El dueño sigue usando su app WhatsApp Business con su número de siempre. Meta le pedirá escanear un código desde el móvil.</StepHead>
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="flex flex-col rounded-2xl border border-outline-variant p-5">
            <span className="grid size-10 place-items-center rounded-xl bg-primary-container text-primary"><Smartphone className="size-5" /></span>
            <p className="mt-4 type-title-md">Con el dueño delante</p>
            <p className="mt-1 mb-5 type-body-md text-on-surface-variant">Abre la ventana de Meta desde aquí y que escanee el código con su móvil.</p>
            <ConnectWhatsApp tenantId={t.id} onDone={() => { toast.success("WhatsApp conectado"); qc.invalidateQueries({ queryKey: ["tenant", t.id] }); }} />
          </div>
          <div className="flex flex-col rounded-2xl border border-outline-variant p-5">
            <span className="grid size-10 place-items-center rounded-xl bg-primary-container text-primary"><Link2 className="size-5" /></span>
            <p className="mt-4 type-title-md">A distancia</p>
            <p className="mt-1 mb-5 type-body-md text-on-surface-variant">Un enlace de un solo uso que caduca en 24 horas. Esta pantalla avanza sola cuando lo complete.</p>
            {!link ? (
              <Button variant="tonal" disabled={busy} onClick={async () => {
                setBusy(true);
                try { const r = await callFn<{ token: string }>("meta-signup", { action: "create_link", tenant_id: t.id }); setLink(`${window.location.origin}/connect/${r.token}`); }
                catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
              }}>{busy ? <Loader2 className="animate-spin" /> : <Link2 />} Crear enlace</Button>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-outline-variant bg-card px-3 py-1.5">
                <span className="min-w-0 flex-1 truncate type-body-md">{link}</span>
                <Button size="sm" variant="tonal" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>{copied ? <Check /> : <Copy />}{copied ? "Copiado" : "Copiar"}</Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

function CalendarStep({ t }: { t: Tenant }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [sp] = useSearchParams();
  const googleResult = sp.get("google");
  const [services, setServices] = useState<Service[]>(t.services.length ? t.services : SUGGESTED);
  const [busy, setBusy] = useState<string | null>(null);
  const [calId, setCalId] = useState<string>("");
  const [tz, setTz] = useState(t.timezone || "Europe/Madrid");
  const calendars = useQuery({
    queryKey: ["calendars", t.id], retry: false,
    queryFn: () => callFn<{ calendars: { id: string; summary: string; primary?: boolean }[] }>("google-oauth", { tenant_id: t.id }, "calendars"),
  });
  useEffect(() => {
    const cs = calendars.data?.calendars;
    if (cs?.length && !calId) setCalId((cs.find((c) => c.primary) ?? cs[0]).id);
  }, [calendars.data, calId]);
  useEffect(() => { if (googleResult === "error") toast.error("Google no ha dado acceso", { description: sp.get("reason") ?? undefined }); }, [googleResult, sp]);

  const connected = !!calendars.data;
  const connect = async () => {
    setBusy("oauth");
    try { const r = await callFn<{ url: string }>("google-oauth", { tenant_id: t.id }, "start"); window.location.href = r.url; }
    catch (e) { toast.error((e as Error).message); setBusy(null); }
  };
  const finish = async () => {
    setBusy("save");
    try {
      const { error } = await supabase.from("tenants").update({ services: services.map((s) => ({ ...s, name: s.name.trim() })) }).eq("id", t.id);
      if (error) throw error;
      await callFn("google-oauth", { tenant_id: t.id, calendar_id: calId, timezone: tz }, "select");
      await qc.invalidateQueries({ queryKey: ["tenant", t.id] });
      qc.invalidateQueries({ queryKey: ["tenants"] });
      navigate(`/alta/${t.id}`, { replace: true });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  return (
    <>
      <ImportedSummary t={t} />
      <StepHead n={3} title="Calendario y servicios">Dónde reserva el bot y qué servicios ofrece el salón, con su duración.</StepHead>
      <Surface className="p-6">
        <h3 className="flex items-center gap-2 type-title-md"><CalendarDays className="size-[18px] text-primary" /> Google Calendar</h3>
        {!connected ? (
          <>
            <p className="mt-1 type-body-md text-on-surface-variant">Inicia sesión con la cuenta de Google donde el salón apunta sus citas. Las reservas del bot aparecerán ahí, junto a las que ya tenga.</p>
            <Button className="mt-5" onClick={connect} disabled={busy === "oauth"}>{busy === "oauth" ? <Loader2 className="animate-spin" /> : <CalendarDays />} Conectar Google Calendar</Button>
          </>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <div>
              <Label className="mb-2 block type-label-lg">Calendario donde reservar</Label>
              <Select value={calId} onValueChange={setCalId}>
                <SelectTrigger className="h-10 w-full"><SelectValue placeholder="Elige un calendario" /></SelectTrigger>
                <SelectContent>{calendars.data!.calendars.map((c) => <SelectItem key={c.id} value={c.id}>{c.summary}{c.primary ? " (principal)" : ""}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div>
              <Label className="mb-2 block type-label-lg">Zona horaria</Label>
              <Select value={tz} onValueChange={setTz}>
                <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{["Europe/Madrid", "Atlantic/Canary"].map((z) => <SelectItem key={z} value={z}>{z === "Europe/Madrid" ? "Península y Baleares" : "Canarias"}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
        )}
      </Surface>
      <Surface className="mt-4 p-6">
        <h3 className="flex items-center gap-2 type-title-md"><Scissors className="size-[18px] text-primary" /> Servicios</h3>
        <p className="mt-1 mb-5 type-body-md text-on-surface-variant">Te proponemos los habituales; ajústalos a lo que ofrece el salón.</p>
        <ServicesEditor value={services} onChange={setServices} />
        <div className="mt-6 flex items-center gap-3">
          <Button onClick={finish} disabled={!connected || !calId || !servicesValid(services) || busy === "save"}>{busy === "save" && <Loader2 className="animate-spin" />}Terminar el alta</Button>
          {!connected && <span className="type-body-md text-on-surface-variant">Conecta primero el calendario.</span>}
        </div>
      </Surface>
    </>
  );
}

function Done({ t }: { t: Tenant }) {
  return (
    <div className="flex flex-col items-start gap-4">
      <span className="grid size-16 place-items-center rounded-2xl bg-success-container text-on-success-container"><PartyPopper className="size-7" /></span>
      <h2 className="text-[clamp(1.5rem,2.2vw,2.1rem)] leading-tight font-[620] tracking-[-0.04em]">{t.name} ya está atendiendo</h2>
      <p className="max-w-[56ch] text-[.95rem] text-on-surface-variant">Desde ahora el bot contesta en su WhatsApp y reserva en su calendario. Antes de avisar al dueño, prueba una conversación tú mismo.</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild size="lg"><Link to={`/peluquerias/${t.id}/probar`}>Probar el bot</Link></Button>
        <Button asChild size="lg" variant="tonal"><Link to={`/peluquerias/${t.id}`}>Ver la peluquería</Link></Button>
      </div>
    </div>
  );
}
