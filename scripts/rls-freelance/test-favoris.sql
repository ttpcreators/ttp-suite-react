-- Test des favoris des contacts (sql/2026-12-21-contacts-favoris.sql), base LOCALE seulement.
-- Comptes et fiches fictives ZZZ-*, tout est annulé à la fin. Lancé par lancer.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
begin;
create temp table r (n serial, ok boolean, test text);
grant all on r to authenticated; grant all on r_n_seq to authenticated;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000002a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-fav-a@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000002a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-fav-b@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000002f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-fav-f@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000002c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-fav-c@exemple.test', 'x', now(), now(), now())
on conflict (id) do nothing;
update public.profiles set role = 'agency', agency_role = 'founder', display_name = 'ZZZ A' where user_id = '00000000-0000-4000-8000-0000000002a1';
update public.profiles set role = 'agency', agency_role = 'member', display_name = 'ZZZ B' where user_id = '00000000-0000-4000-8000-0000000002a2';
update public.profiles set role = 'freelance', creator_name = null, display_name = 'ZZZ F' where user_id = '00000000-0000-4000-8000-0000000002f1';
update public.profiles set role = 'creator', creator_name = 'ZZZ-FavCrea' where user_id = '00000000-0000-4000-8000-0000000002c1';
insert into public.contacts (id, brand, person) values
  ('00000000-0000-4000-8000-00000000f001', 'ZZZ-Marque', 'ZZZ Personne'),
  ('00000000-0000-4000-8000-00000000f002', 'ZZZ-Agence', 'ZZZ Manager');

-- Compte A (agence)
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000002a1","role":"authenticated"}';
set local role authenticated;
insert into public.contact_favoris (contact_id, type, note) values ('00000000-0000-4000-8000-00000000f001', 'Marque', '  réactive  ');
insert into r (ok, test) select user_id = '00000000-0000-4000-8000-0000000002a1' and note = 'réactive', 'A : favori à son nom, note nettoyée' from public.contact_favoris where contact_id = '00000000-0000-4000-8000-00000000f001';
insert into public.contact_favoris (contact_id, user_id, type) values ('00000000-0000-4000-8000-00000000f002', '00000000-0000-4000-8000-0000000002a2', 'Talent manager');
insert into r (ok, test) select user_id = '00000000-0000-4000-8000-0000000002a1', 'A : impossible de mettre un favori au nom de B' from public.contact_favoris where contact_id = '00000000-0000-4000-8000-00000000f002';
do $$ begin
  insert into public.contact_favoris (contact_id, type) values ('00000000-0000-4000-8000-00000000f001', 'Inconnu');
  insert into r (ok, test) values (false, 'type hors liste : accepté');
exception when others then insert into r (ok, test) values (true, 'type hors liste : refusé');
end $$;
do $$ begin
  insert into public.contact_favoris (contact_id, type, note) values ('00000000-0000-4000-8000-00000000f002', 'Autre', repeat('x', 281));
  insert into r (ok, test) values (false, 'note trop longue : acceptée');
exception when others then insert into r (ok, test) values (true, 'note trop longue : refusée');
end $$;
reset role;

-- Compte B (agence) : voit les favoris de A, ne peut ni les changer ni les retirer.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000002a2","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select count(*) = 2, 'B : voit les favoris de A' from public.contact_favoris;
update public.contact_favoris set note = 'changé par B' where user_id = '00000000-0000-4000-8000-0000000002a1';
delete from public.contact_favoris where user_id = '00000000-0000-4000-8000-0000000002a1';
insert into public.contact_favoris (contact_id, type) values ('00000000-0000-4000-8000-00000000f001', 'Marque');
insert into r (ok, test) select count(*) = 2, 'B : son favori sur le même contact (un chacun)' from public.contact_favoris where contact_id = '00000000-0000-4000-8000-00000000f001';
reset role;
insert into r (ok, test) select count(*) = 2 and bool_and(coalesce(note, '') <> 'changé par B'), 'B : favoris de A intacts' from public.contact_favoris where user_id = '00000000-0000-4000-8000-0000000002a1';

-- Créateur et freelance : rien.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000002c1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select count(*) = 0, 'créateur : ne voit aucun favori' from public.contact_favoris;
do $$ begin
  insert into public.contact_favoris (contact_id, type) values ('00000000-0000-4000-8000-00000000f002', 'Autre');
  insert into r (ok, test) values (false, 'créateur : ajout accepté');
exception when others then insert into r (ok, test) values (true, 'créateur : ajout refusé');
end $$;
reset role;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000002f1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select count(*) = 0, 'freelance : ne voit aucun favori' from public.contact_favoris;
do $$ begin
  insert into public.contact_favoris (contact_id, type) values ('00000000-0000-4000-8000-00000000f002', 'Autre');
  insert into r (ok, test) values (false, 'freelance : ajout accepté');
exception when others then insert into r (ok, test) values (true, 'freelance : ajout refusé');
end $$;
reset role;

-- Contact supprimé : ses favoris partent avec lui.
delete from public.contacts where id = '00000000-0000-4000-8000-00000000f001';
insert into r (ok, test) select count(*) = 0, 'contact supprimé : favoris retirés' from public.contact_favoris where contact_id = '00000000-0000-4000-8000-00000000f001';

select case when ok then 'OK    ' else 'ÉCHEC ' end || test from r order by ok, n;
select format('%s tests favoris, %s échec(s)', count(*), count(*) filter (where not ok)) from r;
rollback;
