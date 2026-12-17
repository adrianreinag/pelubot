import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Loader2, Monitor, Moon, Plus, Sun, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { callFn, supabase } from "@/lib/supabase";
import { fmtRelative } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { useSession } from "@/hooks/use-auth";
import { PageHeader, SettingsSection, Surface, ErrorState } from "@/components/page";
import { Confirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type SystemStatus = { global_pause: boolean; functions_url_set: boolean; cron_secret_set: boolean; cron_last_run: string | null; cron_last_status: string | null };

export default function Settings() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["system_status"], queryFn: async () => { const { data, error } = await supabase.rpc("system_status"); if (error) throw error; return data as SystemStatus; } });

  return (
    <div>
      <PageHeader title="Ajustes" description="Acceso al panel, envío automático de reseñas y apariencia. La pausa de emergencia está en Establecimientos." />
      {status.error && <ErrorState error={status.error} className="mb-4" />}


      <Admins />
      <Reviews status={status.data} onSaved={() => qc.invalidateQueries({ queryKey: ["system_status"] })} />
      <Appearance />
    </div>
  );
}

function Admins() {
  const qc = useQueryClient();
  const { session } = useSession();
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [pwFor, setPwFor] = useState<string | null>(null);
  const admins = useQuery({ queryKey: ["admins"], queryFn: async () => { const { data, error } = await supabase.rpc("list_admins"); if (error) throw error; return (data as { email: string }[]).map((r) => r.email); } });
  const me = session?.user.email?.toLowerCase();

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      await callFn("admin-users", { action: "save", email: form.email, password: form.password });
      toast.success(`${form.email} ya puede entrar al panel`, { description: "Pásale la contraseña por un canal seguro." });
      setForm({ email: "", password: "" });
      qc.invalidateQueries({ queryKey: ["admins"] });
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  };
  const remove = async (e: string) => {
    try { await callFn("admin-users", { action: "remove", email: e }); toast.success(`${e} ya no tiene acceso`); qc.invalidateQueries({ queryKey: ["admins"] }); }
    catch (err) { toast.error((err as Error).message); }
  };

  return (
    <SettingsSection title="Quién puede entrar" description="Cada administrador entra con su email y contraseña. Las peluquerías no tienen acceso al panel.">
    <Surface className="p-6">
      <ul className="mb-5 flex flex-col">
        {admins.data?.map((a) => (
          <li key={a} className="flex items-center gap-3 border-b border-outline-variant/50 py-2.5 last:border-0">
            <span className="grid size-8 place-items-center rounded-lg bg-surface-container text-on-surface-variant"><UserRound className="size-4" /></span>
            <span className="flex-1 truncate type-body-md">{a}</span>
            {a === me && <Badge variant="secondary">Tú</Badge>}
            <Button variant="ghost" size="sm" className="text-on-surface-variant" onClick={() => setPwFor(a)}><KeyRound /> {a === me ? "Cambiar mi contraseña" : "Cambiar contraseña"}</Button>
            {a !== me && (
              <Confirm destructive title={`¿Quitar el acceso a ${a}?`} confirmLabel="Quitar acceso" description="Se borra su usuario y dejará de poder entrar al panel." onConfirm={() => remove(a)}
                trigger={<Button variant="ghost" size="icon-sm" className="text-on-surface-variant" aria-label={`Quitar a ${a}`}><Trash2 /></Button>} />
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="email@ejemplo.com" aria-label="Email del nuevo administrador" autoComplete="off" />
        <Input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Contraseña (mín. 8)" aria-label="Contraseña del nuevo administrador" autoComplete="new-password" />
        <Button type="submit" variant="tonal" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Añadir</Button>
      </form>
      <PasswordDialog email={pwFor} mine={pwFor === me} onClose={() => setPwFor(null)} />
    </Surface>
    </SettingsSection>
  );
}

function PasswordDialog({ email, mine, onClose }: { email: string | null; mine: boolean; onClose: () => void }) {
  const [pw, setPw] = useState({ a: "", b: "" });
  const [busy, setBusy] = useState(false);
  const mismatch = pw.b.length > 0 && pw.a !== pw.b;
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); if (!email || mismatch) return; setBusy(true);
    try {
      if (mine) { const { error } = await supabase.auth.updateUser({ password: pw.a }); if (error) throw error; }
      else await callFn("admin-users", { action: "save", email, password: pw.a });
      toast.success("Contraseña cambiada"); setPw({ a: "", b: "" }); onClose();
    } catch (err) { toast.error((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog open={!!email} onOpenChange={(o) => { if (!o) { setPw({ a: "", b: "" }); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{mine ? "Cambiar mi contraseña" : "Cambiar contraseña"}</DialogTitle>
            <DialogDescription>{mine ? "La usarás la próxima vez que entres." : `Nueva contraseña para ${email}.`}</DialogDescription>
          </DialogHeader>
          <div><Label htmlFor="pw1" className="mb-2 block type-label-lg">Nueva contraseña</Label><Input id="pw1" type="password" required minLength={8} autoComplete="new-password" value={pw.a} onChange={(e) => setPw({ ...pw, a: e.target.value })} /></div>
          <div><Label htmlFor="pw2" className="mb-2 block type-label-lg">Repítela</Label><Input id="pw2" type="password" required minLength={8} autoComplete="new-password" value={pw.b} onChange={(e) => setPw({ ...pw, b: e.target.value })} />
            {mismatch && <p className="mt-1.5 type-body-sm text-error">No coinciden.</p>}</div>
          <DialogFooter><Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button><Button type="submit" disabled={busy || mismatch || pw.a.length < 8}>{busy && <Loader2 className="animate-spin" />}Guardar</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Reviews({ status, onSaved }: { status?: SystemStatus; onSaved: () => void }) {
  const [url, setUrl] = useState("");
  const [secret, setSecret] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = status?.functions_url_set && status?.cron_secret_set;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const { error } = await supabase.rpc("configure_cron", { p_functions_url: url || null, p_cron_secret: secret || null });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Envío de reseñas configurado"); setUrl(""); setSecret(""); onSaved();
  };
  return (
    <SettingsSection title="Peticiones de reseña" badge={status && (ready ? <Badge variant="success">Activo</Badge> : <Badge variant="warning">Sin configurar</Badge>)}
      description={<>Cada 15 minutos se buscan las citas que terminaron hace entre 1 y 3 horas y se envía el enlace de Google a la clienta.
        {status?.cron_last_run ? ` Última ejecución ${fmtRelative(status.cron_last_run)}${status.cron_last_status && status.cron_last_status !== "succeeded" ? ` (${status.cron_last_status})` : ""}.` : " Todavía no se ha ejecutado."}</>}>
    <Surface className="p-6">
      <form onSubmit={save} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div><Label htmlFor="furl" className="mb-2 block type-label-lg">URL de las funciones</Label><Input id="furl" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={status?.functions_url_set ? "Configurada (déjalo vacío para mantenerla)" : "https://<proyecto>.supabase.co/functions/v1"} /></div>
        <div><Label htmlFor="csec" className="mb-2 block type-label-lg">Secreto del cron</Label><Input id="csec" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={status?.cron_secret_set ? "Guardado" : "El mismo que CRON_SECRET"} /></div>
        <Button type="submit" variant="tonal" disabled={busy || (!url && !secret)}>Guardar</Button>
      </form>
    </Surface>
    </SettingsSection>
  );
}

function Appearance() {
  const { theme, setTheme } = useTheme();
  return (
    <SettingsSection title="Apariencia" description="Solo cambia en este navegador.">
      <ToggleGroup type="single" value={theme} onValueChange={(v) => v && setTheme(v as typeof theme)} className="rounded-full bg-surface-container p-[3px]" aria-label="Tema">
        {([["light", Sun, "Claro"], ["dark", Moon, "Oscuro"], ["system", Monitor, "Sistema"]] as const).map(([v, Icon, l]) => (
          <ToggleGroupItem key={v} value={v} className="h-8 gap-1.5 rounded-full px-3 text-[.82rem] text-on-surface-variant data-[state=on]:bg-secondary-container data-[state=on]:text-on-secondary-container"><Icon className="size-4" /> {l}</ToggleGroupItem>
        ))}
      </ToggleGroup>
    </SettingsSection>
  );
}
