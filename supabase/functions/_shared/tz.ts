// Utilidades de zona horaria sin dependencias (Intl).
export function tzOffsetMs(utcMs: number, tz: string): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(new Date(utcMs))) if (part.type !== "literal") p[part.type] = Number(part.value);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

// Hora local de pared -> instante UTC (maneja el cambio de hora).
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, tz: string): Date {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let utc = guess - tzOffsetMs(guess, tz);
  utc = guess - tzOffsetMs(utc, tz);
  return new Date(utc);
}

export function parseLocalDateTime(s: string): { y: number; mo: number; d: number; h: number; mi: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(s.trim());
  if (!m) return null;
  return { y: +m[1], mo: +m[2], d: +m[3], h: +m[4], mi: +m[5] };
}

export function localParts(date: Date, tz: string) {
  const f = new Intl.DateTimeFormat("es-ES", { timeZone: tz, hourCycle: "h23", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
  return f.format(date);
}

export function localHHmm(date: Date, tz: string): string {
  return new Intl.DateTimeFormat("es-ES", { timeZone: tz, hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(date);
}

export function localYmd(date: Date, tz: string): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
  return p; // YYYY-MM-DD
}
