-- Acceso con email y contraseña: los administradores se gestionan desde la función admin-users,
-- que crea también el usuario de Auth. Las RPC antiguas solo tocaban la lista y ya no se usan.
drop function if exists public.add_admin(text);
drop function if exists public.remove_admin(text);
