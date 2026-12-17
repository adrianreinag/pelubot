import { formatDistanceToNowStrict, format, differenceInMinutes } from "date-fns";
import { es } from "date-fns/locale";

export const fmtRelative = (d: string | Date | null | undefined) =>
  d ? formatDistanceToNowStrict(new Date(d), { addSuffix: true, locale: es }) : "—";

export const fmtTime = (d: string | Date) => format(new Date(d), "HH:mm");
export const fmtDay = (d: string | Date) => format(new Date(d), "EEEE d 'de' MMMM", { locale: es });
export const fmtDayShort = (d: string | Date) => format(new Date(d), "EEE d MMM", { locale: es });
export const fmtDateTime = (d: string | Date) => format(new Date(d), "d MMM yyyy, HH:mm", { locale: es });
export const eur = (n: number, digits = 2) => n.toLocaleString("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits });
export const num = (n: number) => n.toLocaleString("es-ES");
export const minutesLeft = (until: string | null) => (until ? Math.max(0, differenceInMinutes(new Date(until), new Date()) + 1) : 0);
export const isPausedNow = (until: string | null) => !!until && new Date(until).getTime() > Date.now();

export function fmtDuration(min: number): string {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? (m ? `${h} h ${m} min` : `${h} h`) : `${m} min`;
}

export function initials(name: string | null | undefined, fallback = "?"): string {
  if (!name) return fallback;
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
}

