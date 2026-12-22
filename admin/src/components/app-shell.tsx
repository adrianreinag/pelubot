import { Suspense, useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router";
import { ArrowUpRight, ChevronRight, ChevronsUpDown, LogOut, Menu, Monitor, Moon, PanelLeft, Plus, Scissors, Search, Settings, Store, Sun, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { useGlobalPause, useTenants } from "@/hooks/use-data";
import { initials } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ListSkeleton } from "@/components/page";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";

const NAV = [
  { to: "/", label: "Establecimientos", icon: Store, match: (p: string) => p === "/" || p.startsWith("/peluquerias") },
  { to: "/alta", label: "Alta rápida", icon: Plus, match: (p: string) => p.startsWith("/alta") },
  { to: "/ajustes", label: "Ajustes", icon: Settings, match: (p: string) => p.startsWith("/ajustes") },
];

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground", className)} aria-hidden>
      <Scissors className="size-4 -rotate-45" strokeWidth={2.25} />
    </span>
  );
}

function Brand({ mini }: { mini?: boolean }) {
  return (
    <Link to="/" className="flex w-fit items-center gap-2.5 rounded-lg text-[1.05rem] font-[750] tracking-[-0.05em] outline-none hover:no-underline focus-visible:ring-2 focus-visible:ring-ring" aria-label="Cardan Agents, establecimientos">
      <BrandMark />
      {!mini && <span>Cardan Agents</span>}
    </Link>
  );
}

function AccountMenu({ email, mini }: { email: string; mini?: boolean }) {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={cn("flex min-h-12 w-full items-center gap-3 rounded-full p-1.5 text-left outline-none transition-colors hover:bg-surface-container-high focus-visible:ring-2 focus-visible:ring-ring", mini && "mx-auto size-12 min-h-0 justify-center p-0")} aria-label="Tu cuenta">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-container text-[.8rem] font-[640] text-[var(--md-link)]">{initials(email.split("@")[0])}</span>
          {!mini && <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate type-title-sm">{email.split("@")[0]}</span>
              <span className="block truncate type-body-sm text-on-surface-variant">{email}</span>
            </span>
            <ChevronsUpDown className="size-4 text-on-surface-variant" />
          </>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="min-w-60">
        <DropdownMenuLabel className="type-label-md text-on-surface-variant">Tema</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as "light" | "dark" | "system")}>
          <DropdownMenuRadioItem value="light"><Sun /> Claro</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark"><Moon /> Oscuro</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system"><Monitor /> Como el sistema</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => supabase.auth.signOut()}><LogOut /> Cerrar sesión</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NavLinks({ mini, onNavigate }: { mini?: boolean; onNavigate?: () => void }) {
  const { pathname } = useLocation();
  return (
    <nav className={cn("grid gap-1 p-1", mini && "justify-items-center")} aria-label="Navegación principal">
      <small className={cn("mx-3 mb-2 type-body-sm text-on-surface-variant", mini && "mx-0 h-px w-6 self-center overflow-hidden bg-outline-variant text-transparent")}>Panel</small>
      {NAV.map(({ to, label, icon: Icon, match }) => {
        const active = match(pathname);
        return (
          <NavLink key={to} to={to} onClick={onNavigate} aria-current={active ? "page" : undefined} title={label}
            className={cn("flex min-h-9 items-center gap-3 rounded-full px-3 py-2 text-[.875rem] font-[480] whitespace-nowrap text-nav outline-none transition-colors hover:bg-surface-container-high hover:text-on-surface hover:no-underline focus-visible:ring-2 focus-visible:ring-ring",
              active && "bg-primary-container font-[560] text-on-primary-container hover:bg-primary-container hover:text-on-primary-container",
              mini && "size-10 min-h-0 justify-center rounded-xl p-0")}>
            <Icon className={cn("size-[17px] shrink-0", active && "text-primary")} />
            {!mini && <span>{label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );
}

// Buscador rápido (Ctrl K): salta a una peluquería o a una sección.
function Palette({ open, setOpen }: { open: boolean; setOpen: (o: boolean) => void }) {
  const navigate = useNavigate();
  const tenants = useTenants().data ?? [];
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [setOpen]);
  const go = (to: string) => { setOpen(false); navigate(to); };
  return (
    <CommandDialog open={open} onOpenChange={setOpen} title="Buscar" description="Busca una peluquería o una sección" showCloseButton={false}>
      <CommandInput placeholder="Peluquerías, secciones…" />
      <CommandList>
        <CommandEmpty>Sin resultados</CommandEmpty>
        {tenants.length > 0 && (
          <CommandGroup heading="Peluquerías">
            {tenants.map((t) => (
              <CommandItem key={t.id} value={`${t.name} ${t.address ?? ""}`} onSelect={() => go(`/peluquerias/${t.id}`)}>
                <Store /> <span className="truncate">{t.name}</span>
                <span className="ml-auto truncate type-body-sm text-on-surface-variant">{t.address?.split(",").at(-1)?.trim()}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandGroup heading="Secciones">
          {NAV.map((n) => <CommandItem key={n.to} value={n.label} onSelect={() => go(n.to)}><ArrowUpRight /> {n.label}</CommandItem>)}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}

function Breadcrumb() {
  const { pathname } = useLocation();
  const id = pathname.match(/^\/(?:peluquerias|alta)\/([0-9a-f-]{36})/)?.[1];
  const tenants = useTenants().data;
  const section = NAV.find((n) => n.match(pathname)) ?? NAV[0];
  const tenant = id ? tenants?.find((t) => t.id === id) : undefined;
  const Icon = section.icon;
  return (
    <div className="flex min-w-0 items-center gap-2 border-l border-outline-variant pl-4 type-body-md font-[510] text-on-surface max-md:border-0 max-md:pl-0">
      <Link to="/" className="font-[440] text-on-surface-variant hover:text-on-surface hover:no-underline max-md:hidden">Cardan Agents</Link>
      <ChevronRight className="size-3.5 text-outline max-md:hidden" />
      {tenant ? (
        <>
          <Link to={section.to} className="flex items-center gap-2 font-[440] text-on-surface-variant hover:text-on-surface hover:no-underline max-md:hidden"><Icon className="size-4" />{section.label}</Link>
          <ChevronRight className="size-3.5 text-outline max-md:hidden" />
          <span className="truncate">{tenant.name}</span>
        </>
      ) : <span className="flex items-center gap-2"><Icon className="size-4 text-on-surface-variant" />{section.label}</span>}
    </div>
  );
}

export function AppShell({ email }: { email: string }) {
  const paused = useGlobalPause().data;
  const { pathname } = useLocation();
  const { id } = useParams();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [mini, setMini] = useState(() => { try { return localStorage.getItem("cardan-agents.compact") === "1"; } catch { return false; } });
  const toggleMini = () => { setMini(!mini); try { localStorage.setItem("cardan-agents.compact", mini ? "0" : "1"); } catch { /* sin almacenamiento */ } };

  return (
    <div className="min-h-dvh bg-surface md:flex md:p-[9px] md:pl-0">
      {/* Barra lateral sobre el papel */}
      <aside className={cn("sticky top-[9px] hidden h-[calc(100dvh-18px)] shrink-0 flex-col overflow-hidden pt-4 pb-2 transition-[width] duration-300 ease-[var(--ease)] md:flex", mini ? "w-[72px] px-2" : "w-[242px] px-3")}>
        <div className={cn("px-3", mini && "flex justify-center px-0")}><Brand mini={mini} /></div>
        <div className="mt-8 min-h-0 overflow-x-hidden overflow-y-auto [scrollbar-width:none]"><NavLinks mini={mini} /></div>
        <div className="mt-auto"><AccountMenu email={email} mini={mini} /></div>
      </aside>

      {/* Hoja blanca */}
      <div className="flex min-h-dvh min-w-0 flex-1 flex-col bg-card md:h-[calc(100dvh-18px)] md:min-h-0 md:overflow-hidden md:rounded-[15px] md:border md:border-sheet-border">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-outline-variant bg-card px-4 py-3 md:static md:rounded-t-[15px] md:px-6 md:py-[.82rem]">
          <Button variant="ghost" size="icon-sm" className="rounded-lg max-md:hidden" onClick={toggleMini} aria-expanded={!mini} aria-label={mini ? "Expandir barra lateral" : "Contraer barra lateral"}><PanelLeft className="size-[18px]" /></Button>
          <Button variant="ghost" size="icon-sm" className="rounded-lg md:hidden" onClick={() => setMenu(true)} aria-label="Abrir menú"><Menu className="size-[18px]" /></Button>
          <Breadcrumb />
          <button onClick={() => setSearch(true)} className="ml-auto flex items-center gap-2 rounded-lg border border-outline-variant bg-surface-container-low px-2 py-1.5 type-body-md text-on-surface-variant outline-none transition-colors hover:bg-surface-container focus-visible:ring-2 focus-visible:ring-ring md:min-w-56" aria-label="Buscar">
            <Search className="size-4" /><span className="max-md:hidden">Buscar peluquería</span>
            <kbd className="ml-auto rounded-[5px] border border-outline-variant bg-card px-1.5 text-[.7rem] font-[inherit] max-md:hidden">Ctrl K</kbd>
          </button>
        </header>

        {paused && (
          <div className="flex items-center gap-3 border-b border-error/15 bg-error-container px-4 py-2.5 text-on-error-container md:px-6">
            <TriangleAlert className="size-4 shrink-0" />
            <span className="type-label-lg">El bot está pausado en todas las peluquerías.</span>
            {pathname !== "/" && <Link to="/" className="type-label-lg underline underline-offset-4">Reanudar</Link>}
          </div>
        )}

        {/* En escritorio la hoja tiene alto fijo y solo se desplaza el contenido; así una pantalla puede ocupar justo la vista. */}
        <main key={id ?? pathname.split("/")[1]} className="animate-arrive flex w-full min-w-0 flex-1 flex-col p-4 md:min-h-0 md:overflow-y-auto md:[scrollbar-width:thin] md:p-[clamp(1.5rem,2.25vw,2.75rem)]">
          <div className="flex w-full max-w-[1480px] flex-none flex-col md:min-h-full"><Suspense fallback={<ListSkeleton rows={5} />}><Outlet /></Suspense></div>
        </main>
      </div>

      <Sheet open={menu} onOpenChange={setMenu}>
        <SheetContent side="left" className="flex w-72 flex-col border-0 bg-surface px-3 pt-5 pb-3">
          <SheetTitle className="sr-only">Menú</SheetTitle>
          <div className="px-3"><Brand /></div>
          <div className="mt-8"><NavLinks onNavigate={() => setMenu(false)} /></div>
          <div className="mt-auto"><AccountMenu email={email} /></div>
        </SheetContent>
      </Sheet>
      <Palette open={search} setOpen={setSearch} />
    </div>
  );
}
