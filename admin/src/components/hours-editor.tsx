import { Plus, X } from "lucide-react";
import type { OpeningHours, Period } from "@/lib/supabase";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// Lunes primero (Google usa 0 = domingo).
export const DAYS = [{ d: 1, n: "Lunes" }, { d: 2, n: "Martes" }, { d: 3, n: "Miércoles" }, { d: 4, n: "Jueves" }, { d: 5, n: "Viernes" }, { d: 6, n: "Sábado" }, { d: 0, n: "Domingo" }];
type Range = { from: string; to: string };
export type WeekHours = Record<number, Range[]>;

const hhmm = (h: number, m = 0) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

export function fromOpeningHours(oh: OpeningHours): WeekHours {
  const w: WeekHours = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  for (const p of oh?.periods ?? []) {
    const close = p.close && p.close.day === p.open.day ? hhmm(p.close.hour, p.close.minute) : "23:59";
    w[p.open.day].push({ from: hhmm(p.open.hour, p.open.minute), to: close });
  }
  for (const k of Object.keys(w)) w[+k].sort((a, b) => a.from.localeCompare(b.from));
  return w;
}

export function toOpeningHours(w: WeekHours): NonNullable<OpeningHours> {
  const periods: Period[] = [];
  for (const { d } of DAYS) for (const r of w[d]) {
    const [oh, om] = r.from.split(":").map(Number), [ch, cm] = r.to.split(":").map(Number);
    periods.push({ open: { day: d, hour: oh, minute: om }, close: { day: d, hour: ch, minute: cm } });
  }
  const weekdayDescriptions = [1, 2, 3, 4, 5, 6, 0].map((d) => {
    const n = DAYS.find((x) => x.d === d)!.n.toLowerCase();
    return `${n}: ${w[d].length ? w[d].map((r) => `${r.from}–${r.to}`).join(", ") : "Cerrado"}`;
  });
  return { periods, weekdayDescriptions };
}

export function hoursProblems(w: WeekHours): string | null {
  for (const { d, n } of DAYS) {
    const rs = w[d];
    for (const r of rs) if (!r.from || !r.to || r.from >= r.to) return `${n}: la hora de cierre tiene que ser posterior a la de apertura.`;
    for (let i = 1; i < rs.length; i++) if (rs[i].from < rs[i - 1].to) return `${n}: los tramos se solapan.`;
  }
  return null;
}

export function HoursEditor({ value, onChange }: { value: WeekHours; onChange: (v: WeekHours) => void }) {
  const set = (d: number, rs: Range[]) => onChange({ ...value, [d]: rs });
  return (
    <div className="flex flex-col">
      {DAYS.map(({ d, n }) => {
        const rs = value[d];
        const open = rs.length > 0;
        return (
          <div key={d} className="grid grid-cols-1 items-start gap-2 border-b border-outline-variant py-3 last:border-0 sm:grid-cols-[9rem_1fr] sm:gap-3">
            <label className="flex h-10 items-center gap-3">
              <Switch checked={open} onCheckedChange={(c) => set(d, c ? [{ from: "10:00", to: "14:00" }, { from: "16:00", to: "20:00" }] : [])} aria-label={`${n} abierto`} />
              <span className="type-body-md font-[520]">{n}</span>
            </label>
            {!open ? <span className="flex h-10 items-center type-body-md text-on-surface-variant">Cerrado</span> : (
              <div className="flex flex-wrap items-center gap-2">
                {rs.map((r, i) => (
                  <div key={i} className="flex items-center gap-1 rounded-2xl border border-outline-variant bg-card p-1">
                    <Input type="time" value={r.from} step={900} onChange={(e) => set(d, rs.map((x, j) => (j === i ? { ...x, from: e.target.value } : x)))} className="h-8 w-[6.5rem] border-0 bg-transparent px-2 tabular-nums" aria-label={`${n}, abre`} />
                    <span className="text-on-surface-variant">–</span>
                    <Input type="time" value={r.to} step={900} onChange={(e) => set(d, rs.map((x, j) => (j === i ? { ...x, to: e.target.value } : x)))} className="h-8 w-[6.5rem] border-0 bg-transparent px-2 tabular-nums" aria-label={`${n}, cierra`} />
                    <Button variant="ghost" size="icon-xs" className="text-on-surface-variant" onClick={() => set(d, rs.filter((_, j) => j !== i))} aria-label="Quitar tramo"><X /></Button>
                  </div>
                ))}
                {rs.length < 3 && <Button variant="ghost" size="sm" onClick={() => set(d, [...rs, { from: rs.at(-1)?.to ?? "16:00", to: "20:00" }])}><Plus /> Tramo</Button>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
