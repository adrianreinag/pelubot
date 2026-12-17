import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { CalendarDays, LayoutDashboard, LogOut, MessagesSquare, Monitor, Moon, Plus, Scissors, Settings, Store, Sun } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";
import { useGlobalPause } from "@/hooks/use-data";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { initials } from "@/lib/format";

const NAV = [
  { to: "/", label: "Resumen", icon: LayoutDashboard, end: true },
  { to: "/conversaciones", label: "Chats", icon: MessagesSquare },
  { to: "/citas", label: "Citas", icon: CalendarDays },
  { to: "/peluquerias", label: "Peluquerías", icon: Store },
  { to: "/ajustes", label: "Ajustes", icon: Settings },
];

function useAttentionCount() {
  return useQuery({
    queryKey: ["attention_count"], refetchInterval: 30_000,
    queryFn: async () => {
      const { count } = await supabase.from("conversations").select("id", { count: "exact", head: true }).eq("needs_human", true).eq("is_sandbox", false);
      return count ?? 0;
    },
  });
}

export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-10 place-items-center rounded-md bg-primary text-primary-foreground", className)} aria-hidden>
      <Scissors className="size-5 -rotate-45" strokeWidth={2.25} />
    </span>
  );
}

function AccountMenu({ email, compact }: { email: string; compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button className={cn("state-layer grid place-items-center rounded-full bg-tertiary-container text-on-tertiary-container type-label-lg outline-none focus-visible:ring-2 focus-visible:ring-ring", compact ? "size-9" : "size-10")} aria-label="Tu cuenta">
          {initials(email.split("@")[0])}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side={compact ? "bottom" : "right"} align="end" className="w-64">
        <DropdownMenuLabel className="type-body-md text-on-surface-variant font-normal truncate">{email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="type-label-md text-on-surface-variant">Tema</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as "light" | "dark" | "system")}>
          <DropdownMenuRadioItem value="light"><Sun /> Claro</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark"><Moon /> Oscuro</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system"><Monitor /> Como el sistema</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => supabase.auth.signOut()}><LogOut /> Cerrar sesión</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NavCount({ n }: { n: number }) {
  if (!n) return null;
  return <span className="absolute -top-1 left-[calc(50%+6px)] min-w-4 h-4 px-1 rounded-full bg-error text-[var(--md-on-error)] text-[11px] leading-4 font-semibold text-center">{n > 99 ? "99+" : n}</span>;
}

export function AppShell({ email }: { email: string }) {
  const navigate = useNavigate();
  const loc = useLocation();
  const attention = useAttentionCount().data ?? 0;
  const paused = useGlobalPause().data;

  return (
    <div className="min-h-dvh bg-surface md:pl-[88px]">
      {/* Navigation rail (escritorio) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[88px] flex-col items-center gap-1 bg-surface py-4 md:flex">
        <NavLink to="/" aria-label="pelubot, resumen"><BrandMark /></NavLink>
        <Tooltip>
          <TooltipTrigger asChild>
            <button onClick={() => navigate("/alta")} className="state-layer mt-5 mb-4 grid size-14 place-items-center rounded-lg bg-primary-container text-on-primary-container outline-none focus-visible:ring-2 focus-visible:ring-ring" aria-label="Dar de alta una peluquería">
              <Plus className="size-6" />
            </button>
          </TooltipTrigger>
          <TooltipContent side="right">Dar de alta una peluquería</TooltipContent>
        </Tooltip>
        <nav className="flex flex-col gap-3" aria-label="Principal">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className="group flex w-[72px] flex-col items-center gap-1 outline-none">
              {({ isActive }) => (
                <>
                  <span className={cn("state-layer relative grid h-8 w-14 place-items-center rounded-full text-on-surface-variant transition-colors group-focus-visible:ring-2 group-focus-visible:ring-ring",
                    isActive && "bg-secondary-container text-on-secondary-container")}>
                    <Icon className="size-[22px]" strokeWidth={isActive ? 2.25 : 1.75} />
                    {to === "/conversaciones" && <NavCount n={attention} />}
                  </span>
                  <span className={cn("type-label-md text-on-surface-variant", isActive && "text-on-surface")}>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto"><AccountMenu email={email} /></div>
      </aside>

      {/* Top app bar (móvil) */}
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 bg-surface px-4 md:hidden">
        <BrandMark className="size-9" />
        <span className="type-title-lg">pelubot</span>
        <span className="flex-1" />
        <AccountMenu email={email} compact />
      </header>

      {paused && (
        <div className="sticky top-16 md:top-0 z-20 flex items-center gap-3 bg-error-container px-4 py-2.5 text-on-error-container md:px-8">
          <span className="type-label-lg">El bot está pausado en todas las peluquerías.</span>
          <NavLink to="/ajustes" className="type-label-lg underline underline-offset-4">Reanudar</NavLink>
        </div>
      )}

      <main key={loc.pathname.split("/")[1]} className="mx-auto w-full max-w-[1360px] px-4 pb-28 pt-2 md:px-8 md:pb-10 md:pt-6">
        <Outlet />
      </main>

      {/* Navigation bar (móvil) */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid h-20 grid-cols-5 bg-surface-container md:hidden" aria-label="Principal">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className="flex flex-col items-center justify-center gap-1 outline-none">
            {({ isActive }) => (
              <>
                <span className={cn("relative grid h-8 w-16 place-items-center rounded-full text-on-surface-variant", isActive && "bg-secondary-container text-on-secondary-container")}>
                  <Icon className="size-[22px]" strokeWidth={isActive ? 2.25 : 1.75} />
                  {to === "/conversaciones" && <NavCount n={attention} />}
                </span>
                <span className={cn("type-label-md text-on-surface-variant", isActive && "text-on-surface")}>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
