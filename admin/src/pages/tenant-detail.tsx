import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Check, Clock, Copy, ExternalLink, FlaskConical, Link2, Loader2, MessageCircle, MessageSquareText, MoreVertical, Pencil, RefreshCw, Scissors, Star, Trash2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { callFn, supabase, costEur, isOnboarded, type Service, type Tenant } from "@/lib/supabase";
import { eur, fmtDuration, fmtRelative, num } from "@/lib/format";
import { useTenant, useTenantStats } from "@/hooks/use-data";
import { ErrorState, ListSkeleton } from "@/components/page";
import { TenantStatus } from "@/components/status";
import { Confirm } from "@/components/confirm";
import { ServicesEditor, servicesValid } from "@/components/services-editor";
import { DAYS, HoursEditor, fromOpeningHours, hoursProblems, toOpeningHours, type WeekHours } from "@/components/hours-editor";
import { Sandbox } from "@/components/sandbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";

const TONES = ["cercano y amable", "directo y con humor", "cálido y profesional", "formal y educado"];
const pauseLabel = (m: number) => (m < 60 ? `${m} minutos` : m === 60 ? "1 hora" : `${m / 60} horas`);

type Save = (patch: Partial<Tenant>, ok: string) => Promise<boolean>;
type Editing = null | "servicios" | "horario" | "bot" | "probar";

// Ficha de solo lectura: cada bloque se edita en un panel lateral.
export default function TenantDetail() {
  const { id = "", tab } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const q = useTenant(id);
  const [editing, setEditing] = useState<Editing>(tab === "probar" ? "probar" : tab === "servicios" || tab === "horario" || tab === "bot" ? tab : null);

  if (q.isLoading) return <ListSkeleton rows={6} />;
  if (q.error || !q.data) return <ErrorState error={q.error ?? new Error("No existe esta peluquería")} />;
  const t = q.data;
  if (!isOnboarded(t)) return <Navigate to={`/alta/${t.id}`} replace />;

  const save: Save = async (patch, ok) => {
    const { error } = await supabase.from("tenants").update(patch).eq("id", t.id);
    if (error) { toast.error(error.message); return false; }
    toast.success(ok);
    await qc.invalidateQueries({ queryKey: ["tenant", t.id] });
    qc.invalidateQueries({ queryKey: ["tenants"] });
    return true;
  };
  const remove = async () => {
    const { error } = await supabase.rpc("delete_tenant", { p_id: t.id });
    if (error) return toast.error(error.message);
    toast.success(`${t.name} eliminada`);
    qc.invalidateQueries({ queryKey: ["tenants"] });
    navigate("/");
  };
  const close = () => setEditing(null);
  const hours = fromOpeningHours(t.opening_hours);

  return (
    <div>
      <Link to="/" className="mb-2 inline-flex items-center gap-1.5 text-[.85rem] text-[var(--md-link)]"><ArrowLeft className="size-4" /> Establecimientos</Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-3 type-headline-md">{t.name} <TenantStatus t={t} /></h1>
          <p className="mt-1 type-body-md text-on-surface-variant">{t.address}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="tonal" onClick={() => setEditing("probar")}><FlaskConical /> Probar bot</Button>
          <label className="flex h-10 items-center gap-3 rounded-full border border-outline-variant pr-2.5 pl-4">
            <span className="type-label-lg">{t.panel_paused ? "Bot pausado" : "Bot activo"}</span>
            <Switch checked={!t.panel_paused} onCheckedChange={(on) => save({ panel_paused: !on }, on ? "El bot vuelve a atender en este salón" : "Bot pausado: los mensajes se guardan sin respuesta")} aria-label="Bot activo en esta peluquería" />
          </label>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="text-on-surface-variant" aria-label="Más acciones"><MoreVertical /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <Confirm destructive title={`¿Eliminar ${t.name}?`} confirmLabel="Eliminar peluquería" onConfirm={remove}
                description="Se borran sus conversaciones, citas e integraciones de Cardan Agents. No se toca su Google Calendar ni su WhatsApp, pero el bot dejará de responder."
                trigger={<DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}><Trash2 /> Eliminar peluquería</DropdownMenuItem>} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* 1. ¿Funciona? Estado de lo que el bot necesita, con la acción para arreglarlo a mano. */}
      <Health t={t} />

      {/* 2. ¿Qué sabe el bot? La configuración que usa para contestar, de un vistazo. */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card icon={Scissors} title="Servicios" meta={`${t.services.length} servicios`} onEdit={() => setEditing("servicios")}>
          <ul className="divide-y divide-outline-variant">
            {t.services.map((s) => (
              <li key={s.name} className="flex items-center gap-4 py-2.5 type-body-md">
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="rounded-full bg-surface-container px-2.5 py-0.5 type-body-sm text-on-surface-variant tabular-nums">{fmtDuration(s.duration_min)}</span>
                <span className="w-14 text-right font-[560] tabular-nums">{s.price_eur == null ? <span className="font-normal text-on-surface-variant">—</span> : eur(s.price_eur, 0)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card icon={Clock} title="Horario" meta={openSummary(hours)} onEdit={() => setEditing("horario")}>
          <WeekBars hours={hours} />
        </Card>

        <Card icon={MessageSquareText} title="Cómo habla el bot" onEdit={() => setEditing("bot")} className="xl:col-span-2">
          <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <div className="rounded-2xl bg-surface-container-low p-4">
              <p className="mb-2 type-body-sm text-on-surface-variant">Ejemplo de saludo</p>
              <p className="w-fit max-w-[90%] rounded-2xl rounded-bl-md bg-card px-3.5 py-2 type-body-md">¡Hola! Soy el asistente de {t.name}. ¿Quieres reservar cita? Dime qué servicio y qué día te viene bien.</p>
            </div>
            <dl className="grid content-start gap-4 type-body-md sm:grid-cols-2">
              <Field label="Tono"><span className="inline-block first-letter:uppercase">{t.tone}</span></Field>
              <Field label="Si escribe el dueño, se calla">{pauseLabel(t.bot_pause_minutes)}</Field>
              <div className="sm:col-span-2"><Field label="Instrucciones del salón">{t.system_prompt ? <span className="line-clamp-2">{t.system_prompt}</span> : <span className="text-on-surface-variant">Ninguna</span>}</Field></div>
            </dl>
          </div>
        </Card>
      </div>

      <ServicesSheet open={editing === "servicios"} t={t} save={save} onClose={close} />
      <HoursSheet open={editing === "horario"} t={t} save={save} onClose={close} />
      <BotSheet open={editing === "bot"} t={t} save={save} onClose={close} />
      <Sheet open={editing === "probar"} onOpenChange={(o) => !o && close()}>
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

// Horario como barras sobre la jornada: los huecos y los días cerrados se ven sin leer.
const DAY_START = 8 * 60, DAY_END = 22 * 60;
const toMin = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + b; };
const pct = (m: number) => `${((Math.min(Math.max(m, DAY_START), DAY_END) - DAY_START) / (DAY_END - DAY_START)) * 100}%`;

function openSummary(w: WeekHours) {
  const open = DAYS.filter(({ d }) => w[d].length).length;
  return open === 7 ? "Abre todos los días" : `Abre ${open} días`;
}

function WeekBars({ hours }: { hours: WeekHours }) {
  return (
    <div className="grid gap-2">
      {DAYS.map(({ d, n }) => {
        const rs = hours[d];
        return (
          <div key={d} className="grid grid-cols-[5.5rem_minmax(0,1fr)_11.5rem] items-center gap-3">
            <span className="type-body-md">{n}</span>
            <div className="relative h-5 rounded-full bg-surface-container-low">
              {rs.map((r) => <span key={r.from} className="absolute inset-y-0 rounded-full bg-primary/85" style={{ left: pct(toMin(r.from)), right: `calc(100% - ${pct(toMin(r.to))})` }} title={`${r.from} – ${r.to}`} />)}
            </div>
            <span className={cn("text-right type-body-sm whitespace-nowrap tabular-nums", rs.length ? "text-on-surface-variant" : "text-on-surface-variant/70")}>{rs.length ? rs.map((r) => `${r.from}–${r.to}`).join(" · ") : "Cerrado"}</span>
          </div>
        );
      })}
      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_11.5rem] gap-3 type-body-sm text-on-surface-variant/80">
        <span />
        <div className="relative h-4 tabular-nums">{[8, 12, 16, 20].map((h) => <span key={h} className="absolute -translate-x-1/2 first:translate-x-0" style={{ left: pct(h * 60) }}>{h}:00</span>)}</div>
        <span />
      </div>
    </div>
  );
}

function Card({ icon: Icon, title, meta, onEdit, className, children }: { icon: React.ElementType; title: string; meta?: string; onEdit?: () => void; className?: string; children: React.ReactNode }) {
  return (
    <section className={cn("flex flex-col rounded-2xl border border-outline-variant p-5", className)}>
      <div className="mb-4 flex items-center gap-3">
        <span className="grid size-9 place-items-center rounded-xl bg-primary-container text-on-primary-container"><Icon className="size-[18px]" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="type-title-md">{title}</h2>
          {meta && <p className="type-body-sm text-on-surface-variant">{meta}</p>}
        </div>
        {onEdit && <Button variant="outline" size="sm" onClick={onEdit}><Pencil /> Editar</Button>}
      </div>
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><dt className="type-body-sm text-on-surface-variant">{label}</dt><dd className="mt-0.5">{children}</dd></div>;
}

// Panel lateral de edición con su propio guardar.
function EditSheet({ open, title, description, onClose, onSave, canSave, problem, children }: { open: boolean; title: string; description: string; onClose: () => void; onSave: () => Promise<boolean>; canSave: boolean; problem?: string | null; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-2xl">
        <SheetHeader className="border-b border-outline-variant px-6 py-5">
          <SheetTitle className="type-title-lg">{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>
        <SheetFooter className="flex-row items-center justify-end gap-2 border-t border-outline-variant px-6 py-4">
          {problem && <span className="mr-auto type-body-sm text-error">{problem}</span>}
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={!canSave || busy} onClick={async () => { setBusy(true); const ok = await onSave(); setBusy(false); if (ok) onClose(); }}>
            {busy ? <Loader2 className="animate-spin" /> : <Check />} Guardar
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

type SheetProps = { open: boolean; t: Tenant; save: Save; onClose: () => void };

function ServicesSheet({ open, t, save, onClose }: SheetProps) {
  const [v, setV] = useState<Service[]>(t.services);
  const [was, setWas] = useState(open);
  if (open !== was) { setWas(open); if (open) setV(t.services); }
  return (
    <EditSheet open={open} onClose={onClose} title="Servicios" description="El bot solo reserva estos servicios y usa su duración para buscar huecos. Sin precio, dirá que lo confirma el salón."
      canSave={servicesValid(v) && JSON.stringify(v) !== JSON.stringify(t.services)} problem={servicesValid(v) ? null : "Todos los servicios necesitan nombre y no pueden repetirse."}
      onSave={() => save({ services: v.map((s) => ({ ...s, name: s.name.trim() })) }, "Servicios guardados")}>
      <ServicesEditor value={v} onChange={setV} />
    </EditSheet>
  );
}

function HoursSheet({ open, t, save, onClose }: SheetProps) {
  const [v, setV] = useState<WeekHours>(fromOpeningHours(t.opening_hours));
  const [was, setWas] = useState(open);
  if (open !== was) { setWas(open); if (open) setV(fromOpeningHours(t.opening_hours)); }
  const problem = hoursProblems(v);
  return (
    <EditSheet open={open} onClose={onClose} title="Horario de apertura" description="El bot no propone huecos fuera de estos tramos aunque el calendario esté libre."
      canSave={!problem && JSON.stringify(v) !== JSON.stringify(fromOpeningHours(t.opening_hours))} problem={problem} onSave={() => save({ opening_hours: toOpeningHours(v) }, "Horario guardado")}>
      <HoursEditor value={v} onChange={setV} />
    </EditSheet>
  );
}

function BotSheet({ open, t, save, onClose }: SheetProps) {
  const init = () => ({ name: t.name, tone: t.tone, system_prompt: t.system_prompt, bot_pause_minutes: t.bot_pause_minutes });
  const [v, setV] = useState(init);
  const [was, setWas] = useState(open);
  if (open !== was) { setWas(open); if (open) setV(init()); }
  return (
    <EditSheet open={open} onClose={onClose} title="Cómo habla el bot" description="Se suma a las reglas fijas: no inventar precios, confirmar antes de reservar y pasar al dueño lo que no sepa."
      canSave={!!v.name.trim() && !!v.tone.trim() && JSON.stringify(v) !== JSON.stringify(init())} onSave={() => save({ ...v, name: v.name.trim(), tone: v.tone.trim() }, "Ajustes del bot guardados")}>
      <div className="grid gap-5">
        <div>
          <Label htmlFor="name" className="mb-2 block type-label-lg">Nombre con el que se presenta</Label>
          <Input id="name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </div>
        <div>
          <Label className="mb-2 block type-label-lg">Tono</Label>
          <Select value={TONES.includes(v.tone) ? v.tone : "__custom"} onValueChange={(x) => setV({ ...v, tone: x === "__custom" ? "" : x })}>
            <SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {TONES.map((x) => <SelectItem key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</SelectItem>)}
              <SelectItem value="__custom">Otro…</SelectItem>
            </SelectContent>
          </Select>
          {!TONES.includes(v.tone) && <Input className="mt-2" value={v.tone} onChange={(e) => setV({ ...v, tone: e.target.value })} placeholder="Describe el tono, p. ej. «juvenil, con emojis»" />}
        </div>
        <div>
          <Label htmlFor="prompt" className="mb-2 block type-label-lg">Instrucciones propias del salón</Label>
          <Textarea id="prompt" rows={6} value={v.system_prompt} onChange={(e) => setV({ ...v, system_prompt: e.target.value })}
            placeholder="Ej.: Los sábados no hacemos mechas. Si preguntan por novias, pasa la conversación al dueño." />
        </div>
        <div>
          <Label className="mb-2 block type-label-lg">Cuando el dueño escribe desde su móvil, el bot se calla durante</Label>
          <Select value={String(v.bot_pause_minutes)} onValueChange={(x) => setV({ ...v, bot_pause_minutes: Number(x) })}>
            <SelectTrigger className="h-10 w-56"><SelectValue /></SelectTrigger>
            <SelectContent>{[...new Set([15, 30, 60, 120, 240, 480, v.bot_pause_minutes])].sort((a, b) => a - b).map((m) => <SelectItem key={m} value={String(m)}>{pauseLabel(m)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
    </EditSheet>
  );
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [ok, setOk] = useState(false);
  return <Button variant="ghost" size="icon-sm" className="text-on-surface-variant" aria-label={`Copiar ${label}`} onClick={async () => { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1500); }}>{ok ? <Check /> : <Copy />}</Button>;
}

// Fila de estado: lo primero que mira el administrador. Cada pieza dice si va bien y cómo arreglarla.
function Health({ t }: { t: Tenant }) {
  const qc = useQueryClient();
  const st = useTenantStats().data?.[t.id];
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const check = async () => {
    setBusy("check");
    try {
      const r = await callFn<{ results: { meta?: string; google?: string }[] }>("tenant-health", { tenant_id: t.id });
      const x = r.results[0] ?? {};
      if (x.meta === "error" || x.google === "error") toast.error("Hay una conexión que no funciona");
      else toast.success("Todo conectado");
      qc.invalidateQueries({ queryKey: ["tenant", t.id] });
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const reconnectWa = async () => {
    setBusy("wa");
    try { const r = await callFn<{ token: string }>("meta-signup", { action: "create_link", tenant_id: t.id }); setLink(`${window.location.origin}/connect/${r.token}`); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };
  const reconnectGoogle = async () => {
    setBusy("google");
    try { const r = await callFn<{ url: string }>("google-oauth", { tenant_id: t.id }, "start"); window.location.href = r.url; }
    catch (e) { toast.error((e as Error).message); setBusy(null); }
  };
  const label = (s: Tenant["meta_token_status"]) => (s === "ok" ? "Conectado" : s === "error" ? "Desconectado" : "Sin comprobar");

  return (
    <div className="my-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="type-title-sm text-on-surface-variant">Estado</h2>
        <Button variant="ghost" size="sm" className="text-on-surface-variant" onClick={check} disabled={busy === "check"}>{busy === "check" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Comprobar ahora</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon={MessageCircle} tone="bg-[#e3f7ea] text-[#137a3a] dark:bg-[#123322] dark:text-[#7fdca0]" title="WhatsApp" error={t.meta_token_status === "error"}
          value={label(t.meta_token_status)} detail={t.meta_token_error ?? (t.webhook_last_at ? `Último mensaje ${fmtRelative(t.webhook_last_at)}` : "Sin mensajes todavía")}
          action={<Button variant="ghost" size="icon-sm" className="text-on-surface-variant" onClick={reconnectWa} disabled={busy === "wa"} aria-label="Crear enlace para reconectar WhatsApp">{busy === "wa" ? <Loader2 className="animate-spin" /> : <Link2 />}</Button>}>
          {link && <div className="mt-3 flex items-center gap-1 rounded-lg bg-surface-container-low py-0.5 pr-0.5 pl-2.5"><span className="min-w-0 flex-1 truncate type-body-sm" title={link}>{link}</span><CopyButton value={link} label="enlace" /></div>}
        </Tile>
        <Tile icon={CalendarDays} tone="bg-[#e4efff] text-[#1f5fbf] dark:bg-[#132640] dark:text-[#8fb8f5]" title="Google Calendar" error={t.google_token_status === "error"}
          value={label(t.google_token_status)} detail={t.google_token_status === "error" ? "Google retiró el permiso" : "Reserva en su calendario"}
          action={<Button variant="ghost" size="icon-sm" className="text-on-surface-variant" onClick={reconnectGoogle} disabled={busy === "google"} aria-label="Volver a conectar Google Calendar">{busy === "google" ? <Loader2 className="animate-spin" /> : <RefreshCw />}</Button>} />
        <Tile icon={Star} tone="bg-tertiary-container text-tertiary" title="Reseñas de Google"
          value={st ? `${num(Number(st.reviews_sent_month))} pedidas` : "—"} detail={t.google_review_url ? "Este mes, tras cada cita" : "Falta el negocio de Google"}
          action={t.google_review_url ? <><CopyButton value={t.google_review_url} label="enlace de reseñas" /><Button asChild variant="ghost" size="icon-sm" className="text-on-surface-variant"><a href={t.google_review_url} target="_blank" rel="noreferrer" aria-label="Abrir enlace de reseñas"><ExternalLink /></a></Button></> : undefined} />
        <Tile icon={TrendingUp} tone="bg-primary-container text-on-primary-container" title="Este mes"
          value={st ? `${num(Number(st.bookings_month))} citas` : "—"} detail={st ? `Coste del modelo: ${eur(costEur(Number(st.tokens_in_month), Number(st.tokens_out_month)))}` : ""} />
      </div>
    </div>
  );
}

function Tile({ icon: Icon, tone, title, value, detail, error, action, children }: { icon: React.ElementType; tone: string; title: string; value: string; detail?: string | null; error?: boolean; action?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className={cn("rounded-2xl border p-4", error ? "border-error/40 bg-error-container/40" : "border-outline-variant")}>
      <div className="flex items-start gap-3">
        <span className={cn("grid size-10 shrink-0 place-items-center rounded-xl", error ? "bg-error-container text-on-error-container" : tone)}><Icon className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="type-body-sm text-on-surface-variant">{title}</p>
          <p className={cn("text-[1.05rem] leading-snug font-[600] tracking-[-0.02em]", error && "text-error")}>{value}</p>
        </div>
        {action && <div className="-mt-1 -mr-1 flex">{action}</div>}
      </div>
      {detail && <p className={cn("mt-2 truncate type-body-sm", error ? "text-error" : "text-on-surface-variant")} title={detail}>{detail}</p>}
      {children}
    </div>
  );
}
