-- Test des appels de Marc (sql/2027-01-01-appels.sql), base LOCALE seulement.
-- Comptes, noms et textes fictifs, tout est annulé à la fin. Lancé par lancer.sh.
\set ON_ERROR_STOP 1
set client_min_messages = error;
begin;
create temp table r (n serial, ok boolean, test text);
grant all on r to authenticated, anon, service_role; grant all on r_n_seq to authenticated, anon, service_role;
-- Une écriture tentée : vraie si elle a touché une ligne, fausse si elle est refusée ou sans effet.
create function pg_temp.passe(requete text) returns boolean language plpgsql as $$
declare n int;
begin
  execute requete; get diagnostics n = row_count; return n > 0;
exception when others then return false;
end $$;

-- a1 Marc, a2 Gianni, a3 le troisième compte fondateur, a4 un membre, f1 un freelance, c1 un créateur.
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  select ('00000000-0000-4000-8000-0000000005' || c)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-appels-' || c || '@exemple.test', 'x', now(), now(), now()
  from unnest(array['a1', 'a2', 'a3', 'a4', 'f1', 'c1']) c on conflict (id) do nothing;
insert into public.creators (id, name) values ('00000000-0000-4000-8000-0000000005c9', 'Zélie Zzztest');
-- Les fondateurs d'un autre test laisseraient la liste vide : ils cessent de l'être, le temps de la transaction.
update public.profiles set agency_role = 'member' where agency_role = 'founder';
update public.profiles set role = 'agency', agency_role = 'founder', display_name = 'Marc.Z' where user_id = '00000000-0000-4000-8000-0000000005a1';
update public.profiles set role = 'agency', agency_role = 'founder', display_name = 'Gianni.Z' where user_id = '00000000-0000-4000-8000-0000000005a2';
update public.profiles set role = 'agency', agency_role = 'founder', display_name = null where user_id = '00000000-0000-4000-8000-0000000005a3';
update public.profiles set role = 'agency', agency_role = 'member', display_name = 'Marcelle.Z' where user_id = '00000000-0000-4000-8000-0000000005a4';
update public.profiles set role = 'freelance', creator_name = null where user_id = '00000000-0000-4000-8000-0000000005f1';
update public.profiles set role = 'creator', creator_name = 'Zélie Zzztest' where user_id = '00000000-0000-4000-8000-0000000005c1';
delete from public.appels_lecteurs;
-- MIGRATION : lancer.sh colle ici sql/2027-01-01-appels.sql.
insert into r (ok, test) select array_agg(user_id::text order by user_id) = array['00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005a2'], 'la liste : Marc et Gianni, pas le troisième fondateur ni une Marcelle' from public.appels_lecteurs;

-- Le connecteur (service_role) dépose un résumé relié à un créateur.
set local role service_role;
insert into r (ok, test) select pg_temp.passe($q$insert into public.appels_resumes (id, contact, type, creator_id, jour, resume) values ('00000000-0000-4000-8000-0000000005e1', 'Zélie Zzztest', 'createur', '00000000-0000-4000-8000-0000000005c9', '2026-12-30', 'Résumé ZZZ')$q$), 'le connecteur dépose un résumé';
insert into r (ok, test) select not pg_temp.passe($q$insert into public.appels_resumes (id, contact, type, jour, resume) values (gen_random_uuid(), 'ZZZ', 'interne', '2026-12-30', 'x')$q$), 'un appel interne est refusé par la base';
reset role;

create function pg_temp.essai(compte text, nom text, attendu int) returns void language plpgsql as $$
declare n int; lit boolean;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000005' || compte, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.appels_resumes;
  select public.lit_appels() into lit;
  insert into r (ok, test) values (n = attendu and lit = (attendu > 0), nom || (case when attendu > 0 then ' : lit les appels' else ' : ne lit rien' end));
  insert into r (ok, test) values (not pg_temp.passe('select 1 from public.appels_lecteurs'), nom || ' : ne lit pas la liste');
  insert into r (ok, test) values (not pg_temp.passe('insert into public.appels_lecteurs (user_id) values (''00000000-0000-4000-8000-0000000005' || compte || ''') on conflict do nothing'), nom || ' : ne s''ajoute pas à la liste');
  insert into r (ok, test) values (not pg_temp.passe('update public.appels_resumes set resume = ''x''') and not pg_temp.passe('delete from public.appels_resumes')
    and not pg_temp.passe('insert into public.appels_resumes (id, contact, type, jour, resume) values (gen_random_uuid(), ''ZZZ'', ''marque'', ''2026-12-30'', ''x'')'), nom || ' : n''écrit rien');
  reset role;
end $$;
select pg_temp.essai('a1', 'Marc', 1);
select pg_temp.essai('a2', 'Gianni', 1);
select pg_temp.essai('a3', 'troisième fondateur', 0);
select pg_temp.essai('a4', 'membre', 0);
select pg_temp.essai('f1', 'freelance', 0);
select pg_temp.essai('c1', 'créateur', 0);

set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
insert into r (ok, test) select not pg_temp.passe('select 1 from public.appels_resumes') and not pg_temp.passe('select 1 from public.appels_lecteurs') and not pg_temp.passe('select public.lit_appels()'), 'visiteur : tout lui est fermé';
reset role;

-- Un accès retiré ferme les appels, même si le compte est resté dans la liste.
update public.profiles set agency_role = 'member' where user_id = '00000000-0000-4000-8000-0000000005a2';
select pg_temp.essai('a2', 'Gianni devenu membre', 0);
-- Un créateur supprimé ne supprime pas l'appel. Deux « Marc » fondateurs : personne n'est ajouté.
delete from public.creators where id = '00000000-0000-4000-8000-0000000005c9';
insert into r (ok, test) select count(*) = 1, 'créateur supprimé : l''appel reste, sans lien' from public.appels_resumes where creator_id is null;
update public.profiles set agency_role = 'founder' where user_id = '00000000-0000-4000-8000-0000000005a2';
update public.profiles set display_name = 'Marc Zzz' where user_id = '00000000-0000-4000-8000-0000000005a3';
delete from public.appels_lecteurs;
-- MIGRATION : lancer.sh colle ici sql/2027-01-01-appels.sql.
insert into r (ok, test) select count(*) = 0, 'deux fondateurs du même prénom : liste vide, rien n''est ouvert' from public.appels_lecteurs;

select case when ok then 'OK ' else 'ÉCHEC ' end || test from r order by n;
select count(*) || ' tests appels, ' || count(*) filter (where ok is not true) || ' échec(s)' from r;
rollback;
