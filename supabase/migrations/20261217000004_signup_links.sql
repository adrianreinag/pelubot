-- Enlaces temporales de un solo uso para que el dueño complete el Embedded Signup sin acceso al panel.
create table public.signup_links (
  token_hash text primary key,                 -- sha256 del token (el token en claro solo lo ve quien crea el enlace)
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.signup_links enable row level security; -- sin políticas: solo service role
revoke all on public.signup_links from anon, authenticated;
