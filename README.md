# Cardan Agents

Bot de WhatsApp para peluquerías: responde dudas, consulta huecos, reserva/cambia/cancela citas en Google Calendar, pide reseñas de 5 estrellas y se calla 30 min cuando el dueño escribe desde su móvil (*coexistence* de Meta). Todo corre en Supabase; el panel (`admin/`) es solo para el administrador.

Diseño completo: documento «Bot de WhatsApp para citas de peluquerías». Plan de construcción: [PLAN.md](PLAN.md).

## Estructura
- `supabase/migrations/` esquema (5 tablas + extras), RLS, `pg_cron`, enlaces de alta.
- `supabase/functions/` `whatsapp-webhook`, `google-oauth`, `meta-signup`, `places-lookup`, `send-reviews`, `tenant-health`, `bot-sandbox` (simulador para probar el bot desde el panel), `admin-users` (alta de administradores con contraseña), `admin-bookings` (sin uso en el panel actual) y `_shared/` (lógica pura con tests).
- `admin/` panel de configuración (React + Vite + shadcn/ui + lucide). Solo configura: Establecimientos (estado, conexiones, citas/reseñas/coste del mes, pausa por salón y global), Alta rápida en 3 pasos, ficha de cada salón (servicios, horario, bot, probar bot, conexiones) y Ajustes. No muestra chats ni citas: esos datos siguen en la base de datos.

## Desarrollo local
```bash
cp .env.example supabase/functions/.env      # rellena los secretos
npx supabase start                           # requiere Docker
npx supabase db reset                        # aplica migraciones + seed
npx supabase functions serve --env-file supabase/functions/.env --no-verify-jwt
cd admin && cp .env.example .env.local && npm install && npm run dev   # http://127.0.0.1:5173
node --test supabase/functions/_shared/shared.test.ts   # tests (Node >= 22.18)
```
En local (API en el puerto 54421, Studio en 54423) se entra con `admin@example.com` / `cardan-agents-local` (seed). El registro público está cerrado: los administradores se crean desde Ajustes.

## Despliegue (cuando decidas el proyecto de Supabase)
```bash
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase secrets set --env-file supabase/functions/.env
npx supabase functions deploy whatsapp-webhook send-reviews google-oauth meta-signup --no-verify-jwt
npx supabase functions deploy places-lookup tenant-health bot-sandbox admin-users
```
Después crea el primer administrador: en el dashboard, Authentication → Add user (email + contraseña, marcando *Auto Confirm*), y en SQL `insert into admin_users(email) values ('tu@email.com');`. El resto se añaden desde Ajustes. En Authentication → Sign In / Providers desactiva *Allow new users to sign up* y configura el cron:
```sql
update app_settings set value = '"https://<ref>.supabase.co/functions/v1"' where key = 'functions_url';
update app_settings set value = '"<mismo CRON_SECRET>"' where key = 'cron_secret';
```
Y ejecuta `get_advisors` (seguridad) del proyecto.

## Lo que tienes que hacer tú (no se puede automatizar)
1. **Meta**: crear la app, verificación de empresa, configurar Embedded Signup con coexistence (`configuration_id` → `VITE_META_CONFIG_ID`), registrar el webhook `https://<ref>.supabase.co/functions/v1/whatsapp-webhook` con `META_VERIFY_TOKEN` y suscribir los campos `messages` y `smb_message_echoes`.
2. **Google Cloud**: pantalla de consentimiento OAuth (scope Calendar), credenciales OAuth (redirect `…/functions/v1/google-oauth/callback`) y API key de Places (API New).
3. **Anthropic**: `ANTHROPIC_API_KEY`.
4. Generar `ENCRYPTION_KEY` (`openssl rand -base64 32`) y `CRON_SECRET`.
5. Hosting del panel (Vercel o Cloudflare Pages) y añadir su URL a `additional_redirect_urls` de Auth y a `ADMIN_APP_URL`.
6. Opcional: plantilla de WhatsApp aprobada para reseñas fuera de 24 h (`REVIEW_TEMPLATE_NAME`).

## Notas de diseño
- Doble reserva: se recomprueba freebusy antes de crear el evento y la BD lo impide con una restricción de exclusión.
- Duplicados: `messages.wa_message_id` único por peluquería.
- Ecos: se ignoran los ecos que coinciden con la última respuesta del bot (evita autopausarse).
- Precios del LLM en el panel (`admin/src/lib/supabase.ts`) son orientativos: ajústalos a la tarifa vigente.
- El payload exacto de `smb_message_echoes` se parsea de forma tolerante; confírmalo con un mensaje real en la primera prueba.

## Licencia
Copyright (c) 2026 Adrián Reina Gálvez. Publicado bajo la [PolyForm Noncommercial License 1.0.0](LICENSE.md): puedes ver, modificar y usar el código solo con fines **no comerciales**. Cualquier uso comercial (venderlo, ofrecerlo como servicio o usarlo en un negocio) requiere permiso expreso del autor; escríbeme a través de [GitHub](https://github.com/adrianreinag) si te interesa.
