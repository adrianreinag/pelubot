import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, CalendarDays, Check, Copy, ExternalLink, Link2, Loader2, MessageCircle, MoreVertical, RefreshCw, Save, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { callFn, supabase, isOnboarded, type Service, type Tenant } from "@/lib/supabase";
import { fmtRelative } from "@/lib/format";
import { useTenant } from "@/hooks/use-data";
import { PageHeader, ErrorState, ListSkeleton, SectionTitle, Surface } from "@/components/page";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

const TABS = [
  { id: "servicios", label: "Servicios" },
  { id: "horario", label: "Horario" },
  { id: "bot", label: "Bot" },
  { id: "probar", label: "Probar bot" },
  { id: "conexiones", label: "Conexiones" },
] as const;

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

  const remove = async () => {
    const { error } = await supabase.rpc("delete_tenant", { p_id: t.id });
    if (error) return toast.error(error.message);
    toast.success(`${t.name} eliminada`);
    qc.invalidateQueries({ queryKey: ["tenants"] });
    navigate("/peluquerias");
  };

  return (
    <div>
      <PageHeader
        back={<Button asChild variant="ghost" size="sm" className="-ml-3 mb-2 text-on-surface-variant"><Link to="/peluquerias"><ArrowLeft /> Peluquerías</Link></Button>}
        title={<span className="flex flex-wrap items-center gap-3">{t.name} <TenantStatus t={t} /></span>}
        description={t.address}
        actions={
          <>
            <label className="flex h-10 items-center gap-3 rounded-full bg-surface-container-high pr-2 pl-4">
              <span className="type-label-lg">{t.panel_paused ? "Bot pausado" : "Bot atendiendo"}</span>
              <Switch checked={!t.panel_paused} onCheckedChange={(on) => save({ panel_paused: !on }, on ? "El bot vuelve a atender en este salón" : "Bot pausado en este salón: los mensajes se guardan sin respuesta")} aria-label="Bot activo en esta peluquería" />
            </label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="text-on-surface-variant" aria-label="Más acciones"><MoreVertical /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild><Link to={`/conversaciones?peluqueria=${t.id}`}><MessageCircle /> Ver sus conversaciones</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to={`/citas?peluqueria=${t.id}`}><CalendarDays /> Ver sus citas</Link></DropdownMenuItem>
                <Confirm destructive title={`¿Eliminar ${t.name}?`} confirmLabel="Eliminar peluquería" onConfirm={remove}
                  description="Se borran sus conversaciones, citas e integraciones de pelubot. No se toca su Google Calendar ni su WhatsApp, pero el bot dejará de responder."
                  trigger={<DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}><Trash2 /> Eliminar peluquería</DropdownMenuItem>} />
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <Tabs value={tab} onValueChange={(v) => navigate(`/peluquerias/${t.id}/${v}`, { replace: true })}>
        <TabsList className="mb-6 flex h-12 w-full justify-start gap-1 overflow-x-auto rounded-none border-b border-outline-variant bg-transparent p-0 [scrollbar-width:none]">
          {TABS.map((x) => (
            <TabsTrigger key={x.id} value={x.id}
              className="state-layer h-12 flex-none rounded-none border-0 border-b-[3px] border-transparent px-4 pt-[3px] type-title-sm text-on-surface-variant data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary after:hidden">
              {x.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="servicios"><ServicesTab t={t} save={save} /></TabsContent>
        <TabsContent value="horario"><HoursTab t={t} save={save} /></TabsContent>
        <TabsContent value="bot"><BotTab t={t} save={save} /></TabsContent>
        <TabsContent value="probar"><Sandbox tenantId={t.id} /></TabsContent>
        <TabsContent value="conexiones"><ConnectionsTab t={t} /></TabsContent>
      </Tabs>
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
    <Surface className="max-w-3xl p-5">
      <SectionTitle className="mb-1">Qué ofrece el salón</SectionTitle>
      <p className="mb-5 type-body-md text-on-surface-variant">El bot solo reserva estos servicios y usa su duración para buscar huecos libres en el calendario.</p>
      <ServicesEditor value={v} onChange={setV} />
      <SaveBar dirty={dirty} saving={saving} disabled={!servicesValid(v)} onReset={() => setV(t.services)}
        onSave={async () => { setSaving(true); await save({ services: v.map((s) => ({ ...s, name: s.name.trim() })) }, "Servicios guardados"); setSaving(false); }} />
    </Surface>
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
    <Surface className="max-w-3xl p-5">
      <SectionTitle className="mb-1">Horario de apertura</SectionTitle>
      <p className="mb-4 type-body-md text-on-surface-variant">Se importó de Google. El bot no propone huecos fuera de estos tramos aunque el calendario esté libre.</p>
      <HoursEditor value={v} onChange={setV} />
      {problem && <p className="mt-3 type-body-md text-error">{problem}</p>}
      <SaveBar dirty={dirty} saving={saving} disabled={!!problem} onReset={() => setV(initial)}
        onSave={async () => { setSaving(true); await save({ opening_hours: toOpeningHours(v) }, "Horario guardado"); setSaving(false); }} />
    </Surface>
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
    <Surface className="max-w-3xl p-5">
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
          <p className="mt-2 type-body-sm text-on-surface-variant">Se suman a las reglas fijas del bot: no inventar precios, confirmar antes de reservar y pasar al dueño lo que no sepa.</p>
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
  );
}

function CopyField({ value, label }: { value: string; label: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-md bg-surface-container px-3 py-2">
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
    <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
      <Surface className="flex flex-col gap-4 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-success-container text-on-success-container"><MessageCircle className="size-5" /></span>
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

      <Surface className="flex flex-col gap-4 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-primary-container text-on-primary-container"><CalendarDays className="size-5" /></span>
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

      <Surface className="flex flex-col gap-4 p-5 lg:col-span-2">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-md bg-tertiary-container text-on-tertiary-container"><Star className="size-5" /></span>
          <div className="flex-1"><p className="type-title-md">Enlace de reseñas</p><p className="type-body-sm text-on-surface-variant">El bot lo envía entre 1 y 3 horas después de cada cita, una sola vez, si la clienta escribió en las últimas 24 horas.</p></div>
          {t.google_review_url && <Button asChild variant="ghost" size="sm"><a href={t.google_review_url} target="_blank" rel="noreferrer">Abrir <ExternalLink /></a></Button>}
        </div>
        {t.google_review_url ? <CopyField value={t.google_review_url} label="enlace de reseñas" /> : <p className="type-body-md text-on-surface-variant">Sin enlace: falta el negocio de Google.</p>}
      </Surface>

      <div className="lg:col-span-2">
        <Button variant="outline" onClick={check} disabled={checking}>{checking ? <Loader2 className="animate-spin" /> : <RefreshCw />} Comprobar conexiones ahora</Button>
      </div>
    </div>
  );
}
