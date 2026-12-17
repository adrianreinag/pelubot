import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCcw, SendHorizonal, Smartphone, User } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { callFn, supabase, type Message } from "@/lib/supabase";
import { fmtTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

type Out = { status: string; reply?: string; conversation_id: string; gate?: { reason: string }; llmError?: string };
const SILENCE: Record<string, string> = {
  owner_pause: "El bot no contesta: el dueño ha escrito hace poco (pausa activa).",
  needs_human: "El bot no contesta: la conversación está pasada al dueño.",
  panel_paused: "El bot no contesta: esta peluquería está pausada desde el panel.",
  global_pause: "El bot no contesta: está pausado en todas las peluquerías.",
};

// Simulador: escribe como clienta (o como dueño) y mira qué responde el bot con la configuración real del salón.
export function Sandbox({ tenantId, className }: { tenantId: string; className?: string }) {
  const qc = useQueryClient();
  const [text, setText] = useState("");
  const [as, setAs] = useState<"customer" | "owner">("customer");
  const [busy, setBusy] = useState(false);
  const [convId, setConvId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const end = useRef<HTMLDivElement>(null);

  const thread = useQuery({
    queryKey: ["sandbox", tenantId],
    queryFn: async () => {
      const { data: c } = await supabase.from("conversations").select("id").eq("tenant_id", tenantId).eq("is_sandbox", true).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (!c) return [] as Message[];
      setConvId(c.id);
      return ((await supabase.from("messages").select("*").eq("conversation_id", c.id).order("created_at")).data ?? []) as Message[];
    },
  });
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [thread.data?.length, busy]);

  const send = async () => {
    const t = text.trim();
    if (!t || busy) return;
    setBusy(true); setText("");
    try {
      const out = await callFn<Out>("bot-sandbox", { tenant_id: tenantId, text: t, as });
      setConvId(out.conversation_id);
      if (out.status === "silenced" && out.gate) setNotes((n) => ({ ...n, [String(Date.now())]: SILENCE[out.gate!.reason] ?? "El bot no contesta." }));
      if (out.llmError) {
        const auth = /api[- ]?key|authentication|401/i.test(out.llmError);
        setNotes((n) => ({ ...n, [String(Date.now())]: auth
          ? "El modelo no ha respondido: falta una ANTHROPIC_API_KEY válida en supabase/functions/.env. Con clientas reales, el bot habría enviado el mensaje de respaldo y pasado la conversación al dueño."
          : `El modelo ha fallado (${out.llmError}). Con clientas reales, el bot habría pasado la conversación al dueño.` }));
      }
      await qc.invalidateQueries({ queryKey: ["sandbox", tenantId] });
    } catch (e) { toast.error((e as Error).message); setText(t); }
    finally { setBusy(false); }
  };

  const reset = async () => {
    await callFn("bot-sandbox", { tenant_id: tenantId, action: "reset" });
    setNotes({}); setConvId(null);
    qc.invalidateQueries({ queryKey: ["sandbox", tenantId] });
    toast.success("Conversación de prueba borrada");
  };

  const msgs = thread.data ?? [];
  return (
    <div className={cn("flex h-[min(70dvh,640px)] flex-col overflow-hidden rounded-xl border border-outline-variant bg-card", className)}>
      <div className="flex items-center gap-3 border-b border-outline-variant px-4 py-3">
        <p className="flex-1 type-body-sm text-on-surface-variant">Usa los servicios, el horario y el calendario reales del salón. No envía WhatsApp ni crea eventos en Google; las citas de prueba bloquean el hueco hasta que borres la conversación.</p>
        <Button variant="ghost" size="sm" onClick={reset} disabled={!convId || busy}><RotateCcw /> Empezar de nuevo</Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto bg-surface-container-low px-4 py-3">
        {msgs.length === 0 && !busy && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <p className="type-title-md">Escribe como si fueras una clienta</p>
            <div className="flex flex-wrap justify-center gap-2">
              {["Hola, ¿tenéis hueco mañana por la tarde para un corte?", "¿Cuánto cuesta un balayage?", "Quiero cancelar mi cita"].map((s) => (
                <button key={s} onClick={() => setText(s)} className="rounded-lg border border-outline-variant bg-card px-3 py-1.5 type-label-lg text-on-surface-variant transition-colors hover:bg-surface-container hover:text-on-surface">{s}</button>
              ))}
            </div>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={cn("mt-2 flex flex-col", m.role === "user" ? "items-start" : "items-end")}>
            <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 type-body-md whitespace-pre-wrap",
              m.role === "user" ? "rounded-bl-md border border-outline-variant bg-card" : m.role === "assistant" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-br-md bg-tertiary-container text-on-tertiary-container")}>
              {m.content}
              <span className="float-right mt-1.5 ml-3 type-body-sm opacity-70">{fmtTime(m.created_at)}</span>
            </div>
            {m.tool_calls?.length ? <span className="mt-1 px-1 type-body-sm text-on-surface-variant">Herramientas: {m.tool_calls.map((t) => t.name).join(", ")}</span> : null}
          </div>
        ))}
        {Object.entries(notes).map(([k, v]) => <p key={k} className="mx-auto mt-3 max-w-xl rounded-md bg-tertiary-container px-3 py-2 text-center type-body-md text-on-tertiary-container">{v}</p>)}
        {busy && <div className="mt-3 flex items-center justify-end gap-2 type-body-md text-on-surface-variant"><Loader2 className="size-4 animate-spin" /> El bot está escribiendo…</div>}
        <div ref={end} />
      </div>
      <div className="flex flex-col gap-2 border-t border-outline-variant p-3">
        <ToggleGroup type="single" value={as} onValueChange={(v) => v && setAs(v as "customer" | "owner")} className="self-start rounded-full bg-surface-container p-[3px]" aria-label="Escribir como">
          <ToggleGroupItem value="customer" className="h-7 gap-1.5 rounded-full px-3 text-[.8rem] text-on-surface-variant data-[state=on]:bg-secondary-container data-[state=on]:text-on-secondary-container"><User className="size-4" /> Clienta</ToggleGroupItem>
          <ToggleGroupItem value="owner" className="h-7 gap-1.5 rounded-full px-3 text-[.8rem] text-on-surface-variant data-[state=on]:bg-secondary-container data-[state=on]:text-on-secondary-container"><Smartphone className="size-4" /> Dueño desde el móvil</ToggleGroupItem>
        </ToggleGroup>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder={as === "customer" ? "Mensaje de la clienta…" : "Mensaje del dueño…"} className="max-h-32 min-h-11 resize-none px-3.5 py-2.5"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} aria-label="Mensaje" />
          <Button type="submit" size="icon-lg" className="size-11" disabled={!text.trim() || busy} aria-label="Enviar">{busy ? <Loader2 className="animate-spin" /> : <SendHorizonal />}</Button>
        </form>
      </div>
    </div>
  );
}
