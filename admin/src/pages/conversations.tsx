import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { isSameDay } from "date-fns";
import { ArrowLeft, Bot, CalendarCheck, CalendarClock, CalendarSearch, CalendarX2, ChevronDown, FlaskConical, Hand, ListChecks, MessagesSquare, Play, Search, Smartphone, Store, Wrench } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { costEur, supabase, unwrap, type Booking, type Conversation, type Message, type ToolCall } from "@/lib/supabase";
import { eur, fmtDateTime, fmtDay, fmtDayShort, fmtInbox, fmtTime, initials, isPausedNow, minutesLeft, num, phonePretty } from "@/lib/format";
import { useTenants } from "@/hooks/use-data";
import { ChipRow, FilterChip } from "@/components/chips";
import { EmptyState, ErrorState, ListSkeleton } from "@/components/page";
import { ConversationFlags } from "@/components/status";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type Row = Conversation & { last?: { content: string; role: Message["role"] } };
type Filter = "todas" | "atencion" | "pausa" | "pruebas";

function useConversations() {
  return useQuery({
    queryKey: ["conversations"],
    queryFn: async () => {
      const convs = unwrap(await supabase.from("conversations").select("*").order("last_customer_msg_at", { ascending: false, nullsFirst: false }).limit(300)) as Row[];
      if (convs.length) {
        const msgs = unwrap(await supabase.from("messages").select("conversation_id,content,role,created_at").in("conversation_id", convs.map((c) => c.id)).order("created_at", { ascending: false }).limit(2000)) as Message[];
        const seen = new Set<string>();
        for (const m of msgs) if (!seen.has(m.conversation_id)) { seen.add(m.conversation_id); const c = convs.find((x) => x.id === m.conversation_id); if (c) c.last = { content: m.content, role: m.role }; }
      }
      return convs;
    },
  });
}

// Realtime: cualquier mensaje o cambio de conversación refresca la bandeja y el hilo abierto.
function useLive() {
  const qc = useQueryClient();
  useEffect(() => {
    const ch = supabase.channel("inbox")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, (p) => {
        qc.invalidateQueries({ queryKey: ["conversations"] });
        const cid = (p.new as { conversation_id?: string })?.conversation_id;
        if (cid) qc.invalidateQueries({ queryKey: ["thread", cid] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, () => qc.invalidateQueries({ queryKey: ["conversations"] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [qc]);
}

export default function Conversations() {
  useLive();
  const { id } = useParams();
  const [sp, setSp] = useSearchParams();
  const filter = (sp.get("filtro") as Filter) ?? "todas";
  const tenantFilter = sp.get("peluqueria") ?? "all";
  const [search, setSearch] = useState("");
  const q = useConversations();
  const tenants = useTenants();
  const names = Object.fromEntries((tenants.data ?? []).map((t) => [t.id, t.name]));
  const [, tick] = useState(0);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(i); }, []);

  const setParam = (k: string, v: string | null) => { const n = new URLSearchParams(sp); if (v === null) n.delete(k); else n.set(k, v); setSp(n, { replace: true }); };

  const base = (q.data ?? []).filter((c) => tenantFilter === "all" || c.tenant_id === tenantFilter);
  const counts = {
    todas: base.filter((c) => !c.is_sandbox).length,
    atencion: base.filter((c) => c.needs_human && !c.is_sandbox).length,
    pausa: base.filter((c) => !c.needs_human && isPausedNow(c.bot_paused_until) && !c.is_sandbox).length,
    pruebas: base.filter((c) => c.is_sandbox).length,
  };
  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    return base.filter((c) => {
      if (filter === "pruebas" ? !c.is_sandbox : c.is_sandbox) return false;
      if (filter === "atencion" && !c.needs_human) return false;
      if (filter === "pausa" && (c.needs_human || !isPausedNow(c.bot_paused_until))) return false;
      if (s && !`${c.customer_name ?? ""} ${c.customer_phone} ${c.last?.content ?? ""}`.toLowerCase().includes(s)) return false;
      return true;
    });
  }, [base, filter, search]);

  const selected = q.data?.find((c) => c.id === id) ?? null;

  return (
    <div className="-mx-4 -mt-2 md:mx-0 md:mt-0">
      <div className="grid h-[calc(100dvh-9rem)] grid-cols-1 gap-3 md:h-[calc(100dvh-4rem)] md:grid-cols-[minmax(300px,380px)_1fr] xl:grid-cols-[360px_1fr_300px]">
        {/* Bandeja */}
        <section className={cn("flex min-h-0 flex-col md:rounded-lg md:bg-surface-container-low", id && "hidden md:flex")}>
          <div className="flex flex-col gap-3 px-4 pt-4 pb-2">
            <h1 className="type-headline-sm">Conversaciones</h1>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-on-surface-variant" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Buscar por nombre, teléfono o mensaje" className="h-12 rounded-full border-0 bg-surface-container-high pl-11" aria-label="Buscar conversaciones" />
            </div>
            <ChipRow>
              <FilterChip selected={filter === "todas"} onClick={() => setParam("filtro", null)} count={counts.todas}>Todas</FilterChip>
              <FilterChip selected={filter === "atencion"} onClick={() => setParam("filtro", "atencion")} count={counts.atencion}>Para el dueño</FilterChip>
              <FilterChip selected={filter === "pausa"} onClick={() => setParam("filtro", "pausa")} count={counts.pausa}>Bot en pausa</FilterChip>
              <FilterChip selected={filter === "pruebas"} onClick={() => setParam("filtro", "pruebas")} count={counts.pruebas}>Pruebas</FilterChip>
            </ChipRow>
            <Select value={tenantFilter} onValueChange={(v) => setParam("peluqueria", v === "all" ? null : v)}>
              <SelectTrigger className="h-10 w-full" aria-label="Filtrar por peluquería"><Store className="size-4 text-on-surface-variant" /><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas las peluquerías</SelectItem>
                {(tenants.data ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
            {q.error && <ErrorState className="m-2" error={q.error} retry={() => q.refetch()} />}
            {q.isLoading ? <ListSkeleton rows={8} /> : list.length === 0 ? (
              <EmptyState icon={MessagesSquare} title={search ? "Sin resultados" : "No hay conversaciones aquí"}>
                {search ? "Prueba con otro nombre o número." : filter === "atencion" ? "Ninguna conversación está esperando al dueño." : "Cuando una clienta escriba al WhatsApp de una peluquería aparecerá aquí."}
              </EmptyState>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {list.map((c) => (
                  <li key={c.id}>
                    <Link to={`/conversaciones/${c.id}${sp.toString() ? `?${sp}` : ""}`} aria-current={c.id === id ? "page" : undefined}
                      className={cn("state-layer flex gap-3 rounded-md px-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring", c.id === id && "bg-secondary-container text-on-secondary-container")}>
                      <Avatar name={c.customer_name} sandbox={c.is_sandbox} alert={c.needs_human} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="truncate type-title-sm">{c.customer_name ?? phonePretty(c.customer_phone)}</span>
                          <span className="ml-auto shrink-0 type-body-sm text-on-surface-variant">{fmtInbox(c.last_customer_msg_at ?? c.created_at)}</span>
                        </span>
                        <span className="block truncate type-body-sm text-on-surface-variant">{names[c.tenant_id]}</span>
                        <span className="mt-0.5 line-clamp-1 type-body-md text-on-surface-variant">
                          {c.last?.role === "assistant" && <Bot className="mr-1 inline size-3.5 -translate-y-px" />}
                          {c.last?.role === "owner_echo" && <Smartphone className="mr-1 inline size-3.5 -translate-y-px" />}
                          {c.last?.content}
                        </span>
                        {(c.needs_human || isPausedNow(c.bot_paused_until)) && <span className="mt-1.5 flex gap-1.5"><ConversationFlags needsHuman={c.needs_human} pausedUntil={c.bot_paused_until} /></span>}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Hilo */}
        {selected ? <Thread conv={selected} tenantName={names[selected.tenant_id]} /> : (
          <section className="hidden min-h-0 items-center justify-center rounded-lg bg-surface-container-low md:flex xl:col-span-2">
            {id && q.isSuccess ? <EmptyState icon={MessagesSquare} title="Esta conversación ya no existe" /> :
              <EmptyState icon={MessagesSquare} title="Elige una conversación">Verás lo que ha escrito la clienta, lo que ha respondido el bot y qué ha consultado en el calendario.</EmptyState>}
          </section>
        )}
      </div>
    </div>
  );
}

function Avatar({ name, sandbox, alert, size = "md" }: { name: string | null; sandbox?: boolean; alert?: boolean; size?: "md" | "lg" }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full type-title-sm",
      size === "lg" ? "size-14 type-title-lg" : "size-10",
      sandbox ? "bg-surface-container-highest text-on-surface-variant" : alert ? "bg-error-container text-on-error-container" : "bg-primary-container text-on-primary-container")}>
      {sandbox ? <FlaskConical className="size-[18px]" /> : initials(name)}
    </span>
  );
}

function Thread({ conv, tenantName }: { conv: Row; tenantName?: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const end = useRef<HTMLDivElement>(null);
  const msgs = useQuery({
    queryKey: ["thread", conv.id],
    queryFn: async () => unwrap(await supabase.from("messages").select("*").eq("conversation_id", conv.id).order("created_at")) as Message[],
  });
  const bookings = useQuery({
    queryKey: ["conv-bookings", conv.id],
    queryFn: async () => unwrap(await supabase.from("bookings").select("*").eq("conversation_id", conv.id).order("start_at", { ascending: false })) as Booking[],
  });
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.data?.length, conv.id]);

  const paused = isPausedNow(conv.bot_paused_until);
  const resume = async () => {
    const { error } = await supabase.rpc("resume_bot", { p_conversation: conv.id });
    if (error) return toast.error(error.message);
    toast.success("El bot vuelve a responder en esta conversación");
    qc.invalidateQueries({ queryKey: ["conversations"] });
    qc.invalidateQueries({ queryKey: ["attention_count"] });
  };
  const totals = (msgs.data ?? []).reduce((a, m) => ({ i: a.i + m.tokens_in, o: a.o + m.tokens_out }), { i: 0, o: 0 });

  return (
    <>
      <section className="flex min-h-0 flex-col bg-surface md:rounded-lg md:bg-surface-container-low">
        <header className="flex items-center gap-3 px-2 py-2 md:px-4 md:py-3">
          <Button variant="ghost" size="icon" className="text-on-surface md:hidden" onClick={() => navigate("/conversaciones")} aria-label="Volver a la bandeja"><ArrowLeft /></Button>
          <Avatar name={conv.customer_name} sandbox={conv.is_sandbox} alert={conv.needs_human} />
          <div className="min-w-0 flex-1">
            <p className="truncate type-title-md">{conv.customer_name ?? phonePretty(conv.customer_phone)}</p>
            <p className="truncate type-body-sm text-on-surface-variant">{tenantName}{!conv.is_sandbox && ` · ${phonePretty(conv.customer_phone)}`}</p>
          </div>
          {(paused || conv.needs_human) && <Button size="sm" onClick={resume}><Play /> Reactivar bot</Button>}
        </header>

        {(paused || conv.needs_human) && (
          <div className={cn("mx-3 mb-2 flex items-start gap-3 rounded-md px-4 py-3", conv.needs_human ? "bg-error-container text-on-error-container" : "bg-tertiary-container text-on-tertiary-container")}>
            {conv.needs_human ? <Hand className="mt-0.5 size-5 shrink-0" /> : <Smartphone className="mt-0.5 size-5 shrink-0" />}
            <p className="type-body-md">
              {conv.needs_human
                ? <>El bot ha pasado esta conversación al dueño{conv.handoff_reason ? <>: <strong>{conv.handoff_reason}</strong></> : ""}. No contestará hasta que lo reactives.</>
                : <>El dueño ha escrito desde su móvil. El bot vuelve a responder en <strong>{minutesLeft(conv.bot_paused_until)} min</strong> si nadie escribe.</>}
            </p>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 md:px-6">
          {msgs.isLoading && <ListSkeleton rows={4} />}
          {msgs.error && <ErrorState error={msgs.error} retry={() => msgs.refetch()} />}
          {msgs.data?.map((m, i) => {
            const prev = msgs.data![i - 1];
            const newDay = !prev || !isSameDay(new Date(prev.created_at), new Date(m.created_at));
            return (
              <Fragment key={m.id}>
                {newDay && <div className="sticky top-0 z-10 flex justify-center py-3"><span className="rounded-full bg-surface-container-highest px-3 py-1 type-label-md text-on-surface-variant first-letter:uppercase">{fmtDay(m.created_at)}</span></div>}
                {m.tool_calls?.map((t, k) => <ToolRow key={k} call={t} />)}
                <Bubble m={m} grouped={!!prev && !newDay && prev.role === m.role && !m.tool_calls} />
              </Fragment>
            );
          })}
          <div ref={end} />
        </div>
      </section>

      {/* Ficha lateral */}
      <aside className="hidden min-h-0 flex-col gap-3 overflow-y-auto xl:flex">
        <div className="flex flex-col items-center gap-2 rounded-lg bg-surface-container-low px-4 py-6 text-center">
          <Avatar name={conv.customer_name} sandbox={conv.is_sandbox} alert={conv.needs_human} size="lg" />
          <p className="type-title-lg">{conv.customer_name ?? "Sin nombre"}</p>
          <p className="type-body-md text-on-surface-variant">{phonePretty(conv.customer_phone)}</p>
          <Button asChild variant="tonal" size="sm" className="mt-2"><Link to={`/peluquerias/${conv.tenant_id}`}><Store /> {tenantName}</Link></Button>
        </div>
        <div className="rounded-lg bg-surface-container-low p-4">
          <p className="mb-2 type-title-sm">Citas de esta clienta</p>
          {bookings.data?.length ? (
            <ul className="flex flex-col gap-2">
              {bookings.data.map((b) => (
                <li key={b.id} className="rounded-md bg-surface-container px-3 py-2">
                  <p className={cn("type-body-md", b.status === "cancelled" && "line-through text-on-surface-variant")}>{b.service_name}</p>
                  <p className="type-body-sm text-on-surface-variant first-letter:uppercase">{fmtDayShort(b.start_at)}, {fmtTime(b.start_at)}</p>
                  {b.status === "cancelled" && <Badge variant="secondary" className="mt-1">Cancelada</Badge>}
                </li>
              ))}
            </ul>
          ) : <p className="type-body-md text-on-surface-variant">Todavía no ha reservado.</p>}
        </div>
        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface-container-low p-4">
          <div><dt className="type-body-sm text-on-surface-variant">Coste del modelo</dt><dd className="type-title-md tabular-nums">{eur(costEur(totals.i, totals.o), 3)}</dd></div>
          <div><dt className="type-body-sm text-on-surface-variant">Tokens</dt><dd className="type-title-md tabular-nums">{num(totals.i + totals.o)}</dd></div>
          <div className="col-span-2"><dt className="type-body-sm text-on-surface-variant">Primer mensaje</dt><dd className="type-body-md">{fmtDateTime(conv.created_at)}</dd></div>
        </dl>
      </aside>
    </>
  );
}

function Bubble({ m, grouped }: { m: Message; grouped: boolean }) {
  const mine = m.role !== "user";
  const style = { user: "bg-surface-container-highest text-on-surface", assistant: "bg-primary-container text-on-primary-container", owner_echo: "bg-tertiary-container text-on-tertiary-container" }[m.role];
  return (
    <div className={cn("flex flex-col", mine ? "items-end" : "items-start", grouped ? "mt-1" : "mt-3")}>
      {!grouped && m.role !== "user" && (
        <span className="mb-1 flex items-center gap-1 px-1 type-label-md text-on-surface-variant">
          {m.role === "assistant" ? <><Bot className="size-3.5" /> Bot</> : <><Smartphone className="size-3.5" /> Dueño, desde su móvil</>}
        </span>
      )}
      <div className={cn("max-w-[min(85%,34rem)] rounded-lg px-3.5 py-2 type-body-lg whitespace-pre-wrap break-words", style, mine ? "rounded-br-sm" : "rounded-bl-sm")}>
        {m.content}
        <span className="float-right mt-1.5 ml-3 type-body-sm opacity-70">{fmtTime(m.created_at)}</span>
      </div>
    </div>
  );
}

// "2026-12-19" -> "sáb 19 dic"; "2026-12-19T17:00" -> "sáb 19 dic a las 17:00".
function niceLocal(v: unknown): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(String(v ?? ""));
  if (!m) return String(v ?? "");
  const d = fmtDayShort(new Date(+m[1], +m[2] - 1, +m[3]));
  return m[4] ? `${d} a las ${m[4]}` : d;
}

// Traduce cada llamada a herramienta a una frase: qué ha hecho el bot por detrás.
function describe(call: ToolCall): { icon: React.ElementType; text: string; tone: "neutral" | "good" | "bad" } {
  const i = call.input ?? {}, o = (call.output ?? {}) as Record<string, unknown>;
  const err = typeof o.error === "string" ? o.error : null;
  switch (call.name) {
    case "check_availability": {
      const opts = (o.options as { label: string }[] | undefined) ?? [];
      const near = (o.nearest_days as { options: { label: string }[] }[] | undefined) ?? [];
      if (err) return { icon: CalendarSearch, text: `Consultó huecos de ${i.service ?? "un servicio"}: ${err}`, tone: "bad" };
      if (opts.length) return { icon: CalendarSearch, text: `Consultó huecos de ${i.service}${i.date ? ` el ${niceLocal(i.date)}` : ""}: ${opts.map((x) => x.label).join(", ")}`, tone: "neutral" };
      return { icon: CalendarSearch, text: `No había hueco${i.date ? ` el ${niceLocal(i.date)}` : ""}; propuso ${near.length ? `${near.length} días cercanos` : "alternativas"}`, tone: "neutral" };
    }
    case "book_appointment": return err ? { icon: CalendarX2, text: `Intentó reservar y falló: ${err}`, tone: "bad" } : { icon: CalendarCheck, text: `Reservó ${i.service} · ${niceLocal(i.start_local)}`, tone: "good" };
    case "reschedule_booking": return err ? { icon: CalendarX2, text: `No pudo mover la cita: ${err}`, tone: "bad" } : { icon: CalendarClock, text: `Movió la cita a ${niceLocal(i.new_start_local)}`, tone: "good" };
    case "cancel_booking": return err ? { icon: CalendarX2, text: `No pudo cancelar: ${err}`, tone: "bad" } : { icon: CalendarX2, text: "Canceló la cita", tone: "good" };
    case "find_my_bookings": return { icon: ListChecks, text: `Buscó las citas de la clienta: ${((o.bookings as unknown[]) ?? []).length} encontradas`, tone: "neutral" };
    case "handoff_to_owner": return { icon: Hand, text: `Pasó la conversación al dueño: ${i.reason ?? ""}`, tone: "bad" };
    default: return { icon: Wrench, text: call.name, tone: "neutral" };
  }
}

function ToolRow({ call }: { call: ToolCall }) {
  const [open, setOpen] = useState(false);
  const d = describe(call);
  return (
    <div className="mt-3 flex flex-col items-center">
      <button onClick={() => setOpen(!open)} aria-expanded={open}
        className={cn("state-layer inline-flex max-w-full items-center gap-2 rounded-full px-3 py-1.5 type-label-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
          d.tone === "good" ? "bg-success-container text-on-success-container" : d.tone === "bad" ? "bg-error-container/70 text-on-error-container" : "bg-surface-container-high text-on-surface-variant")}>
        <d.icon className="size-4 shrink-0" />
        <span className="truncate">{d.text}</span>
        <ChevronDown className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <pre className="mt-2 w-full max-w-xl overflow-x-auto rounded-md bg-surface-container px-3 py-2 type-body-sm text-on-surface-variant">
{`${call.name}(${JSON.stringify(call.input, null, 2)})\n→ ${JSON.stringify(call.output, null, 2)}`}
        </pre>
      )}
    </div>
  );
}
