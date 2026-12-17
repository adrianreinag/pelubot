-- Lo que el panel necesita para ser completo: crear/eliminar peluquerías, editar su ficha,
-- gestionar administradores, conversaciones de prueba (simulador) y estado del sistema.

-- Ficha editable desde el panel.
grant update (address, opening_hours) on public.tenants to authenticated;

-- Conversaciones del simulador "Probar bot" (no son clientas reales).
alter table public.conversations add column is_sandbox boolean not null default false;

-- Crear una peluquería (primer paso del alta).
create or replace function public.create_tenant(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  insert into public.tenants (name) values (coalesce(nullif(trim(p_name), ''), 'Nueva peluquería')) returning id into v_id;
  return v_id;
end $$;

create or replace function public.delete_tenant(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  delete from public.tenants where id = p_id;
end $$;

-- Administradores del panel.
create or replace function public.list_admins() returns table (email text)
language sql stable security definer set search_path = public as $$
  select email from public.admin_users where public.is_admin() order by email;
$$;

create or replace function public.add_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email no válido'; end if;
  insert into public.admin_users (email) values (lower(trim(p_email))) on conflict do nothing;
end $$;

create or replace function public.remove_admin(p_email text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if lower(p_email) = lower(auth.jwt() ->> 'email') then raise exception 'No puedes quitarte a ti mismo'; end if;
  if (select count(*) from public.admin_users) <= 1 then raise exception 'Debe quedar al menos un administrador'; end if;
  delete from public.admin_users where email = lower(p_email);
end $$;

-- Estado del sistema para Ajustes.
create or replace function public.system_status() returns jsonb
language plpgsql stable security definer set search_path = public, cron as $$
declare v jsonb; v_last timestamptz; v_status text;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select d.start_time, d.status into v_last, v_status
    from cron.job_run_details d join cron.job j on j.jobid = d.jobid
   where j.jobname = 'send-reviews' order by d.start_time desc limit 1;
  select jsonb_build_object(
    'global_pause', (select value from app_settings where key = 'global_pause'),
    'functions_url_set', coalesce((select value #>> '{}' from app_settings where key = 'functions_url'), '') <> '',
    'cron_secret_set', coalesce((select value #>> '{}' from app_settings where key = 'cron_secret'), '') <> '',
    'cron_last_run', v_last, 'cron_last_status', v_status
  ) into v;
  return v;
end $$;

-- Configurar el cron desde Ajustes (URL de funciones y secreto compartido).
create or replace function public.configure_cron(p_functions_url text, p_cron_secret text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if p_functions_url is not null then
    update app_settings set value = to_jsonb(rtrim(trim(p_functions_url), '/')), updated_at = now() where key = 'functions_url';
  end if;
  if nullif(p_cron_secret, '') is not null then
    update app_settings set value = to_jsonb(p_cron_secret), updated_at = now() where key = 'cron_secret';
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['create_tenant(text)','delete_tenant(uuid)','list_admins()','add_admin(text)','remove_admin(text)','system_status()','configure_cron(text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Alta sin Google Places (p. ej. negocio sin ficha o sin API key): datos básicos a mano.
create or replace function public.set_tenant_basics(p_id uuid, p_name text, p_address text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'El nombre es obligatorio'; end if;
  update public.tenants set name = trim(p_name), address = nullif(trim(p_address), ''), onboarding_places_done = true where id = p_id;
end $$;
revoke all on function public.set_tenant_basics(uuid, text, text) from public, anon;
grant execute on function public.set_tenant_basics(uuid, text, text) to authenticated;
