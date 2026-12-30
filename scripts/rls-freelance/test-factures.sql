-- Test des factures émises, de leurs avoirs et de leurs PDF (sql/2026-12-01-factures-numero-a-lemission.sql,
-- 2026-12-16-factures-avoirs.sql, 2026-12-30-factures-figees.sql, 2026-12-30-factures-numero-par-la-base.sql),
-- base LOCALE seulement.
-- Comptes et factures fictifs ZZZ, tout est annulé à la fin. Lancé par lancer.sh.
\set ON_ERROR_STOP 1
set client_min_messages = warning;
begin;
create temp table r (n serial, ok boolean, test text);
grant all on r to authenticated; grant all on r_n_seq to authenticated;
-- Note si une commande est refusée par la base (et par quel code, si on l'attend).
create function pg_temp.refuse(p_test text, p_sql text, p_code text default null) returns void language plpgsql as $$
begin
  execute p_sql;
  insert into r (ok, test) values (false, p_test || ' : accepté');
exception when others then
  insert into r (ok, test) values (p_code is null or sqlstate = p_code, p_test || ' : refusé (' || sqlstate || ')');
end $$;
grant execute on function pg_temp.refuse(text, text, text) to authenticated;

insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
select ('00000000-0000-4000-8000-0000000003' || x)::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-fac-' || x || '@exemple.test', 'x', now(), now(), now()
  from unnest(array['a1', 'b1', 'c1', 'f1']) x on conflict (id) do nothing;
insert into public.creators (name, address, siren) values ('ZZZ-FacCrea', '1 rue ZZZ', '000000000');
update public.profiles set role = 'agency', agency_role = 'founder' where user_id = '00000000-0000-4000-8000-0000000003a1';
update public.profiles set role = 'agency', agency_role = 'member' where user_id = '00000000-0000-4000-8000-0000000003b1';
update public.profiles set role = 'creator', creator_name = 'ZZZ-FacCrea' where user_id = '00000000-0000-4000-8000-0000000003c1';
update public.profiles set role = 'freelance', creator_name = null where user_id = '00000000-0000-4000-8000-0000000003f1';
insert into public.module_rows (module, a, created_at) values ('__finance_state__', jsonb_build_object(
  'invoiceIssuer', jsonb_build_object('name', 'ZZZ Agence'),
  'invoiceBankAccounts', jsonb_build_array(jsonb_build_object('id', 'b1', 'iban', 'FR00 ZZZ')),
  'invoiceDetails', jsonb_build_object(
    '00000000-0000-4000-8000-00000000e001', '{"issueDate":"2026-12-30","bankId":"b1","items":[{"label":"Reel","qty":1,"unit":600}]}'::jsonb,
    '00000000-0000-4000-8000-00000000e002', '{"issueDate":"2026-12-30","currency":"USD","fxRate":0.9,"items":[{"label":"Reel","qty":1,"unit":600}]}'::jsonb)
  )::text, now() + interval '1 day');

-- ── Fondateur : émission, copie, verrou ─────────────────────────────────────
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003a1","role":"authenticated"}';
set local role authenticated;
insert into public.invoices (id, ref, party, creator, amount, date, status) values
  ('00000000-0000-4000-8000-00000000e001', 'ZZZ-1', 'ZZZ-Marque × Zzz', 'ZZZ-FacCrea', '600', '2027-01-29', 'brouillon'),
  ('00000000-0000-4000-8000-00000000e002', null, 'ZZZ-Marque', null, '540', '2027-01-29', 'brouillon'),
  ('00000000-0000-4000-8000-00000000e003', null, 'ZZZ-Ancienne', null, '100', '2027-01-29', 'attente');
insert into r (ok, test) select coalesce(ref, '') = '', 'brouillon : pas de numéro' from public.invoices where id = '00000000-0000-4000-8000-00000000e001';
select pg_temp.refuse('figer un brouillon', $q$ select public.facture_figer('00000000-0000-4000-8000-00000000e001') $q$, '22023');
update public.invoices set status = 'attente' where id in ('00000000-0000-4000-8000-00000000e001', '00000000-0000-4000-8000-00000000e002');
insert into r (ok, test) select bool_and(ref ~ '^\d{4}-\d{3}$') and count(distinct ref) = 3, 'émission : un numéro chacune, tous différents' from public.invoices where id::text like '00000000-0000-4000-8000-00000000e00%';
select pg_temp.refuse('figer une facture sans détails', $q$ select public.facture_figer('00000000-0000-4000-8000-00000000e003') $q$, '22023');
select public.facture_figer('00000000-0000-4000-8000-00000000e001');
select public.facture_figer('00000000-0000-4000-8000-00000000e001');
select public.facture_figer('00000000-0000-4000-8000-00000000e002');
insert into r (ok, test) select count(*) = 1 and bool_and(contenu->'issuer'->>'name' = 'ZZZ Agence' and contenu->'bank'->>'iban' = 'FR00 ZZZ' and contenu->>'brand' = 'ZZZ-Marque'
    and contenu->'creatorLegal'->>'siren' = '000000000' and contenu->'details'->'items'->0->>'label' = 'Reel' and pdf_path is null), 'figée une seule fois, avec tout ce qu''elle imprime'
  from public.factures_figees where invoice_id = '00000000-0000-4000-8000-00000000e001';
select pg_temp.refuse('facture figée, changer : ' || c, format($q$ update public.invoices set %s where id = '00000000-0000-4000-8000-00000000e001' $q$, c), '42501')
  from unnest(array['party = ''Autre''', 'creator = null', 'amount = ''1''', 'date = ''2028-01-01''', 'ref = ''2026-999''', 'status = ''brouillon''']) c;
update public.invoices set status = 'payee' where id = '00000000-0000-4000-8000-00000000e001';
update public.invoices set status = 'attente', party = party, amount = amount where id = '00000000-0000-4000-8000-00000000e001';
insert into r (ok, test) select status = 'attente', 'facture figée : le statut reste libre' from public.invoices where id = '00000000-0000-4000-8000-00000000e001';
update public.invoices set amount = '530' where id = '00000000-0000-4000-8000-00000000e002';
insert into r (ok, test) select amount = '530', 'facture en devise : sa valeur en euros suit le taux' from public.invoices where id = '00000000-0000-4000-8000-00000000e002';
select pg_temp.refuse('facture en devise, changer la marque', $q$ update public.invoices set party = 'Autre' where id = '00000000-0000-4000-8000-00000000e002' $q$, '42501');
update public.invoices set party = 'ZZZ-Complétée' where id = '00000000-0000-4000-8000-00000000e003';
insert into r (ok, test) select party = 'ZZZ-Complétée', 'ancienne facture pas figée : encore modifiable' from public.invoices where id = '00000000-0000-4000-8000-00000000e003';
select pg_temp.refuse('fondateur : écrire dans les copies', $q$ update public.factures_figees set ref = 'X' $q$, '42501');
select pg_temp.refuse('fondateur : ajouter une copie', $q$ insert into public.factures_figees (invoice_id, ref, contenu) values ('00000000-0000-4000-8000-00000000e003', 'X', '{}') $q$, '42501');
select pg_temp.refuse('fondateur : contenu d''une facture, fonction interne', $q$ select public.facture_contenu('00000000-0000-4000-8000-00000000e001') $q$, '42501');

-- ── PDF : déposé une fois, gardé ─────────────────────────────────────────────
-- Le chemin d'un PDF porte le numéro de sa facture (cheminPdf, src/lib/factureFigee.ts).
create temp table chemins as
  select 'factures/2026/facture-' || ref || '-zzz-a.pdf' as a, 'factures/2026/facture-' || ref || '-zzz-b.pdf' as b from public.invoices where id = '00000000-0000-4000-8000-00000000e001';
insert into storage.objects (bucket_id, name) select 'documents', x from chemins, unnest(array[a, b, 'factures/2026/zzz-avoir.pdf', 'factures/2026/zzz-sans-numero.pdf', 'zzz-autre.pdf']) x;
select pg_temp.refuse('PDF : chemin hors du dossier', $q$ select public.facture_pdf('00000000-0000-4000-8000-00000000e001', 'zzz-autre.pdf') $q$, '22023');
select pg_temp.refuse('PDF : remonter d''un dossier', $q$ select public.facture_pdf('00000000-0000-4000-8000-00000000e001', 'factures/2026/../zzz-autre.pdf') $q$, '22023');
select pg_temp.refuse('PDF : fichier absent', $q$ select public.facture_pdf('00000000-0000-4000-8000-00000000e001', 'factures/2026/absent.pdf') $q$, 'P0002');
select pg_temp.refuse('PDF : fichier d''un autre numéro', $q$ select public.facture_pdf('00000000-0000-4000-8000-00000000e001', 'factures/2026/zzz-sans-numero.pdf') $q$, 'P0002');
insert into r (ok, test) select public.facture_pdf('00000000-0000-4000-8000-00000000e001', a) = a, 'PDF : retenu' from chemins;
insert into r (ok, test) select public.facture_pdf('00000000-0000-4000-8000-00000000e001', b) = a, 'PDF : le premier reste, jamais remplacé' from chemins;
update storage.objects set name = 'factures/2026/change.pdf' where name = (select a from chemins);
set local storage.allow_delete_query = 'true'; -- sinon le stockage refuse toute suppression directe, règle ou pas
delete from storage.objects where name like 'factures/%';
insert into r (ok, test) select count(*) = 4, 'PDF : ni renommé ni supprimé, même par un fondateur' from storage.objects where name like 'factures/2026/%zzz-%';

-- ── Un numéro faux se corrige ────────────────────────────────────────────────
create temp table avant as select id, ref from public.invoices where id::text like '00000000-0000-4000-8000-00000000e00%';
insert into r (ok, test) select public.facture_changer_numero('00000000-0000-4000-8000-00000000e001', ' 2026-127 ') = '2026-127', 'numéro : changé, espaces retirés';
insert into r (ok, test) select f.ref = '2026-127' and g.ref = '2026-127' and g.pdf_path is null and g.anciens->0->>'ref' = v.ref and g.anciens->0->>'pdf_path' = c.a
    and g.anciens->0->>'par' = '00000000-0000-4000-8000-0000000003a1' and g.contenu->'details'->'items'->0->>'label' = 'Reel', 'numéro : la copie suit, l''ancien et son PDF restent notés, le contenu ne bouge pas'
  from public.invoices f join public.factures_figees g on g.invoice_id = f.id join avant v on v.id = f.id, chemins c where f.id = '00000000-0000-4000-8000-00000000e001';
select pg_temp.refuse('numéro : le PDF fabriqué avec l''ancien', format($q$ select public.facture_pdf('00000000-0000-4000-8000-00000000e001', %L) $q$, b), 'P0002') from chemins;
select pg_temp.refuse('numéro : déjà pris', format($q$ select public.facture_changer_numero('00000000-0000-4000-8000-00000000e001', %L) $q$, ref), '23505') from avant where id = '00000000-0000-4000-8000-00000000e002';
select pg_temp.refuse('numéro : mal écrit (' || x || ')', format($q$ select public.facture_changer_numero('00000000-0000-4000-8000-00000000e001', %L) $q$, x), '22023') from unnest(array['', '127', '2026-000', 'D-2026-005', '2026-12', '1999-001']) x;
select pg_temp.refuse('numéro : facture introuvable', $q$ select public.facture_changer_numero('00000000-0000-4000-8000-00000000e0ff', '2026-300') $q$, 'P0002');
insert into public.invoices (id, party, amount, date, status) values ('00000000-0000-4000-8000-00000000e004', 'ZZZ-Suivante', '100', '2027-01-29', 'brouillon');
select pg_temp.refuse('numéro : d''un brouillon', $q$ select public.facture_changer_numero('00000000-0000-4000-8000-00000000e004', '2026-300') $q$, '22023');
select pg_temp.refuse('numéro : après une correction, l''écriture directe', $q$ update public.invoices set ref = '2026-999' where id = '00000000-0000-4000-8000-00000000e001' $q$, '42501');
select pg_temp.refuse('numéro : après une correction, le contenu', $q$ update public.invoices set party = 'Autre' where id = '00000000-0000-4000-8000-00000000e001' $q$, '42501');
insert into r (ok, test) select public.facture_changer_numero('00000000-0000-4000-8000-00000000e003', to_char(now() at time zone 'Europe/Paris', 'YYYY') || '-200') like '%-200' and not exists (select 1 from public.factures_figees where invoice_id = '00000000-0000-4000-8000-00000000e003'), 'numéro : une ancienne facture sans détails aussi';
update public.invoices set status = 'attente' where id = '00000000-0000-4000-8000-00000000e004';
insert into r (ok, test) select ref = to_char(now() at time zone 'Europe/Paris', 'YYYY') || '-201', 'numéro : la suivante repart du plus grand' from public.invoices where id = '00000000-0000-4000-8000-00000000e004';
insert into r (ok, test) select public.facture_changer_numero('00000000-0000-4000-8000-00000000e001', v.ref) = v.ref and public.facture_pdf('00000000-0000-4000-8000-00000000e001', c.a) = c.a, 'numéro : remis comme avant, il retrouve son PDF' from avant v, chemins c where v.id = '00000000-0000-4000-8000-00000000e001';
insert into r (ok, test) select jsonb_array_length(anciens) = 2, 'numéro : les deux changements sont notés' from public.factures_figees where invoice_id = '00000000-0000-4000-8000-00000000e001';
select pg_temp.refuse('numéro : effacer les anciens', $q$ update public.factures_figees set anciens = '[]' where invoice_id = '00000000-0000-4000-8000-00000000e001' $q$, '42501');

-- ── Créée déjà émise (app iPhone 1.0) : le numéro envoyé est ignoré ───────────
create temp table suivant as select y || '-' || lpad((max(substring(ref from '^\d{4}-(\d+)$')::int) + 1)::text, 3, '0') as ref
  from public.invoices, (select to_char(now() at time zone 'Europe/Paris', 'YYYY') as y) a where ref ~ ('^' || y || '-\d+$') group by y;
insert into public.invoices (id, ref, party, amount, date, status) values ('00000000-0000-4000-8000-00000000e005', '2099-777', 'ZZZ-iPhone', '100', '2027-01-29', 'attente');
insert into r (ok, test) select i.ref = s.ref, 'créée émise : le numéro de la base, pas celui de l''app' from public.invoices i, suivant s where i.id = '00000000-0000-4000-8000-00000000e005';
insert into public.invoices (id, ref, party, amount, date, status) values ('00000000-0000-4000-8000-00000000e006', '2099-778', 'ZZZ-iPhone', '100', '2027-01-29', 'annulee');
insert into r (ok, test) select ref is null, 'créée annulée : pas de numéro' from public.invoices where id = '00000000-0000-4000-8000-00000000e006';
reset role;
set local request.jwt.claims = '';
insert into public.invoices (id, ref, party, amount, date, status) values ('00000000-0000-4000-8000-00000000e007', '2024-055', 'ZZZ-Restaurée', '100', '2024-01-29', 'payee');
insert into r (ok, test) select ref = '2024-055', 'restauration sans compte connecté : le numéro est gardé' from public.invoices where id = '00000000-0000-4000-8000-00000000e007';
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003a1","role":"authenticated"}';
set local role authenticated;

-- ── Avoir ───────────────────────────────────────────────────────────────────
select public.facture_avoir('00000000-0000-4000-8000-00000000e001', 'Erreur', 600, 0, 600, '{}');
select public.facture_avoir('00000000-0000-4000-8000-00000000e001', 'Erreur', 600, 0, 600, '{}');
insert into r (ok, test) select count(*) = 1 and bool_and(a.ref ~ '^AV-\d{4}-\d{3}$' and a.invoice_ref = f.ref and f.status = 'annulee'), 'avoir : un seul, numéroté, facture annulée'
  from public.avoirs a join public.invoices f on f.id = a.invoice_id where a.invoice_id = '00000000-0000-4000-8000-00000000e001';
select pg_temp.refuse('facture annulée par un avoir, la réactiver', $q$ update public.invoices set status = 'attente' where id = '00000000-0000-4000-8000-00000000e001' $q$, '42501');
insert into r (ok, test) select public.facture_pdf(id, 'factures/2026/zzz-avoir.pdf') = 'factures/2026/zzz-avoir.pdf', 'avoir : son PDF est retenu' from public.avoirs where invoice_id = '00000000-0000-4000-8000-00000000e001';
select pg_temp.refuse('numéro : facture citée par un avoir', $q$ select public.facture_changer_numero('00000000-0000-4000-8000-00000000e001', '2026-300') $q$, '42501');
update public.invoices set status = 'payee' where id = '00000000-0000-4000-8000-00000000e002';
select pg_temp.refuse('avoir sur une facture payée', $q$ select public.facture_avoir('00000000-0000-4000-8000-00000000e002', '', 600, 0, 600, '{}') $q$, '22023');
reset role;

-- La base elle-même (clé service comprise) ne retouche pas une copie.
select pg_temp.refuse('copie, changer le contenu', $q$ update public.factures_figees set contenu = '{}' where invoice_id = '00000000-0000-4000-8000-00000000e002' $q$, '42501');
select pg_temp.refuse('copie, changer le PDF retenu', $q$ update public.factures_figees set pdf_path = 'x' where invoice_id = '00000000-0000-4000-8000-00000000e001' $q$, '42501');
select pg_temp.refuse('copie, supprimer', $q$ delete from public.factures_figees where invoice_id = '00000000-0000-4000-8000-00000000e002' $q$, '42501');
select pg_temp.refuse('avoir, changer le motif', $q$ update public.avoirs set motif = 'Autre' $q$, '42501');
select pg_temp.refuse('avoir, supprimer', $q$ delete from public.avoirs $q$, '42501');

-- ── Membre, créateur, freelance : rien de tout cela ──────────────────────────
do $$
declare
  qui record;
  n int;
begin
  for qui in select * from (values ('b1', 'membre'), ('c1', 'créateur'), ('f1', 'freelance')) v (u, nom) loop
    perform set_config('request.jwt.claims', format('{"sub":"00000000-0000-4000-8000-0000000003%s","role":"authenticated"}', qui.u), true);
    set local role authenticated;
    select (select count(*) from public.factures_figees) + (select count(*) from public.avoirs) into n;
    insert into r (ok, test) values (n = 0, qui.nom || ' : aucune copie ni avoir visible');
    select count(*) into n from storage.objects where name like 'factures/%';
    insert into r (ok, test) values (n = 0, qui.nom || ' : aucun PDF de facture visible');
    perform pg_temp.refuse(qui.nom || ' : figer', $q$ select public.facture_figer('00000000-0000-4000-8000-00000000e002') $q$, '42501');
    perform pg_temp.refuse(qui.nom || ' : faire un avoir', $q$ select public.facture_avoir('00000000-0000-4000-8000-00000000e002', '', 1, 0, 1, '{}') $q$, '42501');
    perform pg_temp.refuse(qui.nom || ' : changer un numéro', $q$ select public.facture_changer_numero('00000000-0000-4000-8000-00000000e002', '2026-300') $q$, '42501');
    perform pg_temp.refuse(qui.nom || ' : retenir un PDF', $q$ select public.facture_pdf('00000000-0000-4000-8000-00000000e002', 'factures/2026/zzz-b.pdf') $q$, '42501');
    perform pg_temp.refuse(qui.nom || ' : déposer dans factures/', $q$ insert into storage.objects (bucket_id, name) values ('documents', 'factures/2026/zzz-pirate.pdf') $q$, '42501');
    reset role;
  end loop;
end $$;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000003b1","role":"authenticated"}';
set local role authenticated;
insert into r (ok, test) select count(*) = 1, 'membre : les autres documents restent visibles' from storage.objects where name = 'zzz-autre.pdf';
select pg_temp.refuse('membre : glisser un document dans factures/', $q$ update storage.objects set name = 'factures/2026/zzz-glisse.pdf' where name = 'zzz-autre.pdf' $q$, '42501');
reset role;
insert into r (ok, test) select not has_function_privilege('anon', f, 'execute'), 'visiteur : pas de ' || f
  from unnest(array['public.facture_figer(uuid)', 'public.facture_changer_numero(uuid, text)', 'public.facture_pdf(uuid, text)', 'public.facture_contenu(uuid)', 'public.facture_avoir(uuid, text, numeric, numeric, numeric, jsonb)']) f;

select case when ok then 'OK    ' else 'ÉCHEC ' end || test from r order by ok, n;
select format('%s tests factures, %s échec(s)', count(*), count(*) filter (where not ok)) from r;
rollback;
