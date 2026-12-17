import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, Copy, ExternalLink, FlaskConical, Link2, Loader2, MoreVertical, Pencil, RefreshCw, Trash2 } from "lucide-react";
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
                description="Se borran sus conversaciones, citas e integraciones de pelubot. No se toca su Google Calendar ni su WhatsApp, pero el bot dejará de responder."
                trigger={<DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}><Trash2 /> Eliminar peluquería</DropdownMenuItem>} />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      <Stats t={t} />

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Servicios" count={t.services.length} onEdit={() => setEditing("servicios")}>
          <ul className="divide-y divide-outline-variant">
            {t.services.map((s) => (
              <li key={s.name} className="flex items-baseline gap-4 py-2.5 type-body-md">
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                <span className="w-20 text-right text-on-surface-variant tabular-nums">{fmtDuration(s.duration_min)}</span>
                <span className="w-16 text-right tabular-nums">{s.price_eur == null ? <span className="text-on-surface-variant">—</span> : eur(s.price_eur, 0)}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Horario" onEdit={() => setEditing("horario")}>
          <ul className="divide-y divide-outline-variant">
            {DAYS.map(({ d, n }) => (
              <li key={d} className="flex items-baseline justify-between gap-4 py-2.5 type-body-md">
                <span>{n}</span>
                <span className={cn("tabular-nums", !hours[d].length && "text-on-surface-variant")}>{hours[d].length ? hours[d].map((r) => `${r.from} – ${r.to}`).join(", ") : "Cerrado"}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Cómo habla el bot" onEdit={() => setEditing("bot")}>
          <dl className="grid gap-4 type-body-md">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Se presenta como">{t.name}</Field>
              <Field label="Tono"><span className="inline-block first-letter:uppercase">{t.tone}</span></Field>
            </div>
            <Field label="Instrucciones del salón">{t.system_prompt ? <span className="line-clamp-3">{t.system_prompt}</span> : <span className="text-on-surface-variant">Ninguna</span>}</Field>
            <Field label="Si escribe el dueño, se calla">{pauseLabel(t.bot_pause_minutes)}</Field>
          </dl>
        </Card>

        <Connections t={t} />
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

function Stats({ t }: { t: Tenant }) {
  const s = useTenantStats().data?.[t.id];
  const items = [
    { label: "Citas este mes", value: s ? num(Number(s.bookings_month)) : "—" },
    { label: "Reseñas pedidas", value: s ? num(Number(s.reviews_sent_month)) : "—" },
    { label: "Coste del modelo", value: s ? eur(costEur(Number(s.tokens_in_month), Number(s.tokens_out_month))) : "—" },
    { label: "Último mensaje", value: t.webhook_last_at ? fmtRelative(t.webhook_last_at) : "Ninguno" },
  ];
  return (
    <dl className="my-8 grid grid-cols-2 gap-y-5 rounded-xl border border-outline-variant py-5 md:grid-cols-4">
      {items.map((i, n) => (
        <div key={i.label} className={cn("px-6", n > 0 && "md:border-l md:border-outline-variant", n % 2 === 1 && "max-md:border-l max-md:border-outline-variant")}>
          <dt className="type-body-sm text-on-surface-variant">{i.label}</dt>
          <dd className="mt-1 text-[1.35rem] leading-tight font-[600] tracking-[-0.03em] tabular-nums">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Card({ title, count, action, onEdit, children }: { title: string; count?: number; action?: React.ReactNode; onEdit?: () => void; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-xl border border-outline-variant p-5">
      <div className="mb-3 flex items-center gap-2">
        <h2 className="type-title-md">{title}</h2>
        {count !== undefined && <span className="type-body-sm text-on-surface-variant">{count}</span>}
        <div className="ml-auto">{action}{onEdit && <Button variant="ghost" size="sm" className="text-on-surface-variant" onClick={onEdit}><Pencil /> Editar</Button>}</div>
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

function Connections({ t }: { t: Tenant }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);

  const check = async () => {
    setBusy("check");
    try {
      const r = await callFn<{ results: { meta?: string; google?: string }[] }>("tenant-health", { tenant_id: t.id });
      const x = r.results[0] ?? {};
      if (x.meta === "error" || x.google === "error") toast.error("Hay una conexión que no funciona");
      else toast.success("Conexiones comprobadas");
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
  const label = (st: Tenant["meta_token_status"]) => (st === "ok" ? "Conectado" : st === "error" ? "Caído" : "Sin comprobar");
  const dot = (st: Tenant["meta_token_status"]) => cn("size-2 shrink-0 rounded-full", st === "ok" ? "bg-success" : st === "error" ? "bg-error" : "bg-outline");

  return (
    <Card title="Conexiones" action={<Button variant="ghost" size="sm" className="text-on-surface-variant" onClick={check} disabled={busy === "check"}>{busy === "check" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Comprobar</Button>}>
      <ul className="divide-y divide-outline-variant">
        <li className="py-2.5">
          <div className="flex items-center gap-3 type-body-md">
            <span className={dot(t.meta_token_status)} />
            <span className="flex-1">WhatsApp <span className="text-on-surface-variant">· {t.phone_number_id ?? "sin número"}</span></span>
            <span className={cn("text-on-surface-variant", t.meta_token_status === "error" && "text-error")}>{label(t.meta_token_status)}</span>
            <Button variant="ghost" size="sm" onClick={reconnectWa} disabled={busy === "wa"}>{busy === "wa" ? <Loader2 className="animate-spin" /> : <Link2 />} Reconectar</Button>
          </div>
          {t.meta_token_error && <p className="mt-1 pl-5 type-body-sm text-error">{t.meta_token_error}</p>}
          {link && (
            <div className="mt-2 ml-5 flex items-center gap-2 rounded-lg bg-surface-container-low px-3 py-1">
              <span className="min-w-0 flex-1 truncate type-body-sm" title={link}>{link}</span><CopyButton value={link} label="enlace" />
            </div>
          )}
        </li>
        <li className="py-2.5">
          <div className="flex items-center gap-3 type-body-md">
            <span className={dot(t.google_token_status)} />
            <span className="flex-1">Google Calendar</span>
            <span className={cn("text-on-surface-variant", t.google_token_status === "error" && "text-error")}>{label(t.google_token_status)}</span>
            <Button variant="ghost" size="sm" onClick={reconnectGoogle} disabled={busy === "google"}>{busy === "google" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Reconectar</Button>
          </div>
          {t.google_token_error && <p className="mt-1 pl-5 type-body-sm text-error">Google ha retirado el permiso. Vuelve a conectar con la cuenta del salón.</p>}
        </li>
        <li className="py-2.5">
          <div className="flex items-center gap-3 type-body-md">
            <span className={dot(t.google_review_url ? "ok" : "unknown")} />
            <span className="flex-1">Enlace de reseñas</span>
            {t.google_review_url ? (
              <>
                <CopyButton value={t.google_review_url} label="enlace de reseñas" />
                <Button asChild variant="ghost" size="icon-sm" className="text-on-surface-variant"><a href={t.google_review_url} target="_blank" rel="noreferrer" aria-label="Abrir enlace de reseñas"><ExternalLink /></a></Button>
              </>
            ) : <span className="text-on-surface-variant">Falta el negocio de Google</span>}
          </div>
        </li>
      </ul>
      {link && <p className="mt-2 type-body-sm text-on-surface-variant">Envía el enlace al dueño. Sirve una vez y caduca en 24 horas.</p>}
    </Card>
  );
}
