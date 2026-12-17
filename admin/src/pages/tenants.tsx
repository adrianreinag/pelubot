import { Link, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, ChevronRight, CircleAlert, Coins, Plus, Power, Star, Store } from "lucide-react";
import { toast } from "sonner";
import { supabase, costEur, isOnboarded, type Tenant } from "@/lib/supabase";
import { eur, fmtRelative, num } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useGlobalPause, useTenants } from "@/hooks/use-data";
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from "@/components/page";
import { TenantStatus } from "@/components/status";
import { Confirm } from "@/components/confirm";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

type Stats = { tenant_id: string; bookings_month: number; reviews_sent_month: number; tokens_in_month: number; tokens_out_month: number };

function useStats() {
  return useQuery({
    queryKey: ["tenant_stats"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("tenant_stats");
      if (error) throw error;
      return Object.fromEntries((data as Stats[]).map((s) => [s.tenant_id, s])) as Record<string, Stats>;
    },
  });
}

// Punto de estado + texto: verde conectado, rojo con error, gris sin comprobar.
function Health({ status, ok, error, unknown, detail }: { status: Tenant["meta_token_status"]; ok: string; error: string; unknown: string; detail?: string | null }) {
  const dot = status === "ok" ? "bg-success" : status === "error" ? "bg-error" : "bg-outline";
  const label = status === "ok" ? ok : status === "error" ? error : unknown;
  return (
    <div className="min-w-0">
      <span className={cn("flex items-center gap-2 type-body-md", status === "error" && "text-error")}>
        <span className={cn("size-2 shrink-0 rounded-full", dot)} />{label}
      </span>
      {detail && <span className="mt-0.5 block truncate pl-4 type-body-sm text-on-surface-variant">{detail}</span>}
    </div>
  );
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
      trigger={<Button variant="outline"><Power /> Pausar todo</Button>} />
  );
}

function Summary({ tenants, stats }: { tenants: Tenant[]; stats: Record<string, Stats> }) {
  const all = Object.values(stats);
  const sum = (k: keyof Stats) => all.reduce((a, s) => a + Number(s[k]), 0);
  const active = tenants.filter((t) => isOnboarded(t) && t.is_active && !t.panel_paused).length;
  const issues = tenants.filter((t) => t.meta_token_status === "error" || t.google_token_status === "error").length;
  const items = [
    { label: "Atendiendo", value: `${active} de ${tenants.length}`, icon: Store, tone: "text-primary" },
    { label: "Citas del bot este mes", value: num(sum("bookings_month")), icon: CalendarCheck, tone: "text-[#0f9b82]" },
    { label: "Reseñas pedidas este mes", value: num(sum("reviews_sent_month")), icon: Star, tone: "text-[#e0a030]" },
    { label: "Coste del modelo este mes", value: eur(costEur(sum("tokens_in_month"), sum("tokens_out_month"))), icon: Coins, tone: "text-[#75819a]" },
  ];
  return (
    <>
      {issues > 0 && (
        <div className="mb-5 flex items-center gap-3 rounded-xl bg-error-container px-4 py-3 text-on-error-container" role="status">
          <CircleAlert className="size-4 shrink-0" />
          <span className="type-body-md">{issues === 1 ? "Una peluquería tiene" : `${issues} peluquerías tienen`} una conexión caída. El bot no puede reservar en ellas hasta que se reconecte.</span>
        </div>
      )}
      <dl className="mb-5 grid grid-cols-2 rounded-xl border border-outline-variant bg-card py-1 lg:grid-cols-4 lg:py-4">
        {items.map(({ label, value, icon: Icon, tone }, n) => (
          <div key={label} className={cn("grid gap-2.5 border-outline-variant px-4 py-3 lg:px-[clamp(.8rem,1.6vw,2rem)] lg:py-1", n % 2 === 1 && "border-l", n === 2 && "lg:border-l", n >= 2 && "max-lg:border-t")}>
            <dt className="flex items-center gap-2 text-[.87rem] font-[510] text-on-surface-variant"><Icon className={cn("size-4", tone)} />{label}</dt>
            <dd className="text-[1.6rem] leading-none font-[620] tracking-[-0.04em] tabular-nums lg:text-[1.9rem]">{value}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}

function missingSteps(t: Tenant) {
  const m = [!t.onboarding_places_done && "el negocio de Google", !t.onboarding_whatsapp_done && "WhatsApp", !t.onboarding_calendar_done && "Google Calendar"].filter(Boolean) as string[];
  return m.length > 1 ? `${m.slice(0, -1).join(", ")} y ${m.at(-1)}` : m[0];
}

export default function Tenants() {
  const navigate = useNavigate();
  const tenants = useTenants();
  const stats = useStats();
  const byId = stats.data ?? {};
  const href = (t: Tenant) => (isOnboarded(t) ? `/peluquerias/${t.id}` : `/alta/${t.id}`);

  return (
    <div>
      <PageHeader title="Establecimientos" description="Las peluquerías que usan el bot. Entra en una para cambiar sus servicios, su horario o cómo habla el bot."
        actions={<><GlobalPause /><Button asChild><Link to="/alta"><Plus /> Nueva peluquería</Link></Button></>} />

      {tenants.error && <ErrorState error={tenants.error} retry={() => tenants.refetch()} className="mb-4" />}
      {tenants.isLoading ? <ListSkeleton rows={4} /> : !tenants.data?.length ? (
        <div>
          <EmptyState icon={Store} title="Todavía no hay peluquerías" action={<Button asChild><Link to="/alta"><Plus /> Dar de alta la primera</Link></Button>}>
            El alta lleva unos tres minutos: buscas el negocio en Google, conectas su WhatsApp y su Google Calendar.
          </EmptyState>
        </div>
      ) : (
        <>
          <Summary tenants={tenants.data} stats={byId} />

          {/* Escritorio: tabla */}
          <div className="hidden overflow-hidden rounded-xl border border-outline-variant bg-card md:block">
            <div className="flex items-center gap-3 px-[1.35rem] py-4"><h2 className="type-title-md">Peluquerías</h2><span className="type-body-sm text-on-surface-variant">{tenants.data.length}</span></div>
            <Table>
              <TableHeader>
                <TableRow className="border-y border-[#edeef0] bg-surface-container-low hover:bg-surface-container-low dark:border-outline-variant">
                  {["Peluquería", "Estado", "WhatsApp", "Google Calendar"].map((h) => <TableHead key={h} className="h-9 px-3 text-[.79rem] font-[500] text-on-surface-variant first:pl-[1.35rem]">{h}</TableHead>)}
                  {["Citas", "Reseñas", "Coste"].map((h) => <TableHead key={h} className="h-9 px-3 text-right text-[.79rem] font-[500] text-on-surface-variant">{h}<span className="sr-only"> este mes</span></TableHead>)}
                  <TableHead className="h-9 px-3 text-[.79rem] font-[500] text-on-surface-variant">Bot</TableHead>
                  <TableHead className="w-10 pr-[1.35rem]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {tenants.data.map((t) => {
                  const s = byId[t.id];
                  const done = isOnboarded(t);
                  return (
                    <TableRow key={t.id} className="cursor-pointer border-outline-variant transition-colors last:border-0 hover:bg-[#f9fafc] dark:hover:bg-surface-container-low" onClick={() => navigate(href(t))}>
                      <TableCell className="max-w-64 py-3.5 pr-3 pl-[1.35rem]">
                        <Link to={href(t)} className="block truncate type-title-sm text-on-surface outline-none hover:underline focus-visible:underline" onClick={(e) => e.stopPropagation()}>{t.name}</Link>
                        <span className="block truncate type-body-sm text-on-surface-variant">{t.address ?? "Sin dirección"}</span>
                      </TableCell>
                      <TableCell className="px-3"><TenantStatus t={t} /></TableCell>
                      {done ? (
                        <>
                          <TableCell className="max-w-52 px-3"><Health status={t.meta_token_status} ok="Conectado" error="Con error" unknown="Sin comprobar" detail={t.webhook_last_at ? `Último mensaje ${fmtRelative(t.webhook_last_at)}` : "Sin mensajes todavía"} /></TableCell>
                          <TableCell className="max-w-52 px-3"><Health status={t.google_token_status} ok="Conectado" error="Desconectado" unknown="Sin comprobar" detail={t.google_token_status === "error" ? "Hay que volver a conectarlo" : null} /></TableCell>
                          <TableCell className="px-3 text-right tabular-nums type-body-md">{s ? num(Number(s.bookings_month)) : "—"}</TableCell>
                          <TableCell className="px-3 text-right tabular-nums type-body-md">{s ? num(Number(s.reviews_sent_month)) : "—"}</TableCell>
                          <TableCell className="px-3 text-right tabular-nums type-body-md">
                            {s ? (
                              <Tooltip>
                                <TooltipTrigger asChild><span>{eur(costEur(Number(s.tokens_in_month), Number(s.tokens_out_month)))}</span></TooltipTrigger>
                                <TooltipContent>{num(Number(s.tokens_in_month) + Number(s.tokens_out_month))} tokens este mes</TooltipContent>
                              </Tooltip>
                            ) : "—"}
                          </TableCell>
                        </>
                      ) : (
                        <TableCell colSpan={5} className="px-3 type-body-md text-on-surface-variant">Falta conectar {missingSteps(t)}</TableCell>
                      )}
                      <TableCell className="px-3"><BotSwitch t={t} /></TableCell>
                      <TableCell className="pr-[1.35rem]"><ChevronRight className="size-4 text-on-surface-variant" /></TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* Móvil: lista */}
          <ul className="flex flex-col gap-3 md:hidden">
            {tenants.data.map((t) => {
              const s = byId[t.id];
              const done = isOnboarded(t);
              return (
                <li key={t.id} className="rounded-xl border border-outline-variant bg-card">
                  <Link to={href(t)} className="flex items-start gap-3 p-4 pb-3 outline-none">
                    <div className="min-w-0 flex-1">
                      <p className="truncate type-title-md">{t.name}</p>
                      <p className="truncate type-body-sm text-on-surface-variant">{t.address ?? "Sin dirección"}</p>
                    </div>
                    <TenantStatus t={t} />
                  </Link>
                  {done ? (
                    <>
                      <div className="grid grid-cols-2 gap-3 border-t border-outline-variant px-4 py-3">
                        <Health status={t.meta_token_status} ok="WhatsApp" error="WhatsApp" unknown="WhatsApp" />
                        <Health status={t.google_token_status} ok="Calendar" error="Calendar" unknown="Calendar" />
                        <p className="type-body-sm text-on-surface-variant">{s ? `${num(Number(s.bookings_month))} citas, ${num(Number(s.reviews_sent_month))} reseñas` : "—"}</p>
                        <p className="type-body-sm text-on-surface-variant">{s ? `${eur(costEur(Number(s.tokens_in_month), Number(s.tokens_out_month)))} este mes` : "—"}</p>
                      </div>
                      <label className="flex items-center justify-between border-t border-outline-variant px-4 py-3 type-body-md">Bot activo <BotSwitch t={t} /></label>
                    </>
                  ) : (
                    <Link to={href(t)} className="flex items-center justify-between border-t border-outline-variant px-4 py-3 type-label-lg text-primary">Continuar alta <ChevronRight className="size-4" /></Link>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-4 type-body-sm text-on-surface-variant">Citas, reseñas y coste son del mes en curso. El estado de las conexiones se actualiza cada vez que el bot las usa; para comprobarlo ahora, entra en la peluquería y abre Conexiones.</p>
        </>
      )}
    </div>
  );
}
