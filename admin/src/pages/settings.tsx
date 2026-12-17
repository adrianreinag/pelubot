import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Monitor, Moon, Plus, Sun, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { fmtRelative } from "@/lib/format";
import { useTheme } from "@/lib/theme";
import { useSession } from "@/hooks/use-auth";
import { PageHeader, SectionTitle, Surface, ErrorState } from "@/components/page";
import { Confirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type SystemStatus = { global_pause: boolean; functions_url_set: boolean; cron_secret_set: boolean; cron_last_run: string | null; cron_last_status: string | null };

export default function Settings() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["system_status"], queryFn: async () => { const { data, error } = await supabase.rpc("system_status"); if (error) throw error; return data as SystemStatus; } });
  const paused = status.data?.global_pause === true;

  const setPause = async (p: boolean) => {
    const { error } = await supabase.rpc("set_global_pause", { p_paused: p });
    if (error) return toast.error(error.message);
    toast.success(p ? "Bot pausado en todas las peluquerías" : "El bot vuelve a atender");
    qc.invalidateQueries({ queryKey: ["system_status"] });
    qc.invalidateQueries({ queryKey: ["global_pause"] });
  };

  return (
    <div className="max-w-3xl">
      <PageHeader title="Ajustes" />
      {status.error && <ErrorState error={status.error} className="mb-4" />}

      <Surface className="mb-4 flex items-start gap-4 p-5">
        <div className="flex-1">
          <p className="type-title-md">Pausa de emergencia</p>
          <p className="mt-1 type-body-md text-on-surface-variant">Para el bot en todas las peluquerías a la vez. Los mensajes se siguen guardando y los dueños pueden contestar desde su móvil.</p>
        </div>
        {paused ? (
          <Button onClick={() => setPause(false)}>Reanudar el bot</Button>
        ) : (
          <Confirm destructive title="¿Pausar el bot en todas las peluquerías?" confirmLabel="Pausar todo" onConfirm={() => setPause(true)}
            description="Ninguna clienta recibirá respuesta automática hasta que lo reanudes. Tampoco se enviarán peticiones de reseña."
            trigger={<Button variant="outline" className="border-error text-error">Pausar todo</Button>} />
        )}
      </Surface>

      <Admins />
      <Reviews status={status.data} onSaved={() => qc.invalidateQueries({ queryKey: ["system_status"] })} />
      <Appearance />
    </div>
  );
}

function Admins() {
  const qc = useQueryClient();
  const { session } = useSession();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const admins = useQuery({ queryKey: ["admins"], queryFn: async () => { const { data, error } = await supabase.rpc("list_admins"); if (error) throw error; return (data as { email: string }[]).map((r) => r.email); } });
  const me = session?.user.email?.toLowerCase();

  const add = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true);
    const { error } = await supabase.rpc("add_admin", { p_email: email });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success(`${email} ya puede entrar al panel`); setEmail("");
    qc.invalidateQueries({ queryKey: ["admins"] });
  };
  const remove = async (e: string) => {
    const { error } = await supabase.rpc("remove_admin", { p_email: e });
    if (error) return toast.error(error.message);
    toast.success(`${e} ya no tiene acceso`);
    qc.invalidateQueries({ queryKey: ["admins"] });
  };

  return (
    <Surface className="mb-4 p-5">
      <SectionTitle>Quién puede entrar</SectionTitle>
      <p className="mt-1 mb-4 type-body-md text-on-surface-variant">Entran con un enlace que les llega al correo. Las peluquerías no tienen acceso al panel.</p>
      <ul className="mb-4 flex flex-col">
        {admins.data?.map((a) => (
          <li key={a} className="flex items-center gap-3 border-b border-outline-variant/50 py-2.5 last:border-0">
            <span className="grid size-9 place-items-center rounded-full bg-surface-container-highest text-on-surface-variant"><UserRound className="size-4" /></span>
            <span className="flex-1 truncate type-body-lg">{a}</span>
            {a === me ? <Badge variant="secondary">Tú</Badge> : (
              <Confirm destructive title={`¿Quitar el acceso a ${a}?`} confirmLabel="Quitar acceso" description="Dejará de poder entrar al panel en su próxima visita." onConfirm={() => remove(a)}
                trigger={<Button variant="ghost" size="icon-sm" className="text-on-surface-variant" aria-label={`Quitar a ${a}`}><Trash2 /></Button>} />
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={add} className="flex gap-2">
        <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@ejemplo.com" aria-label="Email del nuevo administrador" />
        <Button type="submit" variant="tonal" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Añadir</Button>
      </form>
    </Surface>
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
    <Surface className="mb-4 p-5">
      <SectionTitle action={status && (ready ? <Badge variant="success">Activo</Badge> : <Badge variant="warning">Sin configurar</Badge>)}>Peticiones de reseña</SectionTitle>
      <p className="mt-1 type-body-md text-on-surface-variant">
        Cada 15 minutos se buscan las citas que terminaron hace entre 1 y 3 horas y se envía el enlace de Google a la clienta.
        {status?.cron_last_run ? ` Última ejecución ${fmtRelative(status.cron_last_run)}${status.cron_last_status && status.cron_last_status !== "succeeded" ? ` (${status.cron_last_status})` : ""}.` : " Todavía no se ha ejecutado."}
      </p>
      <form onSubmit={save} className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div><Label htmlFor="furl" className="mb-2 block type-label-lg">URL de las funciones</Label><Input id="furl" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={status?.functions_url_set ? "Configurada (déjalo vacío para mantenerla)" : "https://<proyecto>.supabase.co/functions/v1"} /></div>
        <div><Label htmlFor="csec" className="mb-2 block type-label-lg">Secreto del cron</Label><Input id="csec" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder={status?.cron_secret_set ? "Guardado" : "El mismo que CRON_SECRET"} /></div>
        <Button type="submit" variant="tonal" disabled={busy || (!url && !secret)}>Guardar</Button>
      </form>
    </Surface>
  );
}

function Appearance() {
  const { theme, setTheme } = useTheme();
  return (
    <Surface className="flex flex-wrap items-center gap-4 p-5">
      <div className="flex-1"><p className="type-title-md">Apariencia</p><p className="type-body-md text-on-surface-variant">Solo cambia en este navegador.</p></div>
      <ToggleGroup type="single" value={theme} onValueChange={(v) => v && setTheme(v as typeof theme)} className="rounded-full bg-surface-container-high p-1" aria-label="Tema">
        {([["light", Sun, "Claro"], ["dark", Moon, "Oscuro"], ["system", Monitor, "Sistema"]] as const).map(([v, Icon, l]) => (
          <ToggleGroupItem key={v} value={v} className="h-8 gap-1.5 rounded-full px-3 data-[state=on]:bg-secondary-container data-[state=on]:text-on-secondary-container"><Icon className="size-4" /> {l}</ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Surface>
  );
}
