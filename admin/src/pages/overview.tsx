import { useMemo } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { addDays, eachDayOfInterval, format, isSameDay, startOfDay, startOfMonth, subDays } from "date-fns";
import { es } from "date-fns/locale";
import { CalendarCheck2, ChevronRight, Coffee, Hand, PauseCircle, Star, Store, TriangleAlert, Wallet } from "lucide-react";
import { supabase, unwrap, costEur, isOnboarded, type Booking, type Conversation } from "@/lib/supabase";
import { eur, fmtInbox, fmtTime, initials, minutesLeft, num } from "@/lib/format";
import { useTenants } from "@/hooks/use-data";
import { ErrorState, ListSkeleton, SectionTitle, Surface } from "@/components/page";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type Stats = { tenant_id: string; bookings_month: number; reviews_sent_month: number; tokens_in_month: number; tokens_out_month: number };
type AttentionRow = Conversation & { last?: string };

function useOverview() {
  return useQuery({
    queryKey: ["overview"], refetchInterval: 30_000,
    queryFn: async () => {
      const from = subDays(startOfDay(new Date()), 29).toISOString();
      const to = addDays(startOfDay(new Date()), 8).toISOString();
      const [bookings, stats, attention] = await Promise.all([
        supabase.from("bookings").select("id,tenant_id,service_name,customer_name,start_at,end_at,status,review_requested_at,created_at").gte("start_at", from).lt("start_at", to).order("start_at"),
        supabase.rpc("tenant_stats"),
        supabase.from("conversations").select("*").eq("is_sandbox", false).or(`needs_human.eq.true,bot_paused_until.gt.${new Date().toISOString()}`).order("last_customer_msg_at", { ascending: false }).limit(8),
      ]);
      const conv = unwrap(attention) as AttentionRow[];
      if (conv.length) {
        const { data: msgs } = await supabase.from("messages").select("conversation_id,content,created_at").in("conversation_id", conv.map((c) => c.id)).eq("role", "user").order("created_at", { ascending: false });
        for (const c of conv) c.last = msgs?.find((m) => m.conversation_id === c.id)?.content;
      }
      return { bookings: unwrap(bookings) as Booking[], stats: (unwrap(stats) ?? []) as Stats[], attention: conv };
    },
  });
}

const chartConfig = { citas: { label: "Citas", color: "var(--chart-1)" } } satisfies ChartConfig;

export default function Overview() {
  const q = useOverview();
  const tenants = useTenants();
  const names = Object.fromEntries((tenants.data ?? []).map((t) => [t.id, t.name]));

  const derived = useMemo(() => {
    if (!q.data) return null;
    const now = new Date();
    const monthStart = startOfMonth(now);
    const confirmed = q.data.bookings.filter((b) => b.status === "confirmed");
    const days = eachDayOfInterval({ start: subDays(startOfDay(now), 29), end: startOfDay(now) });
    const series = days.map((d) => ({ day: format(d, "d MMM", { locale: es }), date: d, citas: confirmed.filter((b) => isSameDay(new Date(b.start_at), d)).length }));
    const today = confirmed.filter((b) => isSameDay(new Date(b.start_at), now));
    const nextWeek = confirmed.filter((b) => new Date(b.start_at) > now && new Date(b.start_at) < addDays(now, 7)).length;
    const s = q.data.stats;
    const tokensIn = s.reduce((a, x) => a + Number(x.tokens_in_month), 0), tokensOut = s.reduce((a, x) => a + Number(x.tokens_out_month), 0);
    return {
      series, today, nextWeek,
      bookingsMonth: s.reduce((a, x) => a + Number(x.bookings_month), 0),
      reviewsMonth: s.reduce((a, x) => a + Number(x.reviews_sent_month), 0),
      cost: costEur(tokensIn, tokensOut),
      last30: series.reduce((a, x) => a + x.citas, 0),
      monthLabel: format(monthStart, "MMMM", { locale: es }),
    };
  }, [q.data]);

  const issues = (tenants.data ?? []).filter((t) => t.google_token_status === "error" || t.meta_token_status === "error" || t.panel_paused || !isOnboarded(t));
  const waiting = q.data?.attention.filter((c) => c.needs_human).length ?? 0;
  const pausedConvs = (q.data?.attention.length ?? 0) - waiting;

  return (
    <div className="flex flex-col gap-6">
      {/* Lo primero: lo que necesita a una persona. */}
      <section className="pt-2">
        <p className="type-title-md text-on-surface-variant">{format(new Date(), "EEEE d 'de' MMMM", { locale: es })}</p>
        {q.isLoading ? <Skeleton className="mt-2 h-11 w-2/3" /> : (
          <h1 className="mt-1 type-display-sm text-on-surface">
            {waiting === 0 ? "Ninguna clienta espera respuesta." : waiting === 1 ? "Una clienta espera respuesta del dueño." : `${waiting} clientas esperan respuesta del dueño.`}
          </h1>
        )}
        {!q.isLoading && derived && (
          <p className="mt-2 type-body-lg text-on-surface-variant">
            Hoy hay {derived.today.length === 1 ? "1 cita" : `${derived.today.length} citas`} y {derived.nextWeek === 1 ? "1 más" : `${derived.nextWeek} más`} en los próximos 7 días
            {pausedConvs > 0 && <>; el bot está callado en {pausedConvs === 1 ? "1 chat" : `${pausedConvs} chats`} porque ha escrito el dueño</>}.
          </p>
        )}
      </section>

      {q.error && <ErrorState error={q.error} retry={() => q.refetch()} />}

      <div className="grid gap-4 lg:grid-cols-[1.35fr_1fr]">
        <Surface className="p-2">
          <SectionTitle className="px-4 pt-3 pb-1" action={<Button asChild variant="ghost" size="sm"><Link to="/conversaciones?filtro=atencion">Ver todos <ChevronRight /></Link></Button>}>Esperando al dueño</SectionTitle>
          {q.isLoading ? <ListSkeleton rows={3} /> : q.data!.attention.length === 0 ? (
            <div className="flex items-center gap-3 px-4 py-6 text-on-surface-variant"><Coffee className="size-5" /><p className="type-body-md">Nada pendiente. El bot está atendiendo todas las conversaciones.</p></div>
          ) : (
            <ul>
              {q.data!.attention.map((c) => (
                <li key={c.id}>
                  <Link to={`/conversaciones/${c.id}`} className="state-layer flex items-center gap-3 rounded-md px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <span className={`grid size-10 shrink-0 place-items-center rounded-full type-title-sm ${c.needs_human ? "bg-error-container text-on-error-container" : "bg-tertiary-container text-on-tertiary-container"}`}>
                      {c.needs_human ? <Hand className="size-[18px]" /> : initials(c.customer_name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className="truncate type-title-sm">{c.customer_name ?? c.customer_phone}</span>
                        <span className="truncate type-body-sm text-on-surface-variant">{names[c.tenant_id]}</span>
                      </span>
                      <span className="block truncate type-body-md text-on-surface-variant">{c.needs_human ? c.handoff_reason : c.last}</span>
                    </span>
                    <span className="flex flex-col items-end gap-1">
                      <span className="type-body-sm text-on-surface-variant">{fmtInbox(c.last_customer_msg_at)}</span>
                      {!c.needs_human && <Badge variant="warning"><PauseCircle /> {minutesLeft(c.bot_paused_until)} min</Badge>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Surface>

        <Surface className="p-2">
          <SectionTitle className="px-4 pt-3 pb-1" action={<Button asChild variant="ghost" size="sm"><Link to="/citas">Agenda <ChevronRight /></Link></Button>}>Hoy</SectionTitle>
          {q.isLoading ? <ListSkeleton rows={3} /> : derived!.today.length === 0 ? (
            <p className="px-4 py-6 type-body-md text-on-surface-variant">Hoy no hay citas reservadas.</p>
          ) : (
            <ol className="px-2 pb-2">
              {derived!.today.map((b) => {
                const past = new Date(b.end_at) < new Date();
                return (
                  <li key={b.id} className={`grid grid-cols-[3.25rem_1fr] items-baseline gap-3 rounded-md px-2 py-2 ${past ? "opacity-55" : ""}`}>
                    <span className="type-title-sm tabular-nums text-primary">{fmtTime(b.start_at)}</span>
                    <span className="min-w-0">
                      <span className="block truncate type-body-lg">{b.customer_name ?? "Clienta"} · {b.service_name}</span>
                      <span className="block truncate type-body-sm text-on-surface-variant">{names[b.tenant_id]}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </Surface>
      </div>

      {/* Cifras del mes: pocas, con su unidad. */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { icon: CalendarCheck2, label: `Reservas del bot en ${derived?.monthLabel ?? "el mes"}`, value: derived ? num(derived.bookingsMonth) : null },
          { icon: Star, label: "Reseñas pedidas este mes", value: derived ? num(derived.reviewsMonth) : null },
          { icon: Wallet, label: "Coste del modelo este mes", value: derived ? eur(derived.cost) : null },
          { icon: Store, label: "Peluquerías atendiendo", value: tenants.data ? `${tenants.data.filter((t) => t.is_active && !t.panel_paused && isOnboarded(t)).length} de ${tenants.data.length}` : null },
        ].map(({ icon: Icon, label, value }) => (
          <Surface key={label} tone="base" className="flex flex-col gap-3 p-4">
            <Icon className="size-5 text-on-surface-variant" />
            {value === null ? <Skeleton className="h-8 w-20" /> : <span className="type-headline-md tabular-nums">{value}</span>}
            <span className="type-body-md text-on-surface-variant">{label}</span>
          </Surface>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Surface className="p-5">
          <SectionTitle action={derived && <span className="type-body-md text-on-surface-variant">{num(derived.last30)} en total</span>}>Citas por día, últimos 30 días</SectionTitle>
          {q.isLoading ? <Skeleton className="mt-4 h-56 w-full" /> : (
            <ChartContainer config={chartConfig} className="mt-4 aspect-auto h-56 w-full">
              <BarChart data={derived!.series} margin={{ left: -24, right: 4, top: 8 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke="var(--md-outline-variant)" strokeOpacity={0.6} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} interval={6} tickMargin={8} tick={{ fill: "var(--md-on-surface-variant)", fontSize: 12 }} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={40} tick={{ fill: "var(--md-on-surface-variant)", fontSize: 12 }} />
                <ChartTooltip cursor={{ fill: "var(--md-on-surface)", fillOpacity: 0.06 }} content={<ChartTooltipContent labelFormatter={(_, p) => format(p?.[0]?.payload?.date ?? new Date(), "EEEE d MMM", { locale: es })} />} />
                <Bar dataKey="citas" fill="var(--color-citas)" radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ChartContainer>
          )}
        </Surface>

        <Surface className="p-2">
          <SectionTitle className="px-4 pt-3 pb-1">Peluquerías que necesitan algo</SectionTitle>
          {tenants.isLoading ? <ListSkeleton rows={3} /> : issues.length === 0 ? (
            <p className="px-4 py-6 type-body-md text-on-surface-variant">Todas las conexiones funcionan.</p>
          ) : (
            <ul>
              {issues.map((t) => {
                const what = !isOnboarded(t) ? "Falta terminar el alta" : t.google_token_status === "error" ? "Google Calendar se ha desconectado" : t.meta_token_status === "error" ? "WhatsApp no acepta el token" : "Bot pausado desde el panel";
                const to = !isOnboarded(t) ? `/alta/${t.id}` : `/peluquerias/${t.id}${t.panel_paused ? "" : "/conexiones"}`;
                return (
                  <li key={t.id}>
                    <Link to={to} className="state-layer flex items-center gap-3 rounded-md px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <TriangleAlert className={`size-5 shrink-0 ${t.panel_paused || !isOnboarded(t) ? "text-tertiary" : "text-error"}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate type-title-sm">{t.name}</span>
                        <span className="block truncate type-body-md text-on-surface-variant">{what}</span>
                      </span>
                      <ChevronRight className="size-5 text-on-surface-variant" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Surface>
      </div>
    </div>
  );
}
