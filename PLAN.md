# Plan de construcción de pelubot

Fuente: documento «Bot de WhatsApp para citas de peluquerías» (https://claude.ai/artifact/EnfXPgurRC7j3hYEK7gGRU).

## Decisiones tomadas
- LLM: Anthropic `claude-haiku-5-5` detrás de un adaptador (`_shared/llm.ts`).
- Supabase: solo local por ahora (`supabase start`, Docker); despliegue en una fase posterior.
- GitHub: repo privado `pelubot` (cuenta `adrianreinag`); se crea y se empuja solo con confirmación.
- Panel: React + Vite + TS en `admin/`, completo (3 pantallas). Hosting por decidir.
- Sin subagentes.

## Estructura
```
supabase/config.jsonc
supabase/migrations/        0001 esquema · 0002 RLS · 0003 cron
supabase/functions/_shared/ lógica pura (testeable con node --test) + clientes
supabase/functions/<fn>/    whatsapp-webhook, google-oauth, meta-signup, places-lookup, send-reviews, tenant-health
admin/                      panel React
.env.example, README.md, PLAN.md
```

## Fases (cada una termina con commit)
1. **Andamiaje**: repo, `.gitignore`, `.env.example`, PLAN. 
2. **Esquema SQL**: 5 tablas del documento + `wa_message_id` único (duplicados), exclusión `btree_gist` en `bookings` (doble reserva), `app_settings` (pausa global), `admin_users`, pausa por peluquería (`panel_paused`), estado de alta por pasos, estado de tokens, índices, RLS en todo, `pg_cron`+`pg_net` cada 15 min.
3. **Lógica pura + tests**: HMAC, AES-GCM, ventana 24 h, pausa por eco, parseo del payload (mensaje / eco / estados), cálculo de huecos con horario Places + freebusy + DST Madrid, selección de reseñas.
4. **Edge Functions**: webhook (GET `hub.challenge`, HMAC sobre cuerpo crudo, 200 inmediato + `EdgeRuntime.waitUntil`, dedupe, eco/pausa, bucle de herramientas), herramientas (`check_availability`, `book_appointment`, + las que el documento reconoce que faltan: `find_my_bookings`, `reschedule_booking`, `cancel_booking`, `handoff_to_owner`), OAuth Google, Embedded Signup coexistence, Places, `send-reviews`, `tenant-health`.
5. **Panel**: magic link + lista blanca; Alta rápida (3 pasos), Establecimientos (salud, métricas, pausar/activar, pausa global), Visor de conversaciones (realtime, herramientas, coste, reactivar bot).
6. **Verificación**: `node --test`, `tsc` del panel, `supabase start` + `db reset`, prueba end-to-end del webhook con payload firmado, `get_advisors` tras desplegar.
7. **Repo y despliegue**: commits atómicos, `gh repo create` (confirmar), despliegue a Supabase (confirmar, fase posterior).

## Cubre los riesgos del documento
| Riesgo | Solución |
|---|---|
| Cambiar/cancelar | herramientas `find_my_bookings`, `reschedule_booking`, `cancel_booking` |
| Doble reserva | recomprobación freebusy + `EXCLUDE USING gist` en BD |
| Mensajes duplicados | `messages.wa_message_id` único |
| Reseñas fuera de 24 h | solo dentro de la ventana; plantilla opcional (`REVIEW_TEMPLATE_NAME`) |
| Tokens que caducan | `tenants.meta_token_status`/`google_token_status` + `tenant-health` + panel |
| Respuestas incorrectas | prompt restringido, herramientas, `handoff_to_owner` |

## Verificado en documentación de Meta (búsqueda)
- Eco de coexistence: campo de webhook `smb_message_echoes` (a la URL del número).
- Alta: `featureType: whatsapp_business_app_onboarding`; intercambio del `code` en servidor; `POST /{WABA_ID}/subscribed_apps`; sin registro de número en coexistence.
- Firma: cabecera `X-Hub-Signature-256` (HMAC SHA-256 del cuerpo crudo con el app secret).
- Pendiente de contrastar en la prueba real: forma exacta del payload del eco (se parsea de forma tolerante).

## Pasos que solo puede hacer el usuario
Crear app de Meta (verificación de empresa, Embedded Signup con coexistence, configuración del webhook), pantalla de consentimiento y credenciales de Google Cloud (Calendar + Places), API key de Anthropic, secretos reales, elegir proyecto Supabase y hosting del panel.

## Fase 2 — Panel solo de configuración (17 dic 2026)
- El panel es una herramienta de configuración, no de operación: se quitaron Resumen, Conversaciones y Citas (decisión del usuario, por encima del «Visor de conversaciones» del documento). Los datos siguen en la BD.
- Pantallas: Establecimientos (tabla con estado, WhatsApp, Google Calendar, citas/reseñas/coste del mes, interruptor por salón y pausa global), Alta rápida (3 pasos), ficha del salón (Servicios, Horario, Bot, Probar bot, Conexiones) y Ajustes.
- Estilo clonado de Cardan Ops (`cardan-studio/apps/ops`): papel gris claro con hoja blanca, barra lateral con pastillas índigo, botones en píldora, tablas con cabecera gris, Geist. Plano, sin sombras; shadcn/ui + lucide.
