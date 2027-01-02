-- Test de la cloche (sql/2027-01-02-actions-createurs-cloche.sql), base LOCALE seulement.
-- Comptes et objets fictifs, tout est annulé à la fin. Lancé par lancer.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
begin;
create temp table r (n serial, ok boolean, test text);
grant all on r to authenticated; grant all on r_n_seq to authenticated;
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-cloche-a@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000007c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-cloche-c@exemple.test', 'x', now(), now(), now())
on conflict (id) do nothing;
insert into public.creators (id, name) values ('00000000-0000-4000-8000-0000000007c9', 'ZZZ-Cloche');
update public.profiles set role = 'agency', agency_role = 'founder', display_name = 'ZZZ A' where user_id = '00000000-0000-4000-8000-0000000007a1';
update public.profiles set role = 'creator', creator_name = 'ZZZ-Cloche' where user_id = '00000000-0000-4000-8000-0000000007c1';
insert into public.collabs (id, brand, creator, step) values ('00000000-0000-4000-8000-000000007b01', 'ZZZ-Marque', 'ZZZ-Cloche', 5);
insert into public.briefs (id, brand, creator, collab_id, status) values ('00000000-0000-4000-8000-000000007d01', 'ZZZ-Marque', 'ZZZ-Cloche', '00000000-0000-4000-8000-000000007b01', 'Brouillon');
insert into public.todos (id, text, creator, source, visible_createur, pour_createur) values ('00000000-0000-4000-8000-000000007f01', 'ZZZ tâche', 'ZZZ-Cloche', 'agency', true, true);
insert into public.events (id, title, date, time, who, source) values
  ('00000000-0000-4000-8000-000000007e01', 'Tournage ZZZ', '2027-02-01', '14:00', 'ZZZ-Cloche', 'agency'),
  ('00000000-0000-4000-8000-000000007e02', 'Essayage ZZZ', '2027-02-02', '10:00', 'ZZZ-Cloche', 'agency');
create function pg_temp.trace(p_type text, p_quoi text) returns bigint language sql security definer as
  $$ select count(*) from public.activity_events where creator = 'ZZZ-Cloche' and object_type = p_type and what = p_quoi $$;
grant execute on function pg_temp.trace(text, text) to authenticated;

-- L'agence agit : aucune trace pour elle.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007a1","role":"authenticated"}';
set local role authenticated;
update public.events set time = '15:00' where id = '00000000-0000-4000-8000-000000007e01';
insert into public.gifting (creator, brand, status) values ('ZZZ-Cloche', 'ZZZ-Offert', 'recu');
insert into r (ok, test) values (pg_temp.trace('event', 'update') = 0 and pg_temp.trace('gift', 'new') = 0, 'l''agence agit : rien dans la cloche');
reset role;

-- Le créateur agit.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007c1","role":"authenticated"}';
set local role authenticated;
update public.events set time = '16:30' where id = '00000000-0000-4000-8000-000000007e01';
insert into r (ok, test) values (pg_temp.trace('event', 'update') = 1, 'rendez-vous déplacé');
update public.events set sort_order = 9 where id = '00000000-0000-4000-8000-000000007e02';
insert into r (ok, test) values (pg_temp.trace('event', 'update') = 1, 'rien d''utile changé : pas de trace');
update public.events set deleted = true, deleted_at = now() where id = '00000000-0000-4000-8000-000000007e02';
insert into r (ok, test) values (pg_temp.trace('event', 'deleted') = 1, 'rendez-vous annulé');
update public.gifting set status = 'publie' where creator = 'ZZZ-Cloche';
insert into public.gifting (creator, brand, status) values ('ZZZ-Cloche', 'ZZZ-Recu', 'recu');
insert into r (ok, test) values (pg_temp.trace('gift', 'status') = 1 and pg_temp.trace('gift', 'new') = 1, 'cadeau signalé, puis contenu publié');
insert into public.contacts (brand, creator) values ('ZZZ-Contact', 'ZZZ-Cloche');
update public.contacts set email = 'zzz@exemple.test' where brand = 'ZZZ-Contact';
insert into r (ok, test) values (pg_temp.trace('contact', 'new') = 1 and pg_temp.trace('contact', 'update') = 1, 'contact ajouté, puis modifié');
insert into public.collab_posts (collab_id, creator, url) values ('00000000-0000-4000-8000-000000007b01', 'ZZZ-Cloche', 'https://exemple.test/post');
insert into r (ok, test) values (pg_temp.trace('post', 'new') = 1 and pg_temp.trace('post', 'stats') = 0, 'post publié');
insert into r (ok, test) select step >= 6 and pg_temp.trace('brief', 'update') = 0, 'le lien fait avancer la collab, sans « nouveau sur un brief »' from public.collabs where id = '00000000-0000-4000-8000-000000007b01';
update public.briefs set read_at = now() where id = '00000000-0000-4000-8000-000000007d01';
insert into r (ok, test) values (pg_temp.trace('brief', 'update') = 1, 'le brief changé par le créateur lui-même');
update public.todos set attachments = '[{"name":"zzz.pdf","path":"todo-attachments/00000000-0000-4000-8000-000000007f01/zzz.pdf"}]'::jsonb where id = '00000000-0000-4000-8000-000000007f01';
insert into r (ok, test) values (pg_temp.trace('todo', 'file') = 1, 'un fichier déposé sur une tâche');
update public.collab_posts set views = 1200 where creator = 'ZZZ-Cloche';
update public.collab_posts set views = 1300 where creator = 'ZZZ-Cloche';
insert into r (ok, test) values (pg_temp.trace('post', 'stats') = 1, 'chiffres du post, corrigés deux fois : une trace');
insert into public.creator_roadmap (creator, self_cadence) values ('ZZZ-Cloche', '{"2027-01":{"reels":4}}');
insert into r (ok, test) values (pg_temp.trace('roadmap', 'new') = 1, 'cadence du mois');
insert into r (ok, test) select count(*) = 0, 'le créateur ne lit pas les traces de l''agence' from public.activity_events where target = 'agency';
reset role;

insert into r (ok, test) select bool_and(read_at is not null), 'posées lues : aucune pastille' from public.activity_events where creator = 'ZZZ-Cloche' and object_type in ('event', 'gift', 'contact', 'post', 'roadmap');
insert into r (ok, test) select excerpt = '01/02 à 16:30' and object_title = 'Tournage ZZZ', 'le rendez-vous dit son jour et son heure' from public.activity_events where object_type = 'event' and what = 'update';
insert into r (ok, test) select object_title = 'ZZZ-Marque' and object_id = '00000000-0000-4000-8000-000000007b01', 'le post mène à sa collab' from public.activity_events where object_type = 'post' and what = 'new';
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000007a1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select count(*) >= 8, 'l''agence les lit toutes' from public.activity_events where creator = 'ZZZ-Cloche';
reset role;

select case when ok then 'OK ' else 'ÉCHEC ' end || test from r order by n;
select count(*) || ' tests cloche, ' || count(*) filter (where ok is not true) || ' échec(s)' from r;
rollback;
