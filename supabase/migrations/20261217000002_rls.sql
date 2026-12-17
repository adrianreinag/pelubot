-- RLS en todo. Las Edge Functions usan la service role (se salta RLS).
-- El panel entra como `authenticated` y solo si su email está en admin_users.
alter table public.tenants             enable row level security;
alter table public.tenant_integrations enable row level security;
alter table public.conversations       enable row level security;
alter table public.messages            enable row level security;
alter table public.bookings            enable row level security;
alter table public.app_settings        enable row level security;
alter table public.admin_users         enable row level security;

-- anon no toca nada.
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

-- tenants: lectura sin columnas con secretos; escritura solo de ajustes.
grant select (id, name, phone_number_id, waba_id, google_place_id, google_review_url, address, opening_hours,
  services, system_prompt, tone, timezone, is_active, panel_paused, bot_pause_minutes,
  onboarding_places_done, onboarding_whatsapp_done, onboarding_calendar_done,
  meta_token_status, meta_token_error, google_token_status, google_token_error, webhook_last_at, created_at)
  on public.tenants to authenticated;
grant update (name, services, system_prompt, tone, timezone, is_active, panel_paused, bot_pause_minutes)
  on public.tenants to authenticated;
create policy tenants_admin_select on public.tenants for select to authenticated using (public.is_admin());
create policy tenants_admin_update on public.tenants for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- tenant_integrations: sin acceso desde el panel (guarda el refresh token).

-- conversaciones, mensajes y citas: solo lectura para el panel.
grant select on public.conversations, public.messages, public.bookings to authenticated;
create policy conversations_admin_select on public.conversations for select to authenticated using (public.is_admin());
create policy messages_admin_select      on public.messages      for select to authenticated using (public.is_admin());
create policy bookings_admin_select      on public.bookings      for select to authenticated using (public.is_admin());

-- app_settings: el panel solo lee la pausa global (cron_secret y functions_url quedan fuera).
grant select (key, value, updated_at) on public.app_settings to authenticated;
create policy app_settings_admin_select on public.app_settings for select to authenticated
  using (public.is_admin() and key = 'global_pause');

-- admin_users: sin políticas = nadie (solo is_admin(), security definer).

-- Realtime para el visor de conversaciones (respeta RLS).
alter publication supabase_realtime add table public.messages;
alter publication supabase_realtime add table public.conversations;
