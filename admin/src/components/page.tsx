import type { ReactNode } from "react";
import { AlertCircle, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end gap-x-6 gap-y-3 pt-2">
      <div className="min-w-0 flex-1">
        {back}
        <h1 className="type-headline-md text-on-surface">{title}</h1>
        {description && <p className="mt-1 max-w-[70ch] type-body-lg text-on-surface-variant">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

// Superficie tonal (M3): la jerarquía se marca con el tono, no con sombras.
export function Surface({ className, children, tone = "low" }: { className?: string; children: ReactNode; tone?: "lowest" | "low" | "base" | "high" }) {
  const bg = { lowest: "bg-surface-container-lowest", low: "bg-surface-container-low", base: "bg-surface-container", high: "bg-surface-container-high" }[tone];
  return <section className={cn("rounded-lg", bg, className)}>{children}</section>;
}

export function SectionTitle({ children, action, className }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <h2 className="type-title-md text-on-surface">{children}</h2>
      <span className="flex-1" />
      {action}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action, className }: { icon: React.ElementType; title: string; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-6 py-14 text-center", className)}>
      <span className="grid size-14 place-items-center rounded-full bg-surface-container-high text-on-surface-variant"><Icon className="size-6" /></span>
      <p className="type-title-md text-on-surface">{title}</p>
      {children && <p className="max-w-[46ch] type-body-md text-on-surface-variant">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, retry, className }: { error: unknown; retry?: () => void; className?: string }) {
  return (
    <div className={cn("flex items-start gap-3 rounded-lg bg-error-container p-4 text-on-error-container", className)} role="alert">
      <AlertCircle className="mt-0.5 size-5 shrink-0" />
      <div className="flex-1">
        <p className="type-title-sm">No se han podido cargar los datos</p>
        <p className="type-body-md opacity-90">{error instanceof Error ? error.message : String(error)}</p>
      </div>
      {retry && <Button size="sm" variant="ghost" className="text-on-error-container" onClick={retry}><RefreshCw /> Reintentar</Button>}
    </div>
  );
}

export function ListSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-2 p-2", className)} aria-busy>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 p-2">
          <Skeleton className="size-10 rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-1/3" /><Skeleton className="h-3 w-2/3" /></div>
        </div>
      ))}
    </div>
  );
}
