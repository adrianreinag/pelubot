import { useCallback, useEffect, useRef, useState } from "react";
import { costEur, supabase } from "../lib/supabase";

type Conv = { id: string; tenant_id: string; customer_phone: string; customer_name: string | null; bot_paused_until: string | null; needs_human: boolean; handoff_reason: string | null; last_customer_msg_at: string | null };
type Msg = { id: string; role: "user" | "assistant" | "owner_echo"; content: string; tool_calls: { name: string; input: unknown; output: unknown }[] | null; tokens_in: number; tokens_out: number; created_at: string };

export default function Conversations() {
  const [convs, setConvs] = useState<Conv[]>([]);
  const [tenants, setTenants] = useState<Record<string, string>>({});
  const [sel, setSel] = useState<Conv | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [, tick] = useState(0);
  const end = useRef<HTMLDivElement>(null);

  const loadConvs = useCallback(async () => {
    const [c, t] = await Promise.all([
      supabase.from("conversations").select("*").order("last_customer_msg_at", { ascending: false, nullsFirst: false }).limit(100),
      supabase.from("tenants").select("id,name"),
    ]);
    setConvs((c.data ?? []) as Conv[]);
    setTenants(Object.fromEntries((t.data ?? []).map((x: { id: string; name: string }) => [x.id, x.name])));
  }, []);
  const loadMsgs = useCallback(async (id: string) => {
    const { data } = await supabase.from("messages").select("id,role,content,tool_calls,tokens_in,tokens_out,created_at").eq("conversation_id", id).order("created_at");
    setMsgs((data ?? []) as Msg[]);
  }, []);

  useEffect(() => { loadConvs(); }, [loadConvs]);
  useEffect(() => { const i = setInterval(() => tick((n) => n + 1), 30_000); return () => clearInterval(i); }, []);
  // "Casi en tiempo real": suscripción realtime a mensajes y conversaciones.
  useEffect(() => {
    const ch = supabase.channel("pelubot-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, (p) => { loadConvs(); if (sel && (p.new as { conversation_id?: string }).conversation_id === sel.id) loadMsgs(sel.id); })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, () => loadConvs())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [sel, loadConvs, loadMsgs]);
  useEffect(() => { if (sel) { loadMsgs(sel.id); setSel(convs.find((c) => c.id === sel.id) ?? sel); } }, [sel?.id]); // eslint-disable-line
  useEffect(() => { end.current?.scrollIntoView(); }, [msgs]);

  const cur = sel ? convs.find((c) => c.id === sel.id) ?? sel : null;
  const left = cur?.bot_paused_until ? Math.ceil((new Date(cur.bot_paused_until).getTime() - Date.now()) / 60000) : 0;
  const totals = msgs.reduce((a, m) => ({ i: a.i + m.tokens_in, o: a.o + m.tokens_out }), { i: 0, o: 0 });

  return (
    <div className="grid">
      <div className="card convs" style={{ padding: 0 }}>
        {convs.map((c) => (
          <div key={c.id} className={`conv ${sel?.id === c.id ? "on" : ""}`} onClick={() => setSel(c)}>
            <strong>{c.customer_name ?? c.customer_phone}</strong> {c.needs_human && <span className="pill error">humano</span>}
            {c.bot_paused_until && new Date(c.bot_paused_until) > new Date() && <span className="pill">pausado</span>}
            <br /><small>{tenants[c.tenant_id]} · {c.customer_phone}</small>
          </div>
        ))}
        {!convs.length && <p style={{ padding: 12 }}>Sin conversaciones todavía.</p>}
      </div>
      <div className="card">
        {!cur ? <p>Elige una conversación.</p> : <>
          <div className="row">
            <strong>{cur.customer_name ?? cur.customer_phone}</strong>
            {left > 0 && <span className="pill error">Bot pausado por dueño — {left} min</span>}
            {cur.needs_human && <span className="pill error">Pasada al dueño: {cur.handoff_reason}</span>}
            {(left > 0 || cur.needs_human) && <button onClick={async () => { await supabase.rpc("resume_bot", { p_conversation: cur.id }); loadConvs(); }}>Reactivar bot</button>}
            <span style={{ flex: 1 }} />
            <small>Coste conversación: {costEur(totals.i, totals.o).toFixed(4)} € · {totals.i + totals.o} tokens</small>
          </div>
          <div style={{ maxHeight: "65vh", overflow: "auto" }}>
            {msgs.map((m) => (
              <div key={m.id} className={`bubble ${m.role}`}>
                <strong>{{ user: "Clienta", assistant: "Bot", owner_echo: "Dueño (eco)" }[m.role]}</strong>{"\n"}{m.content}
                {m.tool_calls?.map((t, i) => <div className="tool" key={i}>🔧 {t.name}({JSON.stringify(t.input)}) → {JSON.stringify(t.output).slice(0, 240)}</div>)}
                <small>{new Date(m.created_at).toLocaleString("es-ES")}{m.tokens_in + m.tokens_out ? ` · ${m.tokens_in + m.tokens_out} tok` : ""}</small>
              </div>
            ))}
            <div ref={end} />
          </div>
        </>}
      </div>
    </div>
  );
}
