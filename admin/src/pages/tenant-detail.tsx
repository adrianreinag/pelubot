import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Check, Clock, Copy, ExternalLink, FlaskConical, Link2, Loader2, MessageCircle, MessageSquareText, MoreVertical, Plug, RefreshCw, Scissors, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { callFn, supabase, costEur, isOnboarded, type Service, type Tenant } from "@/lib/supabase";
import { eur, fmtRelative, num } from "@/lib/format";
import { useTenant, useTenantStats } from "@/hooks/use-data";
import { ErrorState, ListSkeleton, Surface } from "@/components/page";
import { ConnectionStatus, TenantStatus } from "@/components/status";
import { Confirm } from "@/components/confirm";
import { ServicesEditor, servicesValid } from "@/components/services-editor";
import { HoursEditor, fromOpeningHours, hoursProblems, toOpeningHours, type WeekHours } from "@/components/hours-editor";
import { Sandbox } from "@/components/sandbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";

// Una sola página que se recorre con scroll; el índice lateral sigue la sección visible.
const SECTIONS = [
  { id: "servicios", label: "Servicios", icon: Scissors },
  { id: "horario", label: "Horario", icon: Clock },
  { id: "bot", label: "Cómo habla", icon: MessageSquareText },
  { id: "conexiones", label: "Conexiones", icon: Plug },
] as const;

const TONES = ["cercano y amable", "directo y con humor", "cálido y profesional", "formal y educado"];

type Draft = { services: Service[]; hours: WeekHours; name: string; tone: string; system_prompt: string; bot_pause_minutes: number };
const draftOf = (t: Tenant): Draft => ({ services: t.services, hours: fromOpeningHours(t.opening_hours), name: t.name, tone: t.tone, system_prompt: t.system_prompt, bot_pause_minutes: t.bot_pause_minutes });
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function Section({ id, title, description, children }: { id: string; title: string; description?: string; children: React.ReactNode }) {
  return (
    <section id={id} data-section className="scroll-mt-6">
      <h2 className="type-title-lg">{title}</h2>
      {description && <p className="mt-1 mb-5 max-w-[70ch] type-body-md text-on-surface-variant">{description}</p>}
      {children}
    </section>
  );
}

// Marca la sección visible dentro del contenedor con scroll (<main>).
function useScrollSpy(ready: boolean) {
  const [active, setActive] = useState<string>(SECTIONS[0].id);
  useEffect(() => {
    if (!ready) return;
    const root = document.querySelector("main");
    const els = [...document.querySelectorAll<HTMLElement>("[data-section]")];
    if (!root || !els.length) return;
    // La activa es la última cuyo título ya pasó el primer tercio; al final del todo, la última.
    const pick = () => {
      if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) return setActive(els.at(-1)!.id);
      const line = root.getBoundingClientRect().top + root.clientHeight * 0.33;
      setActive((els.filter((el) => el.getBoundingClientRect().top <= line).at(-1) ?? els[0]).id);
    };
    pick();
    root.addEventListener("scroll", pick, { passive: true });
    return () => root.removeEventListener("scroll", pick);
  }, [ready]);
  return [active, setActive] as const;
}

function Summary({ t }: { t: Tenant }) {
  const s = useTenantStats().data?.[t.id];
  const stats = [
    { label: "Citas reservadas", value: s ? num(Number(s.bookings_month)) : "—" },
    { label: "Reseñas pedidas", value: s ? num(Number(s.reviews_sent_month)) : "—" },
    { label: "Coste del modelo", value: s ? eur(costEur(Number(s.tokens_in_month), Number(s.tokens_out_month))) : "—" },
  ];
  const dot = (st: Tenant["meta_token_status"]) => cn("mt-1.5 size-2 shrink-0 rounded-full", st === "ok" ? "bg-success" : st === "error" ? "bg-error" : "bg-outline");
  return (
    <aside className="flex flex-col gap-6 rounded-xl border border-outline-variant p-5">
      <div>
        <h3 className="mb-3 type-title-sm">Este mes</h3>
        <dl className="flex flex-col gap-2.5">
          {stats.map((x) => (
            <div key={x.label} className="flex items-baseline justify-between gap-3">
              <dt className="type-body-md text-on-surface-variant">{x.label}</dt>
              <dd className="type-title-sm tabular-nums">{x.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="border-t border-outline-variant pt-5">
        <h3 className="mb-3 type-title-sm">Conexiones</h3>
        <ul className="flex flex-col gap-3">
          <li className="flex items-start gap-2.5"><span className={dot(t.meta_token_status)} /><span><span className={cn("block type-body-md", t.meta_token_status === "error" && "text-error")}>WhatsApp</span><span className="block type-body-sm text-on-surface-variant">{t.webhook_last_at ? `Último mensaje ${fmtRelative(t.webhook_last_at)}` : "Sin mensajes todavía"}</span></span></li>
          <li className="flex items-start gap-2.5"><span className={dot(t.google_token_status)} /><span><span className={cn("block type-body-md", t.google_token_status === "error" && "text-error")}>Google Calendar</span><span className="block type-body-sm text-on-surface-variant">{t.google_token_status === "error" ? "Hay que volver a conectarlo" : "Reserva en su calendario"}</span></span></li>
        </ul>
      </div>
    </aside>
  );
}

export default function TenantDetail() {
  const { id = "", tab } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useTenant(id);
  const t = q.data;

  const base = useMemo(() => (t ? draftOf(t) : null), [t]);
  const [draft, setDraft] = useState<Draft | null>(null);
  // Si llegan datos nuevos (guardado, refetch), solo se reemplaza el borrador si no hay cambios a medias.
  const prevBase = useRef<Draft | null>(null);
  useEffect(() => {
    if (!base) return;
    setDraft((cur) => (!cur || same(cur, prevBase.current) ? base : cur));
    prevBase.current = base;
  }, [base]);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(tab === "probar");
  const [active, setActive] = useScrollSpy(!!draft);
  const jumped = useRef(false);

  // Enlaces antiguos (/peluquerias/:id/horario) saltan a su sección.
  useEffect(() => {
    if (!draft || jumped.current || !tab || tab === "probar") return;
    jumped.current = true;
    document.getElementById(tab)?.scrollIntoView();
  }, [draft, tab]);

  if (q.isLoading || (t && !draft)) return <ListSkeleton rows={6} />;
  if (q.error || !t) return <ErrorState error={q.error ?? new Error("No existe esta peluquería")} />;
  if (!isOnboarded(t)) return <Navigate to={`/alta/${t.id}`} replace />;
  const d = draft!;
  const set = (p: Partial<Draft>) => setDraft({ ...d, ...p });

  const changed = {
    services: !same(d.services, base!.services),
    hours: !same(d.hours, base!.hours),
    bot: !same([d.name, d.tone, d.system_prompt, d.bot_pause_minutes], [base!.name, base!.tone, base!.system_prompt, base!.bot_pause_minutes]),
  };
  const dirty = changed.services || changed.hours || changed.bot;
  const hoursProblem = hoursProblems(d.hours);
  const problem = !servicesValid(d.services) ? "Revisa los servicios: todos necesitan nombre." : hoursProblem ? hoursProblem : !d.name.trim() || !d.tone.trim() ? "El bot necesita un nombre y un tono." : null;

  const update = async (patch: Partial<Tenant>, ok: string) => {
    const { error } = await supabase.from("tenants").update(patch).eq("id", t.id);
    if (error) { toast.error(error.message); return false; }
    toast.success(ok);
    await qc.invalidateQueries({ queryKey: ["tenant", t.id] });
    qc.invalidateQueries({ queryKey: ["tenants"] });
    return true;
  };
  const saveAll = async () => {
    const patch: Partial<Tenant> = {};
    if (changed.services) patch.services = d.services.map((s) => ({ ...s, name: s.name.trim() }));
    if (changed.hours) patch.opening_hours = toOpeningHours(d.hours);
    if (changed.bot) Object.assign(patch, { name: d.name.trim(), tone: d.tone.trim(), system_prompt: d.system_prompt, bot_pause_minutes: d.bot_pause_minutes });
    setSaving(true); await update(patch, "Cambios guardados"); setSaving(false);
  };
  const remove = async () => {
    const { error } = await supabase.rpc("delete_tenant", { p_id: t.id });
    if (error) return toast.error(error.message);
    toast.success(`${t.name} eliminada`);
    qc.invalidateQueries({ queryKey: ["tenants"] });
    navigate("/");
  };
  const jump = (key: string) => { setActive(key); document.getElementById(key)?.scrollIntoView({ behavior: "smooth" }); };

  return (
    <div className="pb-24">
      {/* Cabecera */}
      <Link to="/" className="mb-2 inline-flex items-center gap-1.5 text-[.85rem] text-[var(--md-link)]"><ArrowLeft className="size-4" /> Establecimientos</Link>
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-3 type-headline-md">{t.name} <TenantStatus t={t} /></h1>
          <p className="mt-1 type-body-md text-on-surface-variant">{t.address}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="tonal" onClick={() => setTesting(true)}><FlaskConical /> Probar bot</Button>
          <label className="flex h-10 items-center gap-3 rounded-full border border-outline-variant pr-2.5 pl-4">
            <span className="type-label-lg">{t.panel_paused ? "Bot pausado" : "Bot activo"}</span>
            <Switch checked={!t.panel_paused} onCheckedChange={(on) => update({ panel_paused: !on }, on ? "El bot vuelve a atender en este salón" : "Bot pausado: los mensajes se guardan sin respuesta")} aria-label="Bot activo en esta peluquería" />
          </label>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="text-on-surface-variant" aria-label="Más acciones"><MoreVertical /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <Confirm destructive title={`¿Eliminar ${t.name}?`} confirmLabel="Eliminar peluquería" onConfirm={remove}
                description="Se borran sus conversaciones, citas e integraciones de pelubot. No se toca su Google Calendar ni su WhatsApp, pero el bot dejará de responder."
                trigger={<DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}><Trash2 /> Eliminar peluquería</DropdownMenuItem>} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[11rem_minmax(0,1fr)_17rem]">
        {/* Índice */}
        <nav aria-label="Secciones" className="sticky top-0 z-10 -mx-1 flex gap-1 overflow-x-auto bg-card px-1 py-1 [scrollbar-width:none] lg:flex-col lg:self-start">
          {SECTIONS.map(({ id: key, label, icon: Icon }) => {
            const mark = (key === "servicios" && changed.services) || (key === "horario" && changed.hours) || (key === "bot" && changed.bot);
            return (
              <button key={key} aria-current={active === key ? "true" : undefined} onClick={() => jump(key)}
                className={cn("flex shrink-0 items-center gap-2.5 rounded-full px-3.5 py-2 text-left type-label-lg transition-colors",
                  active === key ? "bg-secondary-container text-on-secondary-container" : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface")}>
                <Icon className="size-4" /> {label}
                {mark && <span className="ml-auto size-1.5 rounded-full bg-primary" aria-label="con cambios" />}
              </button>
            );
          })}
        </nav>

        {/* Contenido */}
        <div className="flex min-w-0 flex-col gap-12">
          <Section id="servicios" title="Servicios" description="El bot solo reserva estos servicios y usa su duración para buscar huecos libres. Si un precio queda vacío, dirá que lo confirma el salón.">
            <Surface className="p-6"><ServicesEditor value={d.services} onChange={(services) => set({ services })} /></Surface>
          </Section>

          <Section id="horario" title="Horario de apertura" description="Se importó de Google. El bot no propone huecos fuera de estos tramos aunque el calendario esté libre.">
            <Surface className="p-6">
              <HoursEditor value={d.hours} onChange={(hours) => set({ hours })} />
              {hoursProblem && <p className="mt-3 type-body-md text-error">{hoursProblem}</p>}
            </Surface>
          </Section>

          <Section id="bot" title="Cómo habla el bot" description="Se suma a las reglas fijas: no inventar precios, confirmar antes de reservar y pasar al dueño lo que no sepa.">
            <Surface className="grid gap-5 p-6 sm:grid-cols-2">
              <div>
                <Label htmlFor="name" className="mb-2 block type-label-lg">Nombre con el que se presenta</Label>
                <Input id="name" value={d.name} onChange={(e) => set({ name: e.target.value })} />
              </div>
              <div>
                <Label className="mb-2 block type-label-lg">Tono</Label>
                <Select value={TONES.includes(d.tone) ? d.tone : "__custom"} onValueChange={(x) => set({ tone: x === "__custom" ? "" : x })}>
                  <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {TONES.map((x) => <SelectItem key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</SelectItem>)}
                    <SelectItem value="__custom">Otro…</SelectItem>
                  </SelectContent>
                </Select>
                {!TONES.includes(d.tone) && <Input className="mt-2" value={d.tone} onChange={(e) => set({ tone: e.target.value })} placeholder="Describe el tono, p. ej. «juvenil, con emojis»" />}
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="prompt" className="mb-2 block type-label-lg">Instrucciones propias del salón</Label>
                <Textarea id="prompt" rows={4} value={d.system_prompt} onChange={(e) => set({ system_prompt: e.target.value })}
                  placeholder="Ej.: Los sábados no hacemos mechas. Si preguntan por novias, pasa la conversación al dueño." />
              </div>
              <div className="sm:col-span-2">
                <Label className="mb-2 block type-label-lg">Cuando el dueño escribe desde su móvil, el bot se calla durante</Label>
                <Select value={String(d.bot_pause_minutes)} onValueChange={(x) => set({ bot_pause_minutes: Number(x) })}>
                  <SelectTrigger className="h-10 w-56"><SelectValue /></SelectTrigger>
                  <SelectContent>{[...new Set([15, 30, 60, 120, 240, 480, d.bot_pause_minutes])].sort((a, b) => a - b).map((m) => <SelectItem key={m} value={String(m)}>{m < 60 ? `${m} minutos` : m === 60 ? "1 hora" : `${m / 60} horas`}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </Surface>
          </Section>

          <ConnectionsSection t={t} />
        </div>

        <div className="max-xl:hidden xl:sticky xl:top-0 xl:self-start"><Summary t={t} /></div>
      </div>

      {/* Barra de guardado: aparece solo con cambios, para todas las secciones a la vez */}
      <div className={cn("pointer-events-none sticky bottom-4 z-20 mt-6 flex justify-center transition-all duration-200", dirty ? "translate-y-0 opacity-100" : "translate-y-3 opacity-0")} aria-hidden={!dirty}>
        <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-on-surface py-2 pr-2 pl-5 text-surface">
          <span className="type-body-md">{problem ?? "Tienes cambios sin guardar"}</span>
          <Button variant="ghost" size="sm" className="text-surface hover:bg-surface/10 hover:text-surface" onClick={() => setDraft(base)} disabled={saving} tabIndex={dirty ? 0 : -1}>Descartar</Button>
          <Button size="sm" onClick={saveAll} disabled={saving || !!problem} tabIndex={dirty ? 0 : -1}>{saving ? <Loader2 className="animate-spin" /> : <Check />} Guardar</Button>
        </div>
      </div>

      {/* Probar bot sin salir de la página */}
      <Sheet open={testing} onOpenChange={setTesting}>
        <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-lg">
          <SheetHeader className="border-b border-outline-variant px-5 py-4">
            <SheetTitle>Probar bot</SheetTitle>
            <SheetDescription className="sr-only">Conversación de prueba con el bot del salón.</SheetDescription>
          </SheetHeader>
          <Sandbox tenantId={t.id} className="h-auto min-h-0 flex-1 rounded-none border-0" />
        </SheetContent>
      </Sheet>
    </div>
  );
}

function CopyField({ value, label }: { value: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-low px-3 py-1.5">
      <span className="min-w-0 flex-1 truncate type-body-md" title={value}>{value}</span>
      <Button variant="ghost" size="icon-sm" aria-label={`Copiar ${label}`} onClick={async () => { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? <Check /> : <Copy />}</Button>
    </div>
  );
}

function ConnectionsSection({ t }: { t: Tenant }) {
  const qc = useQueryClient();
  const [checking, setChecking] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const check = async () => {
    setChecking(true);
    try {
      const r = await callFn<{ results: { meta?: string; google?: string; webhook_subscribed?: boolean }[] }>("tenant-health", { tenant_id: t.id });
      const x = r.results[0] ?? {};
      if (x.meta === "error" || x.google === "error") toast.error("Hay una conexión que no funciona", { description: "Revisa el detalle en cada tarjeta." });
      else toast.success("Conexiones comprobadas");
      qc.invalidateQueries({ queryKey: ["tenant", t.id] });
    } catch (e) { toast.error((e as Error).message); }
    finally { setChecking(false); }
  };

  return (
    <Section id="conexiones" title="Conexiones" description="El estado se actualiza cada vez que el bot las usa.">
    <div className="grid gap-4 2xl:grid-cols-2">
      <Surface className="flex flex-col gap-4 p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-surface-container text-on-surface"><MessageCircle className="size-5" /></span>
          <div className="flex-1"><p className="type-title-md">WhatsApp</p><p className="type-body-sm text-on-surface-variant">Coexistence: el dueño sigue usando su app</p></div>
          <ConnectionStatus status={t.meta_token_status} label={t.meta_token_status === "ok" ? "Conectado" : t.meta_token_status === "error" ? "Con error" : "Sin comprobar"} />
        </div>
        {t.meta_token_error && <p className="rounded-md bg-error-container px-3 py-2 type-body-md text-on-error-container">{t.meta_token_error}</p>}
        <dl className="grid grid-cols-2 gap-3 type-body-md">
          <div><dt className="type-body-sm text-on-surface-variant">ID del número</dt><dd className="truncate">{t.phone_number_id ?? "—"}</dd></div>
          <div><dt className="type-body-sm text-on-surface-variant">Último mensaje recibido</dt><dd>{t.webhook_last_at ? fmtRelative(t.webhook_last_at) : "Ninguno"}</dd></div>
        </dl>
        <div className="mt-auto flex flex-wrap gap-2">
          <Button variant="tonal" disabled={busy === "link"} onClick={async () => {
            setBusy("link");
            try { const r = await callFn<{ token: string }>("meta-signup", { action: "create_link", tenant_id: t.id }); setLink(`${window.location.origin}/connect/${r.token}`); }
            catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
          }}><Link2 /> Enlace para reconectar</Button>
        </div>
        {link && <div><p className="mb-1 type-body-sm text-on-surface-variant">Envíaselo al dueño. Sirve una vez y caduca en 24 horas.</p><CopyField value={link} label="enlace" /></div>}
      </Surface>

      <Surface className="flex flex-col gap-4 p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-surface-container text-on-surface"><CalendarDays className="size-5" /></span>
          <div className="flex-1"><p className="type-title-md">Google Calendar</p><p className="type-body-sm text-on-surface-variant">Donde el bot consulta huecos y reserva</p></div>
          <ConnectionStatus status={t.google_token_status} label={t.google_token_status === "ok" ? "Conectado" : t.google_token_status === "error" ? "Desconectado" : "Sin comprobar"} />
        </div>
        {t.google_token_error && <p className="rounded-md bg-error-container px-3 py-2 type-body-md text-on-error-container">Google ha retirado el permiso ({t.google_token_error}). Vuelve a conectar el calendario con la cuenta del salón.</p>}
        <div className="mt-auto flex flex-wrap gap-2">
          <Button variant={t.google_token_status === "error" ? "default" : "tonal"} disabled={busy === "google"} onClick={async () => {
            setBusy("google");
            try { const r = await callFn<{ url: string }>("google-oauth", { tenant_id: t.id }, "start"); window.location.href = r.url; }
            catch (e) { toast.error((e as Error).message); setBusy(null); }
          }}>{busy === "google" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Volver a conectar</Button>
        </div>
      </Surface>

      <Surface className="flex flex-col gap-4 p-6 2xl:col-span-2">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-surface-container text-on-surface"><Star className="size-5" /></span>
          <div className="flex-1"><p className="type-title-md">Enlace de reseñas</p><p className="type-body-sm text-on-surface-variant">El bot lo envía entre 1 y 3 horas después de cada cita, una sola vez, si la clienta escribió en las últimas 24 horas.</p></div>
          {t.google_review_url && <Button asChild variant="ghost" size="sm"><a href={t.google_review_url} target="_blank" rel="noreferrer">Abrir <ExternalLink /></a></Button>}
        </div>
        {t.google_review_url ? <CopyField value={t.google_review_url} label="enlace de reseñas" /> : <p className="type-body-md text-on-surface-variant">Sin enlace: falta el negocio de Google.</p>}
      </Surface>

      <div className="2xl:col-span-2">
        <Button variant="tonal" onClick={check} disabled={checking}>{checking ? <Loader2 className="animate-spin" /> : <RefreshCw />} Comprobar conexiones ahora</Button>
      </div>
    </div>
    </Section>
  );
}
