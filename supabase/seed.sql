-- Datos de demostración para desarrollo local (supabase db reset). No usar en producción.
-- En producción: insert into public.admin_users (email) values ('tu@email.com');
insert into public.admin_users (email) values ('admin@example.com') on conflict do nothing;

do $$
declare
  tz text := 'Europe/Madrid';
  today timestamptz := date_trunc('day', now() at time zone 'Europe/Madrid') at time zone 'Europe/Madrid';
  lola uuid := '11111111-1111-4111-8111-111111111111';
  nolasco uuid := '22222222-2222-4222-8222-222222222222';
  ebano uuid := '33333333-3333-4333-8333-333333333333';
  marea uuid := '44444444-4444-4444-8444-444444444444';
  hours_split jsonb := '{"periods":[
      {"open":{"day":1,"hour":10,"minute":0},"close":{"day":1,"hour":14,"minute":0}},{"open":{"day":1,"hour":16,"minute":0},"close":{"day":1,"hour":20,"minute":0}},
      {"open":{"day":2,"hour":10,"minute":0},"close":{"day":2,"hour":14,"minute":0}},{"open":{"day":2,"hour":16,"minute":0},"close":{"day":2,"hour":20,"minute":0}},
      {"open":{"day":3,"hour":10,"minute":0},"close":{"day":3,"hour":14,"minute":0}},{"open":{"day":3,"hour":16,"minute":0},"close":{"day":3,"hour":20,"minute":0}},
      {"open":{"day":4,"hour":10,"minute":0},"close":{"day":4,"hour":14,"minute":0}},{"open":{"day":4,"hour":16,"minute":0},"close":{"day":4,"hour":20,"minute":0}},
      {"open":{"day":5,"hour":10,"minute":0},"close":{"day":5,"hour":14,"minute":0}},{"open":{"day":5,"hour":16,"minute":0},"close":{"day":5,"hour":20,"minute":0}},
      {"open":{"day":6,"hour":9,"minute":0},"close":{"day":6,"hour":14,"minute":0}}],
    "weekdayDescriptions":["lunes: 10:00–14:00, 16:00–20:00","martes: 10:00–14:00, 16:00–20:00","miércoles: 10:00–14:00, 16:00–20:00","jueves: 10:00–14:00, 16:00–20:00","viernes: 10:00–14:00, 16:00–20:00","sábado: 9:00–14:00","domingo: Cerrado"]}';
  hours_cont jsonb := '{"periods":[
      {"open":{"day":2,"hour":9,"minute":30},"close":{"day":2,"hour":20,"minute":30}},{"open":{"day":3,"hour":9,"minute":30},"close":{"day":3,"hour":20,"minute":30}},
      {"open":{"day":4,"hour":9,"minute":30},"close":{"day":4,"hour":20,"minute":30}},{"open":{"day":5,"hour":9,"minute":30},"close":{"day":5,"hour":20,"minute":30}},
      {"open":{"day":6,"hour":9,"minute":0},"close":{"day":6,"hour":15,"minute":0}}],
    "weekdayDescriptions":["lunes: Cerrado","martes: 9:30–20:30","miércoles: 9:30–20:30","jueves: 9:30–20:30","viernes: 9:30–20:30","sábado: 9:00–15:00","domingo: Cerrado"]}';
  c uuid; d int; n int; st timestamptz; svc text; dur int; names text[] := array['Laura','Marta','Carmen','Ana','Lucía','Paula','Elena','Sara','Irene','Nuria','Cristina','Raquel','Alba','Silvia','Noelia'];
begin
  insert into public.tenants (id, name, phone_number_id, waba_id, google_place_id, google_review_url, address, opening_hours, services, system_prompt, tone,
    is_active, onboarding_places_done, onboarding_whatsapp_done, onboarding_calendar_done, meta_token_status, google_token_status, webhook_last_at, created_at) values
  (lola, 'Peluquería Lola', 'PN-LOLA', 'WABA-LOLA', 'ChIJ-demo-lola-000000001', 'https://search.google.com/local/writereview?placeid=ChIJ-demo-lola-000000001',
   'Calle de Fuencarral 112, 28010 Madrid', hours_split,
   '[{"name":"Corte mujer","duration_min":45,"price_eur":22},{"name":"Corte caballero","duration_min":30,"price_eur":14},{"name":"Corte + tinte","duration_min":150,"price_eur":58},{"name":"Mechas balayage","duration_min":180,"price_eur":85},{"name":"Peinado","duration_min":40,"price_eur":20},{"name":"Tratamiento de keratina","duration_min":120,"price_eur":null}]',
   'Si preguntan por novias o eventos, pasa el hilo a Lola. Los sábados no se hacen mechas.', 'cercano y amable',
   true, true, true, true, 'ok', 'ok', now() - interval '4 minutes', now() - interval '62 days'),
  (nolasco, 'Barbería Nolasco', 'PN-NOLASCO', 'WABA-NOLASCO', 'ChIJ-demo-nolasco-00002', 'https://search.google.com/local/writereview?placeid=ChIJ-demo-nolasco-00002',
   'Carrer de Cuba 23, 46006 València', hours_cont,
   '[{"name":"Corte","duration_min":30,"price_eur":15},{"name":"Corte + barba","duration_min":45,"price_eur":22},{"name":"Arreglo de barba","duration_min":20,"price_eur":10},{"name":"Afeitado clásico","duration_min":30,"price_eur":16}]',
   '', 'directo y con humor', true, true, true, true, 'ok', 'error', now() - interval '38 minutes', now() - interval '41 days'),
  (ebano, 'Salón Ébano', 'PN-EBANO', 'WABA-EBANO', 'ChIJ-demo-ebano-0000003', 'https://search.google.com/local/writereview?placeid=ChIJ-demo-ebano-0000003',
   'Calle Feria 48, 41003 Sevilla', hours_split,
   '[{"name":"Trenzas africanas","duration_min":240,"price_eur":90},{"name":"Corte y forma","duration_min":60,"price_eur":30},{"name":"Hidratación profunda","duration_min":60,"price_eur":35}]',
   '', 'cálido y profesional', true, true, true, true, 'ok', 'ok', now() - interval '3 hours', now() - interval '20 days'),
  (marea, 'Estudio Marea', null, null, 'ChIJ-demo-marea-0000004', 'https://search.google.com/local/writereview?placeid=ChIJ-demo-marea-0000004',
   'Calle Ledesma 10, 48001 Bilbao', hours_cont, '[]', '', 'cercano y amable', false, true, false, false, 'unknown', 'unknown', null, now() - interval '1 day');

  update public.tenants set google_token_error = 'invalid_grant: Token has been expired or revoked.' where id = nolasco;
  update public.tenants set panel_paused = true where id = ebano;

  insert into public.tenant_integrations (tenant_id, provider, calendar_id) values (lola, 'google_calendar', 'primary'), (nolasco, 'google_calendar', 'primary'), (ebano, 'google_calendar', 'primary');

  -- Historial de citas de Lola: 30 días atrás y 10 por delante, en franjas sin solape.
  for d in -30..10 loop
    if extract(dow from today + make_interval(days => d)) in (0) then continue; end if;
    for n in 0..(1 + abs(d) % 4) loop
      st := (date_trunc('day', (today + make_interval(days => d)) at time zone tz) + make_interval(hours => case when n < 3 then 10 + n else 16 + n - 3 end)) at time zone tz;
      svc := (array['Corte mujer','Corte caballero','Peinado','Corte mujer'])[1 + (abs(d) + n) % 4];
      dur := case svc when 'Corte caballero' then 30 when 'Peinado' then 40 else 45 end;
      insert into public.bookings (tenant_id, service_name, customer_name, start_at, end_at, status, review_requested_at, google_event_id, created_at)
      values (lola, svc, names[1 + (abs(d) * 3 + n) % 15], st, st + make_interval(mins => dur),
        case when (abs(d) + n) % 11 = 0 then 'cancelled' else 'confirmed' end,
        case when d < 0 and (abs(d) + n) % 3 <> 0 then st + make_interval(mins => dur + 95) end,
        'demo-evt-' || d || '-' || n, st - interval '3 days');
    end loop;
  end loop;

  -- Algunas citas de Nolasco.
  for d in -12..5 loop
    if extract(dow from today + make_interval(days => d)) in (0, 1) then continue; end if;
    st := (date_trunc('day', (today + make_interval(days => d)) at time zone tz) + interval '11 hours') at time zone tz;
    insert into public.bookings (tenant_id, service_name, customer_name, start_at, end_at, review_requested_at, google_event_id, created_at)
    values (nolasco, 'Corte + barba', (array['Javier','Iker','Pablo','Hugo','Álvaro'])[1 + abs(d) % 5], st, st + interval '45 minutes',
      case when d < 0 and abs(d) % 2 = 0 then st + interval '2 hours' end, 'demo-evt-n-' || d, st - interval '2 days');
  end loop;

  -- Conversación 1: reserva completa con herramientas (Laura).
  insert into public.conversations (tenant_id, customer_phone, customer_name, last_customer_msg_at) values (lola, '34611223344', 'Laura', now() - interval '25 minutes') returning id into c;
  st := (date_trunc('day', (today + interval '2 days') at time zone tz) + interval '17 hours') at time zone tz;
  insert into public.messages (conversation_id, tenant_id, role, content, tool_calls, tokens_in, tokens_out, tokens_used, created_at, wa_message_id) values
   (c, lola, 'user', 'Hola! Tenéis hueco para corte y tinte esta semana?', null, 0, 0, 0, now() - interval '31 minutes', 'wamid.demo.1'),
   (c, lola, 'assistant', '¡Hola, Laura! Sí. El corte + tinte dura unas 2 h 30 min. Tengo pasado mañana a las 13:00 o a las 17:00. ¿Cuál te viene mejor?',
     jsonb_build_array(jsonb_build_object('name','check_availability','input',jsonb_build_object('service','Corte + tinte','date',to_char(st at time zone tz,'YYYY-MM-DD')),
       'output',jsonb_build_object('service','Corte + tinte','duration_min',150,'options',jsonb_build_array(jsonb_build_object('label','13:00'),jsonb_build_object('label','17:00'))))),
     2140, 96, 2236, now() - interval '30 minutes', 'wamid.demo.2'),
   (c, lola, 'user', 'A las 5 perfecto', null, 0, 0, 0, now() - interval '27 minutes', 'wamid.demo.3'),
   (c, lola, 'assistant', 'Genial. Te reservo corte + tinte pasado mañana a las 17:00 a nombre de Laura. ¿Lo confirmo?', null, 2311, 41, 2352, now() - interval '27 minutes', 'wamid.demo.4'),
   (c, lola, 'user', 'Sí', null, 0, 0, 0, now() - interval '25 minutes', 'wamid.demo.5'),
   (c, lola, 'assistant', 'Listo, Laura ✅ Cita confirmada: corte + tinte, pasado mañana a las 17:00. ¡Te esperamos!',
     jsonb_build_array(jsonb_build_object('name','book_appointment','input',jsonb_build_object('service','Corte + tinte','start_local',to_char(st at time zone tz,'YYYY-MM-DD"T"HH24:MI'),'customer_name','Laura','customer_confirmed',true),
       'output',jsonb_build_object('ok',true,'service','Corte + tinte'))),
     2402, 52, 2454, now() - interval '25 minutes', 'wamid.demo.6');
  insert into public.bookings (tenant_id, conversation_id, service_name, customer_name, start_at, end_at, google_event_id, created_at)
    values (lola, c, 'Corte + tinte', 'Laura', st, st + interval '150 minutes', 'demo-evt-laura', now() - interval '25 minutes');

  -- Conversación 2: el dueño interviene (Ana) -> bot en pausa.
  insert into public.conversations (tenant_id, customer_phone, customer_name, last_customer_msg_at, bot_paused_until) values (lola, '34622334455', 'Ana', now() - interval '9 minutes', now() + interval '18 minutes') returning id into c;
  insert into public.messages (conversation_id, tenant_id, role, content, created_at, wa_message_id) values
   (c, lola, 'user', 'Hola, quería cambiar mi cita del martes', now() - interval '14 minutes', 'wamid.demo.7'),
   (c, lola, 'owner_echo', 'Hola Ana, dime, que lo miro yo ahora mismo', now() - interval '12 minutes', 'wamid.demo.8'),
   (c, lola, 'user', 'Es que no puedo ese día, ¿lo pasamos al miércoles?', now() - interval '9 minutes', 'wamid.demo.9');

  -- Conversación 3: queja -> pasada al dueño (Lucía).
  insert into public.conversations (tenant_id, customer_phone, customer_name, last_customer_msg_at, needs_human, handoff_reason, bot_paused_until)
    values (lola, '34633445566', 'Lucía', now() - interval '1 hour', true, 'Clienta descontenta con el color de unas mechas', now() - interval '30 minutes') returning id into c;
  insert into public.messages (conversation_id, tenant_id, role, content, tool_calls, tokens_in, tokens_out, tokens_used, created_at, wa_message_id) values
   (c, lola, 'user', 'Buenas, el sábado me hicieron mechas y me han quedado muy amarillas. No estoy nada contenta.', null, 0, 0, 0, now() - interval '62 minutes', 'wamid.demo.10'),
   (c, lola, 'assistant', 'Siento mucho que no te haya gustado el resultado, Lucía. Se lo paso ahora mismo a Lola para que lo revise contigo y te proponga una solución.',
     '[{"name":"handoff_to_owner","input":{"reason":"Clienta descontenta con el color de unas mechas"},"output":{"ok":true}}]', 2205, 58, 2263, now() - interval '61 minutes', 'wamid.demo.11');

  -- Conversación 4: precio y horario, sin reserva (Marta).
  insert into public.conversations (tenant_id, customer_phone, customer_name, last_customer_msg_at) values (lola, '34644556677', 'Marta', now() - interval '3 hours') returning id into c;
  insert into public.messages (conversation_id, tenant_id, role, content, tokens_in, tokens_out, tokens_used, created_at, wa_message_id) values
   (c, lola, 'user', '¿Cuánto cuesta un balayage y hasta qué hora abrís los sábados?', 0, 0, 0, now() - interval '3 hours', 'wamid.demo.12'),
   (c, lola, 'assistant', 'El balayage son 85 € y dura unas 3 horas. Los sábados abrimos de 9:00 a 14:00, aunque ese día no hacemos mechas. ¿Te busco un hueco entre semana?', 1980, 61, 2041, now() - interval '3 hours', 'wamid.demo.13');

  -- Conversación 5: sin hueco, propone alternativas (Carmen).
  insert into public.conversations (tenant_id, customer_phone, customer_name, last_customer_msg_at) values (lola, '34655667788', 'Carmen', now() - interval '1 day') returning id into c;
  insert into public.messages (conversation_id, tenant_id, role, content, tool_calls, tokens_in, tokens_out, tokens_used, created_at, wa_message_id) values
   (c, lola, 'user', 'Necesito cita para un corte mañana por la mañana', null, 0, 0, 0, now() - interval '1 day 2 minutes', 'wamid.demo.14'),
   (c, lola, 'assistant', 'Mañana por la mañana está completo. Puedo ofrecerte mañana a las 17:00 o pasado a las 10:30. ¿Alguna te encaja?',
     '[{"name":"check_availability","input":{"service":"Corte mujer"},"output":{"options":[],"message":"Ese día no hay huecos","nearest_days":[{"options":[{"label":"17:00"}]},{"options":[{"label":"10:30"}]}]}}]',
     2188, 49, 2237, now() - interval '1 day', 'wamid.demo.15');

  -- Barbería Nolasco: una conversación normal.
  insert into public.conversations (tenant_id, customer_phone, customer_name, last_customer_msg_at) values (nolasco, '34666778899', 'Javier', now() - interval '40 minutes') returning id into c;
  insert into public.messages (conversation_id, tenant_id, role, content, tokens_in, tokens_out, tokens_used, created_at, wa_message_id) values
   (c, nolasco, 'user', 'Buenas, ¿mañana a primera hora para corte y barba?', 0, 0, 0, now() - interval '41 minutes', 'wamid.demo.16'),
   (c, nolasco, 'assistant', 'Lo siento, ahora mismo no puedo consultar la agenda. El barbero te contesta en cuanto pueda 🙏', 1720, 33, 1753, now() - interval '40 minutes', 'wamid.demo.17');
  update public.conversations set needs_human = true, handoff_reason = 'Error del modelo: Google Calendar no responde (token caducado)' where id = c;

  -- Salón Ébano (pausado desde el panel): mensajes que el bot no contestó.
  insert into public.conversations (tenant_id, customer_phone, customer_name, last_customer_msg_at) values (ebano, '34677889900', 'Rocío', now() - interval '2 hours') returning id into c;
  insert into public.messages (conversation_id, tenant_id, role, content, created_at, wa_message_id) values
   (c, ebano, 'user', 'Hola guapa, ¿cuánto tardáis en unas trenzas largas?', now() - interval '2 hours', 'wamid.demo.18');

  -- Más conversaciones antiguas de Lola, para volumen en la bandeja.
  for d in 1..8 loop
    insert into public.conversations (tenant_id, customer_phone, customer_name, last_customer_msg_at) values (lola, '3469000000' || d, names[5 + d], now() - make_interval(days => d + 1, hours => d)) returning id into c;
    insert into public.messages (conversation_id, tenant_id, role, content, tokens_in, tokens_out, tokens_used, created_at, wa_message_id) values
     (c, lola, 'user', (array['¿Hacéis alisado?','¿Tenéis hueco el sábado?','Quería anular mi cita','¿Aparcamiento cerca?','¿Cuánto es un peinado?','Gracias por todo!','¿Abrís en festivos?','¿Puedo ir con mi hija?'])[d], 0, 0, 0, now() - make_interval(days => d + 1, hours => d), 'wamid.demo.o' || d || 'a'),
     (c, lola, 'assistant', (array['Hacemos tratamiento de keratina; el precio te lo confirma Lola.','Este sábado tengo a las 9:00 o a las 12:30.','Hecho, tu cita queda cancelada. ¡Gracias por avisar!','Hay un parking público en la calle Fuencarral 95, a dos minutos.','El peinado son 20 € y dura unos 40 minutos.','¡A ti! Nos vemos pronto 😊','Los festivos cerramos, salvo aviso en Google.','¡Claro! Dime qué servicio queréis y os busco hueco a las dos.'])[d],
      1900 + d * 37, 40 + d, 1940 + d * 38, now() - make_interval(days => d + 1, hours => d) + interval '20 seconds', 'wamid.demo.o' || d || 'b');
  end loop;
end $$;

-- Usuario local para entrar al panel: admin@example.com / cardan-agents-local (solo desarrollo).
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change, email_change_token_new)
values ('00000000-0000-0000-0000-000000000000', 'aaaaaaaa-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
  'admin@example.com', crypt('cardan-agents-local', gen_salt('bf')), now(), now(), now(),
  '{"provider":"email","providers":["email"]}', '{}', '', '', '', '')
on conflict do nothing;
insert into auth.identities (id, user_id, provider_id, identity_data, provider, created_at, updated_at, last_sign_in_at)
values (gen_random_uuid(), 'aaaaaaaa-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001',
  '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","email":"admin@example.com","email_verified":true}', 'email', now(), now(), now())
on conflict do nothing;
