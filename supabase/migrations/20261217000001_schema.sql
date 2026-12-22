-- Esquema multi-tenant de Cardan Agents. Todo cuelga de tenants(id).
create extension if not exists pgcrypto;
create extension if not exists btree_gist;

-- ---------------------------------------------------------------- tenants
create table public.tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone_number_id text unique,
  waba_id text,
  meta_access_token_enc text,                 -- cifrado AES-GCM
  google_place_id text,
  google_review_url text,
  address text,
  opening_hours jsonb,                         -- {periods:[{open:{day,hour,minute},close:{...}}], weekdayDescriptions:[]}
  services jsonb not null default '[]'::jsonb, -- [{name,duration_min,price_eur}]
  system_prompt text not null default '',
  tone text not null default 'cercano y amable',
  timezone text not null default 'Europe/Madrid',
  is_active boolean not null default false,
  panel_paused boolean not null default false, -- pausa desde el panel (interruptor por peluquería)
  bot_pause_minutes integer not null default 30 check (bot_pause_minutes between 1 and 1440),
  onboarding_places_done boolean not null default false,
  onboarding_whatsapp_done boolean not null default false,
  onboarding_calendar_done boolean not null default false,
  meta_token_status text not null default 'unknown' check (meta_token_status in ('unknown','ok','error')),
  meta_token_error text,
  google_token_status text not null default 'unknown' check (google_token_status in ('unknown','ok','error')),
  google_token_error text,
  webhook_last_at timestamptz,                 -- último evento recibido de Meta
  created_at timestamptz not null default now()
);

-- "Cuando los tres pasos están completos, la peluquería se marca como activa".
create or replace function public.tenants_autoactivate() returns trigger language plpgsql as $$
begin
  if new.onboarding_places_done and new.onboarding_whatsapp_done and new.onboarding_calendar_done
     and not (old.onboarding_places_done and old.onboarding_whatsapp_done and old.onboarding_calendar_done) then
    new.is_active := true;
  end if;
  return new;
end $$;
create trigger tenants_autoactivate before update on public.tenants
  for each row execute function public.tenants_autoactivate();

-- ---------------------------------------------------------------- tenant_integrations
create table public.tenant_integrations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  provider text not null check (provider in ('google_calendar')),
  refresh_token_enc text,                      -- cifrado
  calendar_id text not null default 'primary',
  timezone text not null default 'Europe/Madrid',
  created_at timestamptz not null default now(),
  unique (tenant_id, provider)
);

-- ---------------------------------------------------------------- conversations
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  customer_phone text not null,
  customer_name text,
  bot_paused_until timestamptz,
  last_customer_msg_at timestamptz,
  needs_human boolean not null default false,  -- el bot ha pasado el hilo al dueño
  handoff_reason text,
  created_at timestamptz not null default now(),
  unique (tenant_id, customer_phone)
);
create index conversations_tenant_last_idx on public.conversations (tenant_id, last_customer_msg_at desc);

-- ---------------------------------------------------------------- messages
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  role text not null check (role in ('user','assistant','owner_echo')),
  content text not null,
  wa_message_id text,                          -- id de WhatsApp, para descartar duplicados
  tool_calls jsonb,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  tokens_used integer not null default 0,
  created_at timestamptz not null default now()
);
create unique index messages_wa_id_uniq on public.messages (tenant_id, wa_message_id) where wa_message_id is not null;
create index messages_conv_created_idx on public.messages (conversation_id, created_at);
create index messages_tenant_created_idx on public.messages (tenant_id, created_at);

-- ---------------------------------------------------------------- bookings
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete set null,
  google_event_id text,
  service_name text not null,
  customer_name text,
  start_at timestamptz not null,
  end_at timestamptz not null,
  status text not null default 'confirmed' check (status in ('confirmed','cancelled')),
  review_requested_at timestamptz,
  created_at timestamptz not null default now(),
  check (end_at > start_at),
  -- Doble reserva imposible a nivel de base de datos (un calendario por peluquería).
  constraint bookings_no_overlap exclude using gist (
    tenant_id with =, tstzrange(start_at, end_at) with &&
  ) where (status = 'confirmed')
);
create index bookings_conv_idx on public.bookings (conversation_id, start_at);
create index bookings_review_idx on public.bookings (end_at)
  where status = 'confirmed' and review_requested_at is null;

-- ---------------------------------------------------------------- ajustes globales
create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.app_settings (key, value) values
  ('global_pause', 'false'::jsonb),
  ('functions_url', '""'::jsonb),     -- p. ej. https://<ref>.supabase.co/functions/v1
  ('cron_secret', '""'::jsonb);

-- ---------------------------------------------------------------- admins del panel
create table public.admin_users (
  email text primary key check (email = lower(email))
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admin_users where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

-- Reactiva el bot al instante desde el panel.
create or replace function public.resume_bot(p_conversation uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.conversations set bot_paused_until = null, needs_human = false, handoff_reason = null
   where id = p_conversation;
end $$;
revoke all on function public.resume_bot(uuid) from public;
grant execute on function public.resume_bot(uuid) to authenticated;

-- Pausa global (interruptor del panel).
create or replace function public.set_global_pause(p_paused boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.app_settings set value = to_jsonb(p_paused), updated_at = now() where key = 'global_pause';
end $$;
revoke all on function public.set_global_pause(boolean) from public;
grant execute on function public.set_global_pause(boolean) to authenticated;

-- Estadísticas por peluquería para la pantalla Establecimientos.
create or replace function public.tenant_stats() returns table (
  tenant_id uuid, bookings_month bigint, reviews_sent_month bigint, tokens_in_month bigint, tokens_out_month bigint
) language sql stable security definer set search_path = public as $$
  select t.id,
    (select count(*) from bookings b where b.tenant_id = t.id and b.status = 'confirmed'
       and b.created_at >= date_trunc('month', now())),
    (select count(*) from bookings b where b.tenant_id = t.id and b.review_requested_at >= date_trunc('month', now())),
    coalesce((select sum(tokens_in) from messages m where m.tenant_id = t.id and m.created_at >= date_trunc('month', now())), 0),
    coalesce((select sum(tokens_out) from messages m where m.tenant_id = t.id and m.created_at >= date_trunc('month', now())), 0)
  from tenants t
  where public.is_admin();
$$;
revoke all on function public.tenant_stats() from public;
grant execute on function public.tenant_stats() to authenticated;
