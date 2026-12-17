-- Cada 15 minutos llama a la Edge Function send-reviews.
-- Requiere app_settings.functions_url y app_settings.cron_secret (ver README) y el mismo CRON_SECRET en la función.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create or replace function public.invoke_send_reviews() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_url text := (select value #>> '{}' from public.app_settings where key = 'functions_url');
  v_secret text := (select value #>> '{}' from public.app_settings where key = 'cron_secret');
begin
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    raise notice 'send-reviews: functions_url o cron_secret sin configurar';
    return;
  end if;
  perform net.http_post(
    url := v_url || '/send-reviews',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb
  );
end $$;
revoke all on function public.invoke_send_reviews() from public, anon, authenticated;

select cron.schedule('send-reviews', '*/15 * * * *', $$select public.invoke_send_reviews()$$);
