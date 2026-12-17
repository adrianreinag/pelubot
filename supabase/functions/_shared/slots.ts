import { localHHmm, zonedToUtc } from "./tz.ts";

export type Period = { open: { day: number; hour: number; minute?: number }; close?: { day: number; hour: number; minute?: number } };
export type Busy = { start: string; end: string };
export type Slot = { start: string; end: string; label: string };

export interface SlotInput {
  date: string; // YYYY-MM-DD en la zona de la peluquería
  tz: string;
  periods: Period[];
  busy: Busy[];
  durationMin: number;
  stepMin?: number;
  minLeadMin?: number;
  now: Date;
}

// Ventanas de apertura de ese día en UTC, según periods de Google Places (day: 0 = domingo).
export function openWindows(date: string, tz: string, periods: Period[]): { start: Date; end: Date }[] {
  const [y, mo, d] = date.split("-").map(Number);
  const wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  const out: { start: Date; end: Date }[] = [];
  for (const p of periods) {
    if (p.open.day !== wd) continue;
    const start = zonedToUtc(y, mo, d, p.open.hour, p.open.minute ?? 0, tz);
    let end: Date;
    if (!p.close) end = zonedToUtc(y, mo, d + 1, 0, 0, tz);
    else if (p.close.day === wd) end = zonedToUtc(y, mo, d, p.close.hour, p.close.minute ?? 0, tz);
    else end = zonedToUtc(y, mo, d + 1, 0, 0, tz); // cierra pasada la medianoche: recortamos a fin de día
    if (end > start) out.push({ start, end });
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime());
}

export function computeSlots(i: SlotInput): Slot[] {
  const step = (i.stepMin ?? 30) * 60_000;
  const dur = i.durationMin * 60_000;
  const earliest = i.now.getTime() + (i.minLeadMin ?? 60) * 60_000;
  const busy = i.busy.map((b) => ({ s: new Date(b.start).getTime(), e: new Date(b.end).getTime() }));
  const slots: Slot[] = [];
  for (const w of openWindows(i.date, i.tz, i.periods)) {
    for (let t = w.start.getTime(); t + dur <= w.end.getTime(); t += step) {
      if (t < earliest) continue;
      const end = t + dur;
      if (busy.some((b) => t < b.e && end > b.s)) continue;
      slots.push({ start: new Date(t).toISOString(), end: new Date(end).toISOString(), label: localHHmm(new Date(t), i.tz) });
    }
  }
  return slots;
}

// Comprueba si un instante concreto sigue libre y dentro de horario (usado justo antes de reservar).
export function isSlotValid(startIso: string, i: Omit<SlotInput, "date">, date: string): boolean {
  return computeSlots({ ...i, date, stepMin: 5, minLeadMin: 0 }).some((s) => s.start === new Date(startIso).toISOString());
}

// Elige hasta n opciones repartidas (primera de la mañana, de la tarde...) para no abrumar.
export function pickOptions(slots: Slot[], n = 3): Slot[] {
  if (slots.length <= n) return slots;
  const out: Slot[] = [];
  for (let k = 0; k < n; k++) out.push(slots[Math.round((k * (slots.length - 1)) / (n - 1))]);
  return out;
}
