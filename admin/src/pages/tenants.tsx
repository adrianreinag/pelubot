import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MapPin, Plus, Store } from "lucide-react";
import { supabase, costEur, isOnboarded, type Tenant } from "@/lib/supabase";
import { eur, fmtRelative, num } from "@/lib/format";
import { useTenants } from "@/hooks/use-data";
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from "@/components/page";
import { ConnectionStatus, TenantStatus } from "@/components/status";
import { Button } from "@/components/ui/button";

type Stats = { tenant_id: string; bookings_month: number; reviews_sent_month: number; tokens_in_month: number; tokens_out_month: number };

function Step({ done, label }: { done: boolean; label: string }) {
  return <span className={`inline-flex items-center gap-1.5 type-label-md ${done ? "text-on-surface" : "text-on-surface-variant"}`}><span className={`size-2 rounded-full ${done ? "bg-success" : "bg-outline-variant"}`} />{label}</span>;
}

export default function Tenants() {
  const tenants = useTenants();
  const stats = useQuery({ queryKey: ["tenant_stats"], queryFn: async () => ((await supabase.rpc("tenant_stats")).data ?? []) as Stats[] });
  const byId = Object.fromEntries((stats.data ?? []).map((s) => [s.tenant_id, s]));

  return (
    <div>
      <PageHeader title="Peluquerías" description="Cada salón con su WhatsApp, su calendario y su bot. Entra en uno para editar servicios, el tono del bot o probarlo."
        actions={<Button asChild><Link to="/alta"><Plus /> Dar de alta</Link></Button>} />
      {tenants.error && <ErrorState error={tenants.error} retry={() => tenants.refetch()} />}
      {tenants.isLoading ? <ListSkeleton rows={4} /> : !tenants.data?.length ? (
        <EmptyState icon={Store} title="Todavía no hay peluquerías" action={<Button asChild><Link to="/alta"><Plus /> Dar de alta la primera</Link></Button>}>
          El alta lleva unos tres minutos: buscas el negocio en Google, conectas su WhatsApp y su Google Calendar.
        </EmptyState>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {tenants.data.map((t: Tenant) => {
            const s = byId[t.id];
            const done = isOnboarded(t);
            return (
              <li key={t.id}>
                <Link to={done ? `/peluquerias/${t.id}` : `/alta/${t.id}`} className="state-layer flex h-full flex-col gap-4 rounded-lg bg-surface-container-low p-5 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate type-title-lg">{t.name}</p>
                      <p className="mt-0.5 flex items-center gap-1 truncate type-body-md text-on-surface-variant"><MapPin className="size-3.5 shrink-0" />{t.address ?? "Sin dirección"}</p>
                    </div>
                    <TenantStatus t={t} />
                  </div>
                  {done ? (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        <ConnectionStatus status={t.meta_token_status} label="WhatsApp" error={t.meta_token_error} />
                        <ConnectionStatus status={t.google_token_status} label="Google Calendar" error={t.google_token_error} />
                      </div>
                      <dl className="mt-auto grid grid-cols-3 gap-3 border-t border-outline-variant/60 pt-4">
                        <div><dt className="type-body-sm text-on-surface-variant">Citas este mes</dt><dd className="type-title-lg tabular-nums">{s ? num(Number(s.bookings_month)) : "—"}</dd></div>
                        <div><dt className="type-body-sm text-on-surface-variant">Coste del bot</dt><dd className="type-title-lg tabular-nums">{s ? eur(costEur(Number(s.tokens_in_month), Number(s.tokens_out_month))) : "—"}</dd></div>
                        <div><dt className="type-body-sm text-on-surface-variant">Último mensaje</dt><dd className="type-body-lg">{t.webhook_last_at ? fmtRelative(t.webhook_last_at) : "Ninguno"}</dd></div>
                      </dl>
                    </>
                  ) : (
                    <div className="mt-auto flex items-center gap-4 border-t border-outline-variant/60 pt-4">
                      <Step done={t.onboarding_places_done} label="Google" />
                      <Step done={t.onboarding_whatsapp_done} label="WhatsApp" />
                      <Step done={t.onboarding_calendar_done} label="Calendario" />
                      <span className="ml-auto inline-flex items-center gap-1 type-label-lg text-primary">Continuar alta <ChevronRight className="size-4" /></span>
                    </div>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-6 type-body-sm text-on-surface-variant">El estado de WhatsApp y Google Calendar se actualiza cada vez que el bot los usa. Para comprobarlo ahora, entra en la peluquería y abre Conexiones.</p>
    </div>
  );
}
