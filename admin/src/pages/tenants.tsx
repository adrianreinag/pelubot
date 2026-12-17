import { Link, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronRight, CircleAlert, Plus, Power, Store } from "lucide-react";
import { toast } from "sonner";
import { supabase, isOnboarded, type Tenant } from "@/lib/supabase";
import { useGlobalPause, useTenants } from "@/hooks/use-data";
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from "@/components/page";
import { TenantStatus } from "@/components/status";
import { Confirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

// "Calle de Fuencarral 112, 28010 Madrid" -> "Madrid"
function city(address: string | null) {
  if (!address) return "Sin dirección";
  const last = address.split(",").at(-1)!.replace(/\d+/g, "").trim();
  return last || address;
}

function BotSwitch({ t }: { t: Tenant }) {
  const qc = useQueryClient();
  const done = isOnboarded(t);
  const toggle = async (on: boolean) => {
    const { error } = await supabase.from("tenants").update({ panel_paused: !on }).eq("id", t.id);
    if (error) return toast.error(error.message);
    toast.success(on ? `${t.name}: el bot vuelve a atender` : `${t.name}: bot pausado`, { description: on ? undefined : "Los mensajes se guardan pero no se contestan." });
    qc.invalidateQueries({ queryKey: ["tenants"] });
    qc.invalidateQueries({ queryKey: ["tenant", t.id] });
  };
  return (
    <Switch checked={done && !t.panel_paused} disabled={!done} onCheckedChange={toggle}
      onClick={(e) => e.stopPropagation()} aria-label={`Bot activo en ${t.name}`} />
  );
}

function GlobalPause() {
  const qc = useQueryClient();
  const paused = useGlobalPause().data === true;
  const set = async (p: boolean) => {
    const { error } = await supabase.rpc("set_global_pause", { p_paused: p });
    if (error) return toast.error(error.message);
    toast.success(p ? "Bot pausado en todas las peluquerías" : "El bot vuelve a atender en todas las peluquerías");
    qc.invalidateQueries({ queryKey: ["global_pause"] });
    qc.invalidateQueries({ queryKey: ["system_status"] });
  };
  return paused ? (
    <Button variant="destructive" onClick={() => set(false)}><Power /> Reanudar todo</Button>
  ) : (
    <Confirm destructive title="¿Pausar el bot en todas las peluquerías?" confirmLabel="Pausar todo" onConfirm={() => set(true)}
      description="Ninguna clienta recibirá respuesta automática ni petición de reseña hasta que lo reanudes. Los mensajes se siguen guardando."
      trigger={<Button variant="ghost" className="text-on-surface-variant"><Power /> Pausar todo</Button>} />
  );
}

export default function Tenants() {
  const navigate = useNavigate();
  const tenants = useTenants();
  const href = (t: Tenant) => (isOnboarded(t) ? `/peluquerias/${t.id}` : `/alta/${t.id}`);
  const issues = tenants.data?.filter((t) => t.meta_token_status === "error" || t.google_token_status === "error").length ?? 0;

  return (
    <div>
      <PageHeader title="Establecimientos"
        actions={<><GlobalPause /><Button asChild><Link to="/alta"><Plus /> Nueva peluquería</Link></Button></>} />

      {tenants.error && <ErrorState error={tenants.error} retry={() => tenants.refetch()} className="mb-4" />}
      {tenants.isLoading ? <ListSkeleton rows={4} /> : !tenants.data?.length ? (
        <EmptyState icon={Store} title="Todavía no hay peluquerías" action={<Button asChild><Link to="/alta"><Plus /> Dar de alta la primera</Link></Button>}>
          El alta lleva unos tres minutos: buscas el negocio en Google, conectas su WhatsApp y su Google Calendar.
        </EmptyState>
      ) : (
        <>
          {issues > 0 && (
            <p className="mb-4 flex items-center gap-2 type-body-md text-error" role="status">
              <CircleAlert className="size-4 shrink-0" />
              {issues === 1 ? "Una peluquería tiene" : `${issues} peluquerías tienen`} una conexión caída.
            </p>
          )}
          <ul className="divide-y divide-outline-variant overflow-hidden rounded-xl border border-outline-variant bg-card">
            {tenants.data.map((t) => (
              <li key={t.id} onClick={() => navigate(href(t))}
                className="flex cursor-pointer items-center gap-4 px-5 py-4 transition-colors hover:bg-[#f9fafc] dark:hover:bg-surface-container-low">
                <div className="min-w-0 flex-1">
                  <Link to={href(t)} onClick={(e) => e.stopPropagation()} className="block truncate type-title-sm text-on-surface outline-none hover:underline focus-visible:underline">{t.name}</Link>
                  <span className="block truncate type-body-sm text-on-surface-variant">{city(t.address)}</span>
                </div>
                <TenantStatus t={t} />
                <span className="hidden w-10 justify-end sm:flex">{isOnboarded(t) && <BotSwitch t={t} />}</span>
                <ChevronRight className="size-4 shrink-0 text-on-surface-variant" />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
