-- Test des documents envoyés par lien (sql/2026-12-31-envois.sql), base LOCALE seulement.
-- Comptes, noms et documents fictifs, tout est annulé à la fin. Lancé par lancer.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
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

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
  select ('00000000-0000-4000-8000-0000000004' || c)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-envois-' || c || '@exemple.test', 'x', now(), now(), now()
  from unnest(array['a1', 'a2', 'f1', 'c1']) c on conflict (id) do nothing;
insert into public.creators (name) values ('Zélie Zzztest');
update public.profiles set role = 'agency', agency_role = 'founder' where user_id = '00000000-0000-4000-8000-0000000004a1';
update public.profiles set role = 'agency', agency_role = 'member' where user_id = '00000000-0000-4000-8000-0000000004a2';
update public.profiles set role = 'freelance', creator_name = null where user_id = '00000000-0000-4000-8000-0000000004f1';
update public.profiles set role = 'creator', creator_name = 'Zélie Zzztest' where user_id = '00000000-0000-4000-8000-0000000004c1';

-- Fondateur : tout, sauf écrire à la main une réception ou choisir le lien.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004a1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select pg_temp.passe($q$insert into public.envois (jeton, type, titre, chemin, recu_le, recu_par, expire_le) values ('choisi', 'facture', 'Facture ZZZ-1', 'argent/00000000-0000-4000-8000-000000000001.pdf', now(), 'Faux', now() + interval '900 days')$q$), 'fondateur : crée le lien d''une facture';
insert into r (ok, test) select pg_temp.passe($q$insert into public.envois (type, titre, chemin) values ('brief', 'Brief ZZZ', 'doc/00000000-0000-4000-8000-000000000002.pdf')$q$), 'fondateur : crée le lien d''un brief';
insert into r (ok, test) select jeton ~ '^[0-9a-f]{24}$' and recu_le is null and recu_par is null, 'le lien est tiré par la base, jamais reçu d''avance' from public.envois where titre = 'Facture ZZZ-1';
insert into r (ok, test) select expire_le <= now() + interval '60 days', 'un lien dure 60 jours au plus' from public.envois where titre = 'Facture ZZZ-1';
insert into r (ok, test) select count(distinct jeton) = 2, 'deux liens différents' from public.envois where titre like '%ZZZ%';
insert into r (ok, test) select not pg_temp.passe($q$insert into public.envois (type, titre, chemin) values ('facture', 'Facture ZZZ-2', 'doc/00000000-0000-4000-8000-000000000003.pdf')$q$), 'une facture ne va jamais dans le dossier ouvert aux membres';
insert into r (ok, test) select pg_temp.passe($q$update public.envois set envoye_le = now(), recu_le = now(), recu_par = 'Faux', jeton = 'choisi', titre = 'Changé' where titre = 'Facture ZZZ-1'$q$), 'fondateur : note l''envoi';
insert into r (ok, test) select envoye_le is not null and recu_le is null and recu_par is null and jeton <> 'choisi', '… sans pouvoir écrire la réception, le lien ni le titre' from public.envois where titre = 'Facture ZZZ-1';
insert into r (ok, test) select not pg_temp.passe($q$delete from public.envois where titre like '%ZZZ%'$q$), 'fondateur : ne supprime pas';
insert into r (ok, test) select pg_temp.passe($q$insert into storage.objects (bucket_id, name) values ('envois', 'argent/00000000-0000-4000-8000-000000000001.pdf')$q$), 'fondateur : dépose une facture';
reset role;

-- Membre : les briefs, bilans et contrats, jamais l'argent.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004a2","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select array_agg(type) = array['brief'], 'membre : voit le brief, pas la facture' from public.envois where titre like '%ZZZ%';
insert into r (ok, test) select not pg_temp.passe($q$insert into public.envois (type, titre, chemin) values ('devis', 'Devis ZZZ', 'argent/00000000-0000-4000-8000-000000000004.pdf')$q$), 'membre : ne crée pas le lien d''un devis';
insert into r (ok, test) select not pg_temp.passe($q$update public.envois set ferme_le = now() where titre = 'Facture ZZZ-1'$q$), 'membre : ne ferme pas le lien d''une facture';
insert into r (ok, test) select count(*) = 0, 'membre : ne lit pas le fichier d''une facture' from storage.objects where bucket_id = 'envois';
insert into r (ok, test) select not pg_temp.passe($q$insert into storage.objects (bucket_id, name) values ('envois', 'argent/00000000-0000-4000-8000-000000000005.pdf')$q$), 'membre : ne dépose rien dans argent/';
insert into r (ok, test) select pg_temp.passe($q$insert into storage.objects (bucket_id, name) values ('envois', 'doc/00000000-0000-4000-8000-000000000002.pdf')$q$), 'membre : dépose un brief';
reset role;

-- Créateur, freelance, visiteur : rien.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004c1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select (select count(*) from public.envois) + (select count(*) from storage.objects where bucket_id = 'envois') = 0, 'créateur : ne lit rien';
insert into r (ok, test) select not pg_temp.passe($q$insert into public.envois (type, titre, chemin) values ('brief', 'Brief ZZZ c', 'doc/00000000-0000-4000-8000-000000000006.pdf')$q$), 'créateur : n''écrit rien';
reset role;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000004f1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select (select count(*) from public.envois) + (select count(*) from storage.objects where bucket_id = 'envois') = 0, 'freelance : ne lit rien';
insert into r (ok, test) select not pg_temp.passe($q$insert into public.envois (type, titre, chemin) values ('brief', 'Brief ZZZ f', 'doc/00000000-0000-4000-8000-000000000007.pdf')$q$), 'freelance : n''écrit rien';
reset role;
set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
insert into r (ok, test) select not pg_temp.passe('select 1 from public.envois'), 'visiteur : la table lui est fermée';
insert into r (ok, test) select count(*) = 0, 'visiteur : aucun fichier' from storage.objects where bucket_id = 'envois';
reset role;

-- La fonction (service_role) écrit la réception, l'app la lit.
set local role service_role;
insert into r (ok, test) select pg_temp.passe($q$update public.envois set recu_le = now(), recu_par = 'Zora Zzztest' where titre = 'Facture ZZZ-1'$q$), 'la fonction note la réception';
reset role;
insert into r (ok, test) select recu_par = 'Zora Zzztest' and recu_le is not null, '… et elle est bien gardée' from public.envois where titre = 'Facture ZZZ-1';

select case when ok then 'OK ' else 'ÉCHEC ' end || test from r order by n;
select count(*) || ' tests envois, ' || count(*) filter (where ok is not true) || ' échec(s)' from r;
rollback;
