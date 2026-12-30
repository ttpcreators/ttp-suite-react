-- Test de « Mails envoyés pour toi » (sql/2026-12-30-mails-pour-createur.sql), base LOCALE seulement.
-- Comptes, noms et mails fictifs, tout est annulé à la fin. Lancé par lancer.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
begin;
create temp table r (n serial, ok boolean, test text);
grant all on r to authenticated, anon; grant all on r_n_seq to authenticated, anon;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at) values
  ('00000000-0000-4000-8000-0000000003a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-mails-a@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000003a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-mails-b@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000003f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-mails-f@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000003c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-mails-c@exemple.test', 'x', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000003c2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-mails-d@exemple.test', 'x', now(), now(), now())
on conflict (id) do nothing;
insert into public.creators (name, email, email_pro) values
  ('Zélie Zzztest', 'Zelie@exemple.test', null), ('Zoran Zzztest', 'zoran@exemple.test', null), ('Zed (Zzz) +1', null, null);
insert into public.creator_mail_settings (creator, alias, enabled) values ('Zélie Zzztest', 'zelie@ttpcreators.pro', true);
update public.profiles set role = 'agency', agency_role = 'founder' where user_id = '00000000-0000-4000-8000-0000000003a1';
update public.profiles set role = 'agency', agency_role = 'member' where user_id = '00000000-0000-4000-8000-0000000003a2';
update public.profiles set role = 'freelance', creator_name = null where user_id = '00000000-0000-4000-8000-0000000003f1';
update public.profiles set role = 'creator', creator_name = 'Zélie Zzztest' where user_id = '00000000-0000-4000-8000-0000000003c1';
update public.profiles set role = 'creator', creator_name = 'Zoran Zzztest' where user_id = '00000000-0000-4000-8000-0000000003c2';

insert into public.email_activity (direction, contact_email, subject, thread_id, source, created_at) values
  -- Un mail à deux adresses de la même marque, puis sa relance : 2 mails, 1 marque.
  ('out', 'contact@alpha.test', 'Zelie x Marque Alpha', 'zzz-t1', 'claude', now() - interval '2 days'),
  ('out', 'presse@alpha.test',  'Zelie x Marque Alpha', 'zzz-t1', 'claude', now() - interval '2 days'),
  ('out', 'contact@alpha.test', 'Re: Zelie x Marque Alpha', 'zzz-t1', 'claude', now() - interval '1 day'),
  -- Deux adresses Gmail : deux marques. Majuscules et accents sans importance.
  ('out', 'beta@gmail.com',  'ZÉLIE ZZZTEST : proposition', 'zzz-t2', 'claude-file', now() - interval '10 days'),
  ('out', 'gamma@gmail.com', 'Proposition avec Zélie', 'zzz-t3', 'claude-file', now() - interval '12 days'),
  -- Deux créateurs dans le même mail : il compte pour les deux.
  ('out', 'contact@delta.test', 'Zélie & Zoran x Marque Delta', 'zzz-t4', 'claude', now() - interval '3 days'),
  -- Ne comptent pas : à elle, à l'agence, trop vieux, un autre mot, un autre créateur.
  ('out', 'zelie@exemple.test', 'Zélie, ton brief', 'zzz-t5', 'claude', now() - interval '1 day'),
  ('out', 'equipe@ttpcreators.pro', 'Point sur Zélie', 'zzz-t6', 'claude', now() - interval '1 day'),
  ('out', 'contact@vieux.test', 'Zélie x Ancienne marque', 'zzz-t7', 'claude', now() - interval '31 days'),
  ('out', 'contact@festival.test', 'Festival Zélieland', 'zzz-t8', 'claude', now() - interval '1 day'),
  ('out', 'contact@epsilon.test', 'Zoran x Marque Epsilon', 'zzz-t9', 'claude', now() - interval '1 day'),
  ('out', 'contact@zeta.test', 'Zed (Zzz) +1 x Marque Zeta', 'zzz-t10', 'claude', now() - interval '1 day'),
  -- Réponses : une vraie, un avis de non-remise, une réponse automatique, puis elle-même et l'agence.
  ('in', 'contact@alpha.test', 'Re: Zelie x Marque Alpha', 'zzz-t1', 'inbox-verifie', now() - interval '20 hours'),
  ('in', 'mailer-daemon@gmail.com', 'Zélie : adresse introuvable', 'zzz-t2', 'inbox-rebond', now() - interval '9 days'),
  ('in', 'gamma@gmail.com', 'Réponse automatique : Zélie', 'zzz-t3', 'inbox-verifie', now() - interval '11 days'),
  ('in', 'zelie@exemple.test', 'Re: Zélie & Zoran x Marque Delta', 'zzz-t4', 'inbox-verifie', now() - interval '2 days'),
  ('in', 'equipe@ttpcreators.pro', 'Re: Zélie & Zoran x Marque Delta', 'zzz-t4', 'inbox-verifie', now() - interval '2 days');

create temp table attendu as select
  '{"j30": {"mails": 5, "marques": 4, "reponses": 1}, "j7": {"mails": 3, "marques": 2, "reponses": 1}}'::jsonb as zelie,
  '{"j30": {"mails": 2, "marques": 2, "reponses": 0}, "j7": {"mails": 2, "marques": 2, "reponses": 0}}'::jsonb as zoran,
  '{"j30": {"mails": 0, "marques": 0, "reponses": 0}, "j7": {"mails": 0, "marques": 0, "reponses": 0}}'::jsonb as rien;
grant all on attendu to authenticated, anon;

-- Un créateur : ses nombres, et rien d'autre, même s'il demande un autre nom.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003c1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select public.creator_mails_envoyes() = zelie, 'créateur : ses mails, ses marques, ses réponses' from attendu;
insert into r (ok, test) select public.creator_mails_envoyes('Zoran Zzztest') = zelie, 'créateur : le nom d''un autre est ignoré' from attendu;
insert into r (ok, test) select count(*) = 0, 'créateur : ne lit toujours aucun mail du journal' from public.email_activity;
reset role;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003c2","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select public.creator_mails_envoyes('Zélie Zzztest') = zoran, 'autre créateur : les siens, avec le mail commun' from attendu;
reset role;

-- L'agence : le créateur demandé (aperçu de son espace), fondateur comme membre.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003a1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select public.creator_mails_envoyes('zélie zzztest') = zelie, 'fondateur : le créateur demandé' from attendu;
insert into r (ok, test) select public.creator_mails_envoyes() = rien and public.creator_mails_envoyes('Inconnu') = rien, 'fondateur : sans nom, ou nom inconnu, zéro' from attendu;
insert into r (ok, test) select (public.creator_mails_envoyes('Zed (Zzz) +1') #>> '{j30,mails}') = '1', 'un nom avec des signes ne casse rien' from attendu;
reset role;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003a2","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select public.creator_mails_envoyes('Zélie Zzztest') = zelie, 'membre : le créateur demandé' from attendu;
reset role;

-- Freelance : rien, même en demandant un nom. Visiteur : refusé.
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003f1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select public.creator_mails_envoyes('Zélie Zzztest') = rien, 'freelance : rien' from attendu;
reset role;
set local request.jwt.claims = '{"role":"anon"}';
set local role anon;
do $$ begin
  perform public.creator_mails_envoyes('Zélie Zzztest');
  insert into r (ok, test) values (false, 'visiteur : appel accepté');
exception when insufficient_privilege then insert into r (ok, test) values (true, 'visiteur : appel refusé');
end $$;
reset role;

-- Deux créateurs au même prénom : il ne suffit plus, seul le nom complet compte.
insert into public.creators (name) values ('Zélie Zzzautre');
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003c1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select public.creator_mails_envoyes() -> 'j30' = '{"mails": 1, "marques": 1, "reponses": 0}'::jsonb, 'prénom porté par deux créateurs : le nom complet seulement';
reset role;

select case when ok then 'OK    ' else 'ÉCHEC ' end || test from r order by ok, n;
select format('%s tests mails du créateur, %s échec(s)', count(*), count(*) filter (where not ok)) from r;
rollback;
