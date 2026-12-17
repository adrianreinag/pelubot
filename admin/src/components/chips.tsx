import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

// Chips de filtro M3: contorno cuando están apagados, tono secundario con check cuando están activos.
export function FilterChip({ selected, onClick, children, count }: { selected: boolean; onClick: () => void; children: React.ReactNode; count?: number }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={selected}
      className={cn("state-layer inline-flex h-8 shrink-0 items-center gap-1.5 rounded-sm px-3 type-label-lg outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "bg-secondary-container pl-2 text-on-secondary-container" : "border border-outline-variant text-on-surface-variant")}>
      {selected && <Check className="size-4" />}
      {children}
      {count !== undefined && <span className={cn("ml-0.5 tabular-nums", selected ? "opacity-80" : "opacity-70")}>{count}</span>}
    </button>
  );
}

export function ChipRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("flex flex-wrap gap-2", className)}>{children}</div>;
}
