import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Check, Clock, Copy, ExternalLink, FlaskConical, Link2, Loader2, MessageCircle, MessageSquareText, MoreVertical, Plug, RefreshCw, Save, Scissors, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { callFn, supabase, costEur, isOnboarded, type Service, type Tenant } from "@/lib/supabase";
import { eur, fmtRelative, num } from "@/lib/format";
import { useTenant, useTenantStats } from "@/hooks/use-data";
import { PageHeader, ErrorState, ListSkeleton, Surface } from "@/components/page";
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

const TABS = [
  { id: "servicios", label: "Servicios", icon: Scissors },
  { id: "horario", label: "Horario", icon: Clock },
  { id: "bot", label: "Cómo habla", icon: MessageSquareText },
  { id: "probar", label: "Probar bot", icon: FlaskConical },
  { id: "conexiones", label: "Conexiones", icon: Plug },
] as const;

// Cabecera de cada sección del contenido.
function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="type-title-lg">{title}</h2>
      {description && <p className="mt-1 mb-5 max-w-[70ch] type-body-md text-on-surface-variant">{description}</p>}
      {children}
    </section>
  );
}

function useSaveTenant(id: string) {
  const qc = useQueryClient();
  return async (patch: Partial<Tenant>, okMsg: string) => {
    const { error } = await supabase.from("tenants").update(patch).eq("id", id);
    if (error) { toast.error(error.message); return false; }
    toast.success(okMsg);
    qc.invalidateQueries({ queryKey: ["tenant", id] });
    qc.invalidateQueries({ queryKey: ["tenants"] });
    return true;
  };
}

function SaveBar({ dirty, saving, onSave, onReset, disabled }: { dirty: boolean; saving: boolean; onSave: () => void; onReset: () => void; disabled?: boolean }) {
  return (
    <div className="mt-6 flex items-center gap-2">
      <Button onClick={onSave} disabled={!dirty || saving || disabled}>{saving ? <Loader2 className="animate-spin" /> : <Save />} Guardar cambios</Button>
      {dirty && <Button variant="ghost" onClick={onReset} disabled={saving}>Descartar</Button>}
    </div>
  );
}

// Columna lateral: uso del mes y estado de las conexiones.
function Summary({ t, onConnections }: { t: Tenant; onConnections: () => void }) {
  const s = useTenantStats().data?.[t.id];
  const stats = [
    { label: "Citas reservadas", value: s ? num(Number(s.bookings_month)) : "—" },
    { label: "Reseñas pedidas", value: s ? num(Number(s.reviews_sent_month)) : "—" },
    { label: "Coste del modelo", value: s ? eur(costEur(Number(s.tokens_in_month), Number(s.tokens_out_month))) : "—" },
  ];
  const conns = [
    { label: "WhatsApp", st: t.meta_token_status, hint: t.webhook_last_at ? `Último mensaje ${fmtRelative(t.webhook_last_at)}` : "Sin mensajes todavía" },
    { label: "Google Calendar", st: t.google_token_status, hint: t.google_token_status === "error" ? "Hay que volver a conectarlo" : "Reserva en su calendario" },
  ];
  return (
    <aside className="flex flex-col gap-4">
      <div className="rounded-xl border border-outline-variant p-5">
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
      <div className="rounded-xl border border-outline-variant p-5">
        <h3 className="mb-3 type-title-sm">Conexiones</h3>
        <ul className="flex flex-col gap-3">
          {conns.map((c) => (
            <li key={c.label} className="flex items-start gap-2.5">
              <span className={c.st === "ok" ? "mt-1.5 size-2 shrink-0 rounded-full bg-success" : c.st === "error" ? "mt-1.5 size-2 shrink-0 rounded-full bg-error" : "mt-1.5 size-2 shrink-0 rounded-full bg-outline"} />
              <span className="min-w-0">
                <span className={c.st === "error" ? "block type-body-md text-error" : "block type-body-md"}>{c.label}</span>
                <span className="block type-body-sm text-on-surface-variant">{c.hint}</span>
              </span>
            </li>
          ))}
        </ul>
        <button onClick={onConnections} className="mt-4 type-label-lg text-[var(--md-link)] hover:underline">Ver conexiones</button>
      </div>
    </aside>
  );
}

export default function TenantDetail() {
  const { id = "", tab = "servicios" } = useParams();
  const navigate = useNavigate();
  const q = useTenant(id);
  const save = useSaveTenant(id);
  const qc = useQueryClient();

  if (q.isLoading) return <ListSkeleton rows={6} />;
  if (q.error || !q.data) return <ErrorState error={q.error ?? new Error("No existe esta peluquería")} />;
  const t = q.data;
  if (!isOnboarded(t)) return <Navigate to={`/alta/${t.id}`} replace />;

  const go = (key: string) => navigate(`/peluquerias/${t.id}/${key}`, { replace: true });
  const remove = async () => {
    const { error } = await supabase.rpc("delete_tenant", { p_id: t.id });
    if (error) return toast.error(error.message);
    toast.success(`${t.name} eliminada`);
    qc.invalidateQueries({ queryKey: ["tenants"] });
    navigate("/");
  };

  return (
    <div>
      <PageHeader
        back={<Link to="/" className="mb-2 inline-flex items-center gap-1.5 text-[.85rem] text-[var(--md-link)]"><ArrowLeft className="size-4" /> Establecimientos</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{t.name} <TenantStatus t={t} /></span>}
        description={t.address}
        actions={
          <>
            <label className="flex h-10 items-center gap-3 rounded-full border border-outline-variant pr-2.5 pl-4">
              <span className="type-label-lg">{t.panel_paused ? "Bot pausado" : "Bot activo"}</span>
              <Switch checked={!t.panel_paused} onCheckedChange={(on) => save({ panel_paused: !on }, on ? "El bot vuelve a atender en este salón" : "Bot pausado en este salón: los mensajes se guardan sin respuesta")} aria-label="Bot activo en esta peluquería" />
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="text-on-surface-variant" aria-label="Más acciones"><MoreVertical /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <Confirm destructive title={`¿Eliminar ${t.name}?`} confirmLabel="Eliminar peluquería" onConfirm={remove}
                  description="Se borran sus conversaciones, citas e integraciones de pelubot. No se toca su Google Calendar ni su WhatsApp, pero el bot dejará de responder."
                  trigger={<DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}><Trash2 /> Eliminar peluquería</DropdownMenuItem>} />
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-10 xl:grid-cols-[12rem_minmax(0,1fr)_17rem]">
        <nav aria-label="Secciones" className="flex gap-1 overflow-x-auto [scrollbar-width:none] lg:sticky lg:top-0 lg:flex-col lg:self-start">
          {TABS.map(({ id: key, label, icon: Icon }) => (
            <button key={key} aria-current={tab === key ? "page" : undefined} onClick={() => go(key)}
              className={cn("flex shrink-0 items-center gap-2.5 rounded-full px-3.5 py-2 text-left type-label-lg transition-colors",
                tab === key ? "bg-secondary-container text-on-secondary-container" : "text-on-surface-variant hover:bg-surface-container hover:text-on-surface")}>
              <Icon className="size-4" /> {label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {tab === "servicios" && <ServicesTab t={t} save={save} />}
          {tab === "horario" && <HoursTab t={t} save={save} />}
          {tab === "bot" && <BotTab t={t} save={save} />}
          {tab === "probar" && <Section title="Probar bot" description="Simula una conversación como si fueras una clienta. No se envía nada por WhatsApp ni se reserva en el calendario real."><Sandbox tenantId={t.id} /></Section>}
          {tab === "conexiones" && <ConnectionsTab t={t} />}
        </div>
        <div className="max-xl:hidden"><Summary t={t} onConnections={() => go("conexiones")} /></div>
      </div>
    </div>
  );
}

type SaveFn = ReturnType<typeof useSaveTenant>;

function ServicesTab({ t, save }: { t: Tenant; save: SaveFn }) {
  const [v, setV] = useState<Service[]>(t.services);
  const [saving, setSaving] = useState(false);
  useEffect(() => setV(t.services), [t.services]);
  const dirty = JSON.stringify(v) !== JSON.stringify(t.services);
  return (
    <Section title="Servicios" description="El bot solo reserva estos servicios y usa su duración para buscar huecos libres. Si un precio queda vacío, dirá que lo confirma el salón.">
    <Surface className="p-6">
      <ServicesEditor value={v} onChange={setV} />
      <SaveBar dirty={dirty} saving={saving} disabled={!servicesValid(v)} onReset={() => setV(t.services)}
        onSave={async () => { setSaving(true); await save({ services: v.map((s) => ({ ...s, name: s.name.trim() })) }, "Servicios guardados"); setSaving(false); }} />
    </Surface>
    </Section>
  );
}

function HoursTab({ t, save }: { t: Tenant; save: SaveFn }) {
  const initial = fromOpeningHours(t.opening_hours);
  const [v, setV] = useState<WeekHours>(initial);
  const [saving, setSaving] = useState(false);
  useEffect(() => setV(fromOpeningHours(t.opening_hours)), [t.opening_hours]);
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const problem = hoursProblems(v);
  return (
    <Section title="Horario de apertura" description="Se importó de Google. El bot no propone huecos fuera de estos tramos aunque el calendario esté libre.">
    <Surface className="p-6">
      <HoursEditor value={v} onChange={setV} />
      {problem && <p className="mt-3 type-body-md text-error">{problem}</p>}
      <SaveBar dirty={dirty} saving={saving} disabled={!!problem} onReset={() => setV(initial)}
        onSave={async () => { setSaving(true); await save({ opening_hours: toOpeningHours(v) }, "Horario guardado"); setSaving(false); }} />
    </Surface>
    </Section>
  );
}

const TONES = ["cercano y amable", "directo y con humor", "cálido y profesional", "formal y educado"];

function BotTab({ t, save }: { t: Tenant; save: SaveFn }) {
  const init = { tone: t.tone, system_prompt: t.system_prompt, bot_pause_minutes: t.bot_pause_minutes, name: t.name };
  const [v, setV] = useState(init);
  const [saving, setSaving] = useState(false);
  useEffect(() => setV({ tone: t.tone, system_prompt: t.system_prompt, bot_pause_minutes: t.bot_pause_minutes, name: t.name }), [t]);
  const dirty = JSON.stringify(v) !== JSON.stringify(init);
  return (
    <Section title="Cómo habla el bot" description="Se suma a las reglas fijas: no inventar precios, confirmar antes de reservar y pasar al dueño lo que no sepa.">
    <Surface className="p-6">
      <div className="grid gap-5 sm:grid-cols-2">
        <div>
          <Label htmlFor="name" className="mb-2 block type-label-lg">Nombre con el que se presenta</Label>
          <Input id="name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </div>
        <div>
          <Label className="mb-2 block type-label-lg">Tono</Label>
          <Select value={TONES.includes(v.tone) ? v.tone : "__custom"} onValueChange={(x) => setV({ ...v, tone: x === "__custom" ? "" : x })}>
            <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TONES.map((x) => <SelectItem key={x} value={x} className="first-letter:uppercase">{x[0].toUpperCase() + x.slice(1)}</SelectItem>)}
              <SelectItem value="__custom">Otro…</SelectItem>
            </SelectContent>
          </Select>
          {!TONES.includes(v.tone) && <Input className="mt-2" value={v.tone} onChange={(e) => setV({ ...v, tone: e.target.value })} placeholder="Describe el tono, p. ej. «juvenil, con emojis»" />}
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="prompt" className="mb-2 block type-label-lg">Instrucciones propias del salón</Label>
          <Textarea id="prompt" rows={6} value={v.system_prompt} onChange={(e) => setV({ ...v, system_prompt: e.target.value })}
            placeholder="Ej.: Los sábados no hacemos mechas. Si preguntan por novias, pasa la conversación al dueño." />
        </div>
        <div className="sm:col-span-2">
          <Label className="mb-2 block type-label-lg">Cuando el dueño escribe desde su móvil, el bot se calla durante</Label>
          <Select value={String(v.bot_pause_minutes)} onValueChange={(x) => setV({ ...v, bot_pause_minutes: Number(x) })}>
            <SelectTrigger className="h-10 w-56"><SelectValue /></SelectTrigger>
            <SelectContent>{[...new Set([15, 30, 60, 120, 240, 480, v.bot_pause_minutes])].sort((a, b) => a - b).map((m) => <SelectItem key={m} value={String(m)}>{m < 60 ? `${m} minutos` : m === 60 ? "1 hora" : `${m / 60} horas`}</SelectItem>)}</SelectContent>
          </Select>
          <p className="mt-2 type-body-sm text-on-surface-variant">Cuenta desde el último mensaje del dueño en esa conversación.</p>
        </div>
      </div>
      <SaveBar dirty={dirty} saving={saving} disabled={!v.name.trim() || !v.tone.trim()} onReset={() => setV(init)}
        onSave={async () => { setSaving(true); await save({ ...v, name: v.name.trim(), tone: v.tone.trim() }, "Ajustes del bot guardados"); setSaving(false); }} />
    </Surface>
    </Section>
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

function ConnectionsTab({ t }: { t: Tenant }) {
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
    <Section title="Conexiones" description="El estado se actualiza cada vez que el bot las usa.">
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
