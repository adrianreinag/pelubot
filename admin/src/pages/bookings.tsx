import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, differenceInMinutes, endOfDay, isSameDay, startOfDay, subDays } from "date-fns";
import { CalendarDays, MessageSquareText, MoreVertical, Search, Star, Store, XCircle } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { callFn, supabase, unwrap, type Booking } from "@/lib/supabase";
import { fmtDay, fmtDuration, fmtTime } from "@/lib/format";
import { useTenants } from "@/hooks/use-data";
import { PageHeader, EmptyState, ErrorState, ListSkeleton } from "@/components/page";
import { ChipRow, FilterChip } from "@/components/chips";
import { Confirm } from "@/components/confirm";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

type Range = "proximas" | "hoy" | "pasadas" | "canceladas";

function rangeQuery(r: Range) {
  const now = new Date();
  switch (r) {
    case "hoy": return { from: startOfDay(now), to: endOfDay(now), status: "confirmed" as const, asc: true };
    case "proximas": return { from: now, to: addDays(now, 30), status: "confirmed" as const, asc: true };
    case "pasadas": return { from: subDays(now, 60), to: now, status: "confirmed" as const, asc: false };
    case "canceladas": return { from: subDays(now, 60), to: addDays(now, 60), status: "cancelled" as const, asc: false };
  }
}

export default function Bookings() {
  const [sp, setSp] = useSearchParams();
  const range = (sp.get("ver") as Range) ?? "proximas";
  const tenant = sp.get("peluqueria") ?? "all";
  const [search, setSearch] = useState("");
  const tenants = useTenants();
  const names = Object.fromEntries((tenants.data ?? []).map((t) => [t.id, t.name]));
  const qc = useQueryClient();
  const setParam = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v === null) n.delete(k); else n.set(k, v); setSp(n, { replace: true }); };

  const q = useQuery({
    queryKey: ["bookings", range, tenant],
    queryFn: async () => {
      const r = rangeQuery(range);
      let query = supabase.from("bookings").select("*, conversations(is_sandbox)").eq("status", r.status).gte("start_at", r.from.toISOString()).lte("start_at", r.to.toISOString()).order("start_at", { ascending: r.asc }).limit(500);
      if (tenant !== "all") query = query.eq("tenant_id", tenant);
      return unwrap(await query) as (Booking & { conversations: { is_sandbox: boolean } | null })[];
    },
  });

  const groups = useMemo(() => {
    const s = search.trim().toLowerCase();
    const rows = (q.data ?? []).filter((b) => !s || `${b.customer_name ?? ""} ${b.service_name}`.toLowerCase().includes(s));
    const out: { day: Date; items: typeof rows }[] = [];
    for (const b of rows) {
      const d = new Date(b.start_at);
      const g = out.find((x) => isSameDay(x.day, d));
      if (g) g.items.push(b); else out.push({ day: d, items: [b] });
    }
    return out;
  }, [q.data, search]);

  const cancel = async (b: Booking) => {
    try {
      await callFn("admin-bookings", { action: "cancel", booking_id: b.id });
      toast.success("Cita cancelada", { description: b.google_event_id && !b.google_event_id.startsWith("demo") ? "También se ha quitado de Google Calendar." : undefined });
      qc.invalidateQueries({ queryKey: ["bookings"] });
      qc.invalidateQueries({ queryKey: ["overview"] });
    } catch (e) { toast.error((e as Error).message); }
  };

  return (
    <div>
      <PageHeader title="Citas" description="Todas las citas que ha reservado el bot, por día. Cancelar una cita aquí también la borra del Google Calendar del salón." />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center">
        <ChipRow className="lg:flex-1">
          <FilterChip selected={range === "proximas"} onClick={() => setParam("ver", null)}>Próximas</FilterChip>
          <FilterChip selected={range === "hoy"} onClick={() => setParam("ver", "hoy")}>Hoy</FilterChip>
          <FilterChip selected={range === "pasadas"} onClick={() => setParam("ver", "pasadas")}>Pasadas</FilterChip>
          <FilterChip selected={range === "canceladas"} onClick={() => setParam("ver", "canceladas")}>Canceladas</FilterChip>
        </ChipRow>
        <div className="flex gap-2">
          <div className="relative flex-1 lg:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-on-surface-variant" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Clienta o servicio" className="pl-9" aria-label="Buscar citas" />
          </div>
          <Select value={tenant} onValueChange={(v) => setParam("peluqueria", v === "all" ? null : v)}>
            <SelectTrigger className="h-10 w-60" aria-label="Filtrar por peluquería"><Store className="size-4 text-on-surface-variant" /><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas las peluquerías</SelectItem>
              {(tenants.data ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}
      {q.isLoading ? <ListSkeleton rows={6} /> : groups.length === 0 ? (
        <EmptyState icon={CalendarDays} title={search ? "Ninguna cita coincide" : range === "hoy" ? "Hoy no hay citas" : range === "canceladas" ? "No hay citas canceladas" : "No hay citas en este periodo"}>
          {range === "proximas" && !search ? "Las reservas que haga el bot por WhatsApp aparecerán aquí." : undefined}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((g) => (
            <section key={g.day.toISOString()} className="grid gap-2 md:grid-cols-[11rem_1fr] md:gap-6">
              <h2 className="pt-3 type-title-sm text-on-surface-variant first-letter:uppercase md:sticky md:top-4 md:self-start">
                {isSameDay(g.day, new Date()) ? "Hoy" : isSameDay(g.day, addDays(new Date(), 1)) ? "Mañana" : fmtDay(g.day)}
                <span className="ml-2 font-normal opacity-80">{g.items.length}</span>
              </h2>
              <ul className="overflow-hidden rounded-lg bg-surface-container-low">
                {g.items.map((b) => {
                  const past = new Date(b.end_at) < new Date();
                  return (
                    <li key={b.id} className="flex items-center gap-4 border-b border-surface px-4 py-3 last:border-0">
                      <div className="w-14 shrink-0">
                        <p className={cn("type-title-md tabular-nums", b.status === "cancelled" ? "text-on-surface-variant line-through" : "text-primary")}>{fmtTime(b.start_at)}</p>
                        <p className="type-body-sm text-on-surface-variant">{fmtDuration(differenceInMinutes(new Date(b.end_at), new Date(b.start_at)))}</p>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate type-body-lg">{b.customer_name ?? "Clienta"} <span className="text-on-surface-variant">· {b.service_name}</span></p>
                        <p className="truncate type-body-md text-on-surface-variant">{names[b.tenant_id]}</p>
                      </div>
                      <div className="hidden flex-wrap justify-end gap-1.5 sm:flex">
                        {b.conversations?.is_sandbox && <Badge variant="outline">Prueba</Badge>}
                        {b.status === "cancelled" && <Badge variant="secondary">Cancelada</Badge>}
                        {b.review_requested_at && <Badge variant="success"><Star /> Reseña pedida</Badge>}
                        {b.status === "confirmed" && past && !b.review_requested_at && <Badge variant="outline">Atendida</Badge>}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" className="text-on-surface-variant" aria-label="Acciones de la cita"><MoreVertical /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {b.conversation_id && <DropdownMenuItem asChild><Link to={`/conversaciones/${b.conversation_id}`}><MessageSquareText /> Ver conversación</Link></DropdownMenuItem>}
                          <DropdownMenuItem asChild><Link to={`/peluquerias/${b.tenant_id}`}><Store /> Ver peluquería</Link></DropdownMenuItem>
                          {b.status === "confirmed" && !past && (
                            <Confirm destructive title="¿Cancelar esta cita?" confirmLabel="Cancelar cita" onConfirm={() => cancel(b)}
                              description={<>{b.customer_name ?? "La clienta"} · {b.service_name}, {fmtDay(b.start_at)} a las {fmtTime(b.start_at)}. Se borrará también del Google Calendar del salón. La clienta no recibe ningún aviso automático.</>}
                              trigger={<DropdownMenuItem variant="destructive" onSelect={(e) => e.preventDefault()}><XCircle /> Cancelar cita</DropdownMenuItem>} />
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
