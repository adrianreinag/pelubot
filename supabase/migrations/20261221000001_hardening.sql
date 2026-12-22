-- Avisos de la revisión de seguridad de Supabase: con los permisos por defecto de un proyecto en la nube,
-- `anon` recibe EXECUTE directamente y no basta con revocarlo de `public`.
-- Estas funciones ya comprobaban is_admin(); esto evita además que se puedan invocar sin sesión.
revoke execute on function public.is_admin() from anon;
revoke execute on function public.resume_bot(uuid) from anon;
revoke execute on function public.set_global_pause(boolean) from anon;
revoke execute on function public.tenant_stats() from anon;

alter function public.tenants_autoactivate() set search_path = public;
