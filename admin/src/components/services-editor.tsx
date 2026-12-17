import { GripVertical, Plus, Trash2 } from "lucide-react";
import type { Service } from "@/lib/supabase";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtDuration } from "@/lib/format";

const DURATIONS = [15, 20, 30, 40, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300];

export const servicesValid = (s: Service[]) => s.length > 0 && s.every((x) => x.name.trim() && x.duration_min > 0) && new Set(s.map((x) => x.name.trim().toLowerCase())).size === s.length;

// Lista editable de servicios: nombre, duración y precio. Sin precio, el bot dice que lo confirma el salón.
export function ServicesEditor({ value, onChange }: { value: Service[]; onChange: (v: Service[]) => void }) {
  const set = (i: number, patch: Partial<Service>) => onChange(value.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const dupes = new Set(value.map((s) => s.name.trim().toLowerCase()).filter((n, i, a) => n && a.indexOf(n) !== i));
  return (
    <div className="flex flex-col gap-2">
      <div className="hidden grid-cols-[1.5rem_1fr_9rem_7rem_2.5rem] gap-3 px-1 type-label-md text-on-surface-variant sm:grid">
        <span /><span>Servicio</span><span>Duración</span><span>Precio</span><span />
      </div>
      {value.map((s, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-xl border border-outline-variant bg-surface-container-low p-2 sm:grid-cols-[1.5rem_1fr_9rem_7rem_2.5rem] sm:gap-3 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0">
          <GripVertical className="hidden size-4 text-outline sm:block" aria-hidden />
          <Input value={s.name} onChange={(e) => set(i, { name: e.target.value })} placeholder="Corte mujer" aria-label="Nombre del servicio" aria-invalid={dupes.has(s.name.trim().toLowerCase()) || !s.name.trim()} className="col-span-2 sm:col-span-1" />
          <Select value={String(s.duration_min)} onValueChange={(v) => set(i, { duration_min: Number(v) })}>
            <SelectTrigger className="h-10 w-full" aria-label="Duración"><SelectValue /></SelectTrigger>
            <SelectContent>{[...new Set([...DURATIONS, s.duration_min])].sort((a, b) => a - b).map((d) => <SelectItem key={d} value={String(d)}>{fmtDuration(d)}</SelectItem>)}</SelectContent>
          </Select>
          <div className="relative">
            <Input type="number" inputMode="decimal" min={0} step="0.5" value={s.price_eur ?? ""} placeholder="—" aria-label="Precio en euros" className="pr-7 tabular-nums"
              onChange={(e) => set(i, { price_eur: e.target.value === "" ? null : Number(e.target.value) })} />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 type-body-md text-on-surface-variant">€</span>
          </div>
          <Button variant="ghost" size="icon" className="text-on-surface-variant" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Quitar ${s.name || "servicio"}`}><Trash2 /></Button>
        </div>
      ))}
      {dupes.size > 0 && <p className="type-body-md text-error">Hay servicios con el mismo nombre; el bot no sabría distinguirlos.</p>}
      <div>
        <Button variant="ghost" className="-ml-2" onClick={() => onChange([...value, { name: "", duration_min: 30, price_eur: null }])}><Plus /> Añadir servicio</Button>
      </div>
      <p className="type-body-sm text-on-surface-variant">Si dejas el precio vacío, el bot dirá que el precio lo confirma el salón en vez de inventarlo.</p>
    </div>
  );
}
