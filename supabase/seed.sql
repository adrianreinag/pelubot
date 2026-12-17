-- Datos de desarrollo local. En producción inserta tu email a mano:
--   insert into public.admin_users (email) values ('tu@email.com');
insert into public.admin_users (email) values ('admin@example.com') on conflict do nothing;
