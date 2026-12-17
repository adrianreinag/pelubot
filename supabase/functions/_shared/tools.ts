// Herramientas que el modelo puede usar. El modelo nunca escribe en el calendario por su cuenta.
import { computeSlots, isSlotValid, pickOptions, type Period } from "./slots.ts";
import { localParts, parseLocalDateTime, zonedToUtc, localYmd } from "./tz.ts";
import type { ToolDef } from "./llm.ts";
import type { Service } from "./prompt.ts";
import { pauseUntil } from "./pause.ts";

export const TOOL_DEFS: ToolDef[] = [
  {
    name: "check_availability",
    description: "Consulta los huecos libres del calendario para un servicio en un día concreto. Si ese día no hay, devuelve los días más cercanos con hueco.",
    input_schema: { type: "object", properties: { service: { type: "string", description: "Nombre del servicio (de la lista)" }, date: { type: "string", description: "Día YYYY-MM-DD" } }, required: ["service", "date"] },
  },
  {
    name: "book_appointment",
    description: "Reserva la cita. Solo tras un 'sí' explícito de la clienta a servicio, día, hora y nombre concretos.",
    input_schema: {
      type: "object",
      properties: {
        service: { type: "string" }, start_local: { type: "string", description: "Inicio en hora local YYYY-MM-DDTHH:mm, exactamente uno de los devueltos por check_availability" },
        customer_name: { type: "string" }, customer_confirmed: { type: "boolean", description: "true solo si la clienta ha confirmado explícitamente" },
      },
      required: ["service", "start_local", "customer_name", "customer_confirmed"],
    },
  },
  { name: "find_my_bookings", description: "Lista las próximas citas confirmadas de esta clienta.", input_schema: { type: "object", properties: {} } },
  {
    name: "reschedule_booking",
    description: "Mueve una cita existente a otro hueco libre, tras confirmación de la clienta.",
    input_schema: { type: "object", properties: { booking_id: { type: "string" }, new_start_local: { type: "string", description: "YYYY-MM-DDTHH:mm" }, customer_confirmed: { type: "boolean" } }, required: ["booking_id", "new_start_local", "customer_confirmed"] },
  },
  {
    name: "cancel_booking",
    description: "Cancela una cita existente, tras confirmación de la clienta.",
    input_schema: { type: "object", properties: { booking_id: { type: "string" }, customer_confirmed: { type: "boolean" } }, required: ["booking_id", "customer_confirmed"] },
  },
  {
    name: "handoff_to_owner",
    description: "Pasa la conversación al dueño (algo que no sabes, una queja, un caso especial). El bot se calla después.",
    input_schema: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"] },
  },
];

// deno-lint-ignore no-explicit-any
type Db = any;

export interface ToolCtx {
  db: Db;
  now: Date;
  tenant: { id: string; timezone: string; services: Service[]; opening_hours: { periods?: Period[] } | null; bot_pause_minutes: number };
  conversation: { id: string };
  calendar: { calendarId: string; freeBusy: (minIso: string, maxIso: string) => Promise<{ start: string; end: string }[]>;
    createEvent: (ev: { summary: string; description?: string; startIso: string; endIso: string }) => Promise<string>;
    patchEvent: (eventId: string, startIso: string, endIso: string) => Promise<void>;
    deleteEvent: (eventId: string) => Promise<void> };
}

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export function findService(services: Service[], name: string): Service | null {
  const n = norm(name);
  return services.find((s) => norm(s.name) === n) ?? services.find((s) => norm(s.name).includes(n) || n.includes(norm(s.name))) ?? null;
}

function dayRange(date: string, tz: string) {
  const [y, m, d] = date.split("-").map(Number);
  return { min: zonedToUtc(y, m, d, 0, 0, tz), max: zonedToUtc(y, m, d + 1, 0, 0, tz) };
}

async function slotsForDay(ctx: ToolCtx, date: string, durationMin: number, ignore?: { start: string; end: string }) {
  const { min, max } = dayRange(date, ctx.tenant.timezone);
  let busy = await ctx.calendar.freeBusy(min.toISOString(), max.toISOString());
  if (ignore) busy = busy.filter((b) => !(new Date(b.start).getTime() === new Date(ignore.start).getTime() && new Date(b.end).getTime() === new Date(ignore.end).getTime()));
  const periods = ctx.tenant.opening_hours?.periods ?? [];
  return { busy, periods, slots: computeSlots({ date, tz: ctx.tenant.timezone, periods, busy, durationMin, now: ctx.now }) };
}

const addDays = (date: string, n: number) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

export async function executeTool(ctx: ToolCtx, name: string, input: Record<string, unknown>): Promise<unknown> {
  const tz = ctx.tenant.timezone;
  switch (name) {
    case "check_availability": {
      const svc = findService(ctx.tenant.services, String(input.service ?? ""));
      if (!svc) return { error: "Servicio no encontrado", services: ctx.tenant.services.map((s) => s.name) };
      const date = String(input.date ?? "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "date debe ser YYYY-MM-DD" };
      if (!ctx.tenant.opening_hours?.periods?.length) return { error: "La peluquería no tiene horario configurado; pasa el hilo al dueño" };
      const day = await slotsForDay(ctx, date, svc.duration_min);
      if (day.slots.length) {
        const opts = pickOptions(day.slots, 4);
        return { service: svc.name, duration_min: svc.duration_min, date, options: opts.map((s) => ({ start_local: `${date}T${s.label}`, label: s.label })) };
      }
      const nearest: unknown[] = [];
      for (let i = 1; i <= 10 && nearest.length < 3; i++) {
        const d = addDays(date, i);
        const r = await slotsForDay(ctx, d, svc.duration_min);
        if (r.slots.length) nearest.push({ date: d, options: pickOptions(r.slots, 2).map((s) => ({ start_local: `${d}T${s.label}`, label: s.label })) });
      }
      return { service: svc.name, date, options: [], message: "Ese día no hay huecos", nearest_days: nearest };
    }

    case "book_appointment": {
      if (input.customer_confirmed !== true) return { error: "Falta la confirmación explícita de la clienta" };
      const svc = findService(ctx.tenant.services, String(input.service ?? ""));
      if (!svc) return { error: "Servicio no encontrado" };
      const p = parseLocalDateTime(String(input.start_local ?? ""));
      if (!p) return { error: "start_local debe ser YYYY-MM-DDTHH:mm" };
      const start = zonedToUtc(p.y, p.mo, p.d, p.h, p.mi, tz);
      const end = new Date(start.getTime() + svc.duration_min * 60_000);
      const date = `${String(p.y).padStart(4, "0")}-${String(p.mo).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
      const day = await slotsForDay(ctx, date, svc.duration_min);
      // Recomprobación justo antes de crear el evento (doble reserva).
      if (!isSlotValid(start.toISOString(), { tz, periods: day.periods, busy: day.busy, durationMin: svc.duration_min, now: ctx.now }, date))
        return { error: "Ese hueco ya no está disponible", hint: "Vuelve a llamar a check_availability" };
      const name = String(input.customer_name ?? "").trim() || null;
      const ins = await ctx.db.from("bookings").insert({
        tenant_id: ctx.tenant.id, conversation_id: ctx.conversation.id, service_name: svc.name, customer_name: name,
        start_at: start.toISOString(), end_at: end.toISOString(),
      }).select("id").single();
      if (ins.error) return { error: ins.error.code === "23P01" ? "Ese hueco acaba de ocuparse" : ins.error.message };
      try {
        const eventId = await ctx.calendar.createEvent({ summary: `${svc.name} · ${name ?? "Clienta"}`, description: "Reservado por el bot de WhatsApp", startIso: start.toISOString(), endIso: end.toISOString() });
        await ctx.db.from("bookings").update({ google_event_id: eventId }).eq("id", ins.data.id);
      } catch (e) {
        await ctx.db.from("bookings").delete().eq("id", ins.data.id); // sin evento no hay cita
        throw e;
      }
      if (name) await ctx.db.from("conversations").update({ customer_name: name }).eq("id", ctx.conversation.id);
      return { ok: true, booking_id: ins.data.id, service: svc.name, when: localParts(start, tz) };
    }

    case "find_my_bookings": {
      const { data, error } = await ctx.db.from("bookings").select("id, service_name, start_at, end_at")
        .eq("conversation_id", ctx.conversation.id).eq("status", "confirmed").gte("end_at", ctx.now.toISOString()).order("start_at");
      if (error) return { error: error.message };
      return { bookings: (data ?? []).map((b: { id: string; service_name: string; start_at: string; end_at: string }) => ({ booking_id: b.id, service: b.service_name, when: localParts(new Date(b.start_at), tz) })) };
    }

    case "reschedule_booking": {
      if (input.customer_confirmed !== true) return { error: "Falta la confirmación explícita de la clienta" };
      const { data: b } = await ctx.db.from("bookings").select("*").eq("id", String(input.booking_id)).eq("conversation_id", ctx.conversation.id).eq("status", "confirmed").maybeSingle();
      if (!b) return { error: "Cita no encontrada" };
      const svc = findService(ctx.tenant.services, b.service_name);
      const dur = svc?.duration_min ?? Math.round((new Date(b.end_at).getTime() - new Date(b.start_at).getTime()) / 60_000);
      const p = parseLocalDateTime(String(input.new_start_local ?? ""));
      if (!p) return { error: "new_start_local debe ser YYYY-MM-DDTHH:mm" };
      const start = zonedToUtc(p.y, p.mo, p.d, p.h, p.mi, tz);
      const end = new Date(start.getTime() + dur * 60_000);
      const date = `${String(p.y).padStart(4, "0")}-${String(p.mo).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
      const day = await slotsForDay(ctx, date, dur, { start: b.start_at, end: b.end_at });
      if (!isSlotValid(start.toISOString(), { tz, periods: day.periods, busy: day.busy, durationMin: dur, now: ctx.now }, date)) return { error: "Ese hueco no está disponible" };
      const up = await ctx.db.from("bookings").update({ start_at: start.toISOString(), end_at: end.toISOString(), review_requested_at: null }).eq("id", b.id);
      if (up.error) return { error: up.error.code === "23P01" ? "Ese hueco acaba de ocuparse" : up.error.message };
      try { if (b.google_event_id) await ctx.calendar.patchEvent(b.google_event_id, start.toISOString(), end.toISOString()); }
      catch (e) { await ctx.db.from("bookings").update({ start_at: b.start_at, end_at: b.end_at }).eq("id", b.id); throw e; }
      return { ok: true, when: localParts(start, tz) };
    }

    case "cancel_booking": {
      if (input.customer_confirmed !== true) return { error: "Falta la confirmación explícita de la clienta" };
      const { data: b } = await ctx.db.from("bookings").select("*").eq("id", String(input.booking_id)).eq("conversation_id", ctx.conversation.id).eq("status", "confirmed").maybeSingle();
      if (!b) return { error: "Cita no encontrada" };
      if (b.google_event_id) await ctx.calendar.deleteEvent(b.google_event_id);
      await ctx.db.from("bookings").update({ status: "cancelled" }).eq("id", b.id);
      return { ok: true };
    }

    case "handoff_to_owner": {
      await ctx.db.from("conversations").update({
        needs_human: true, handoff_reason: String(input.reason ?? "").slice(0, 300),
        bot_paused_until: pauseUntil(ctx.now, ctx.tenant.bot_pause_minutes).toISOString(),
      }).eq("id", ctx.conversation.id);
      return { ok: true, note: "Avisa a la clienta de que el dueño le contestará en breve." };
    }
    default:
      return { error: `Herramienta desconocida: ${name}` };
  }
}

export { localYmd };
