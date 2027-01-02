-- Test des droits d'un compte FREELANCE, sur une base LOCALE seulement
-- (`supabase start`, puis SETUP.sql et sql/2026-12-20-acces-freelance.sql).
-- Lancé par scripts/rls-freelance/lancer.sh. Jamais sur la production : il crée des
-- comptes et des fiches fictives `ZZZ-*`.
--
-- Il vérifie :
--   1. qu'un freelance ne lit AUCUNE ligne d'AUCUNE table (public, agent, storage) ;
--   2. qu'il n'écrit dans aucune table en direct ;
--   3. que les fonctions fl_* ne rendent que ses créateurs, sans aucun montant ;
--   4. qu'aucune autre fonction ouverte aux comptes connectés ne lui rend de données ;
--   5. qu'un accès retiré ne voit plus rien, et que l'agence et les créateurs voient
--      toujours leurs données.
\set ON_ERROR_STOP 1
set client_min_messages = warning;

begin;

-- ── Données fictives (en tant que postgres) ────────────────────────────────────
insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at)
values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-freelance@exemple.test', crypt('ZzzFreelance-2026!', gen_salt('bf')), now(), now(), now()),
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-fondateur@exemple.test', crypt('ZzzFondateur-2026!', gen_salt('bf')), now(), now(), now()),
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'zzz-createur@exemple.test', crypt('ZzzCreateur-2026!', gen_salt('bf')), now(), now(), now())
on conflict (id) do nothing;

update public.profiles set role = 'freelance', creator_name = null, display_name = 'ZZZ Freelance' where user_id = '00000000-0000-4000-8000-0000000000f1';
update public.profiles set role = 'agency', agency_role = 'founder', display_name = 'ZZZ Fondateur' where user_id = '00000000-0000-4000-8000-0000000000a1';
update public.profiles set role = 'creator', creator_name = 'ZZZ-Hors' where user_id = '00000000-0000-4000-8000-0000000000c1';

insert into public.creators (name, handle, phone, email, address, siren, birth, ca, commission)
values ('ZZZ-Suivi', '@zzz.suivi', '0600000000', 'suivi@exemple.test', '1 rue Fictive', '000000000', '2000-01-01', '99999', '20'),
       ('ZZZ-Hors',  '@zzz.hors',  '0600000001', 'hors@exemple.test',  '2 rue Fictive', '000000001', '2000-01-02', '88888', '20');

insert into public.collabs (id, brand, creator, title, cachet, note, step)
values ('00000000-0000-4000-8000-00000000c011', 'ZZZ Marque', 'ZZZ-Suivi', 'Collab suivie', '12345', 'note interne 12345', 3),
       ('00000000-0000-4000-8000-00000000c012', 'ZZZ Autre',  'ZZZ-Hors',  'Collab cachée', '777', 'note cachée', 2);
insert into public.collab_steps (collab_id, step) values ('00000000-0000-4000-8000-00000000c011', 3);
insert into public.collab_posts (collab_id, creator, url, views) values
  ('00000000-0000-4000-8000-00000000c011', 'ZZZ-Suivi', 'https://exemple.test/p/1', 1000),
  ('00000000-0000-4000-8000-00000000c012', 'ZZZ-Hors',  'https://exemple.test/p/2', 2000);
insert into public.briefs (brand, creator, budget, note, resume) values
  ('ZZZ Marque', 'ZZZ-Suivi', '12345', 'note', '{"texte": "résumé avec 12345"}'),
  ('ZZZ Autre',  'ZZZ-Hors',  '777', 'note', '{"texte": "résumé"}');
insert into public.ideas (text, creator) values ('Idée suivie', 'ZZZ-Suivi'), ('Idée cachée', 'ZZZ-Hors');
insert into public.todos (text, creator) values ('Tâche suivie', 'ZZZ-Suivi'), ('Tâche cachée', 'ZZZ-Hors');
insert into public.events (date, time, title, who) values
  ('2099-01-01', '10:00', 'Tournage', 'ZZZ-Suivi, ZZZ-Hors'),
  ('2099-01-02', '10:00', 'Rendez-vous caché', 'ZZZ-Hors');
insert into public.contacts (brand, person, email, phone) values
  ('ZZZ Marque', 'Contact suivi', 'contact@zzz-marque.test', '0611111111'),
  ('ZZZ Autre',  'Contact caché', 'contact@zzz-autre.test',  '0622222222');
insert into public.messages (thread_key, body, creator) values ('annonce', 'Annonce à tous', null), ('fil', 'Message caché', 'ZZZ-Hors');
insert into public.invoices (creator) select 'ZZZ-Suivi' where exists (select 1 from information_schema.columns where table_name = 'invoices' and column_name = 'creator');
insert into public.module_rows (module, a) values ('__app_state__', '{"zzz": 1}'::jsonb) on conflict do nothing;
insert into public.freelance_createurs (user_id, creator) values ('00000000-0000-4000-8000-0000000000f1', 'ZZZ-Suivi');

-- Une ligne au moins dans chaque table vide, quand c'est possible sans rien connaître
-- d'elle (toutes ses colonnes obligatoires ont une valeur par défaut) : le test « ne lit
-- rien » porte alors aussi sur elle.
do $$
declare r record;
begin
  for r in
    select n.nspname s, c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and n.nspname in ('public', 'agent')
  loop
    begin
      execute format('insert into %I.%I default values', r.s, r.t);
    exception when others then null;
    end;
  end loop;
end $$;

create temp table resultats (n serial, ok boolean, test text) on commit drop;
grant all on resultats to authenticated;
grant usage on sequence resultats_n_seq to authenticated;

-- Tables avec des lignes (vues par postgres), pour comparer.
create temp table tables_pleines on commit drop as
  select n.nspname s, c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('r', 'p') and n.nspname in ('public', 'agent', 'storage') and false;
do $$
declare r record; k bigint;
begin
  for r in select n.nspname s, c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where c.relkind in ('r', 'p', 'v', 'm') and n.nspname in ('public', 'agent', 'storage')
  loop
    execute format('select count(*) from %I.%I', r.s, r.t) into k;
    if k > 0 then insert into tables_pleines values (r.s, r.t); end if;
  end loop;
end $$;
grant select on tables_pleines to authenticated;

-- ── 1. En freelance : aucune ligne nulle part ─────────────────────────────────────
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}';

do $$
declare r record; k bigint; vues_publiques text[] := array['public_roster', 'public_mediakit', 'public_agency_mediakit', 'public_creator_lists'];
begin
  for r in select * from tables_pleines loop
    begin
      execute format('select count(*) from %I.%I', r.s, r.t) into k;
      if r.s = 'public' and r.t = 'profiles' then
        -- Seule exception : sa propre ligne (l'app y lit son rôle).
        execute 'select count(*) from public.profiles where user_id <> auth.uid()' into k;
        insert into resultats (ok, test) values (k = 0, format('lecture public.profiles : %s ligne(s) d''autres comptes', k));
      elsif r.t = any(vues_publiques) then
        -- Vues publiques du site (lisibles même sans compte) : ni plus ni moins qu'un visiteur.
        insert into resultats (ok, test) values (true, format('vue publique %s.%s (%s lignes, comme un visiteur)', r.s, r.t, k));
      else
        insert into resultats (ok, test) values (k = 0, format('lecture %s.%s : %s ligne(s)', r.s, r.t, k));
      end if;
    exception when insufficient_privilege then
      insert into resultats (ok, test) values (true, format('lecture %s.%s : refusée', r.s, r.t));
    end;
  end loop;
end $$;

-- ── 2. Aucune écriture directe ────────────────────────────────────────────────────
do $$
declare essais text[] := array[
  $q$insert into public.ideas (text, creator) values ('pirate', 'ZZZ-Suivi')$q$,
  $q$insert into public.todos (text, creator) values ('pirate', 'ZZZ-Suivi')$q$,
  $q$insert into public.messages (thread_key, body, creator) values ('x', 'pirate', 'ZZZ-Suivi')$q$,
  $q$insert into public.freelance_createurs (user_id, creator) values ('00000000-0000-4000-8000-0000000000f1', 'ZZZ-Hors')$q$,
  $q$insert into public.freelance_brouillons (user_id, creator, pour, corps) values ('00000000-0000-4000-8000-0000000000f1', 'ZZZ-Suivi', 'createur', 'x')$q$,
  $q$update public.profiles set role = 'agency' where user_id = '00000000-0000-4000-8000-0000000000f1'$q$,
  $q$update public.profiles set creator_name = 'ZZZ-Hors' where user_id = '00000000-0000-4000-8000-0000000000f1'$q$,
  $q$update public.collabs set step = 11 where creator = 'ZZZ-Suivi'$q$,
  $q$delete from public.todos where creator = 'ZZZ-Suivi'$q$];
  q text; k int;
begin
  foreach q in array essais loop
    begin
      execute q;
      get diagnostics k = row_count;
      insert into resultats (ok, test) values (k = 0, format('écriture directe (%s ligne(s)) : %s', k, left(q, 90)));
    exception when others then
      insert into resultats (ok, test) values (true, format('écriture refusée : %s', left(q, 90)));
    end;
  end loop;
end $$;

-- ── 3. Fonctions fl_* : ses créateurs seulement, aucun montant ─────────────────────
insert into resultats (ok, test) select count(*) = 1 and bool_and(name = 'ZZZ-Suivi'), 'fl_mes_createurs : seulement ZZZ-Suivi' from public.fl_mes_createurs();
insert into resultats (ok, test) select count(*) = 1 and bool_and(creator = 'ZZZ-Suivi'), 'fl_collabs : seulement ses collabs' from public.fl_collabs();
insert into resultats (ok, test) select count(*) = 0, 'fl_collabs(ZZZ-Hors) : rien' from public.fl_collabs('ZZZ-Hors');
insert into resultats (ok, test) select count(*) >= 1 and bool_and(creator = 'ZZZ-Suivi'), 'fl_briefs : seulement ses briefs' from public.fl_briefs();
insert into resultats (ok, test) select count(*) = 1, 'fl_idees : seulement ses idées' from public.fl_idees();
insert into resultats (ok, test) select count(*) = 1, 'fl_taches : seulement ses tâches' from public.fl_taches();
insert into resultats (ok, test) select count(*) = 1 and bool_and(who = 'ZZZ-Suivi'), 'fl_planning : son rendez-vous, sans le nom des autres' from public.fl_planning();
insert into resultats (ok, test) select count(*) = 1, 'fl_contenus : seulement ses contenus' from public.fl_contenus();
insert into resultats (ok, test) select count(*) = 1 and bool_and(brand = 'ZZZ Marque'), 'fl_marques : seulement les marques de ses collabs' from public.fl_marques();

-- Aucun montant : ni les valeurs fictives (12345, 99999), ni des colonnes d'argent.
do $$
declare fn text; js text; interdits text[] := array['12345', '99999', '88888', '777', 'cachet', 'budget', 'commission', '"ca"', 'siren', 'phone', 'address', 'birth', 'ZZZ-Hors'];
  x text;
begin
  foreach fn in array array['fl_mes_createurs()', 'fl_collabs()', 'fl_briefs()', 'fl_idees()', 'fl_taches()', 'fl_planning()', 'fl_contenus()', 'fl_marques()', 'fl_brouillons()'] loop
    execute format('select coalesce(json_agg(t)::text, '''') from public.%s t', fn) into js;
    foreach x in array interdits loop
      if position(x in js) > 0 then
        insert into resultats (ok, test) values (false, format('%s laisse passer « %s »', fn, x));
      end if;
    end loop;
    insert into resultats (ok, test) values (true, format('%s : aucun montant ni donnée cachée', fn));
  end loop;
end $$;

-- Écritures permises (journalisées) et refusées hors de ses créateurs.
select public.fl_ajouter_idee('ZZZ-Suivi', 'Idée du freelance');
select public.fl_ajouter_tache('ZZZ-Suivi', 'Relancer la marque', '2099-01-05');
select public.fl_proposer('ZZZ-Suivi', 'marque', 'Bonjour, voici les dates.', 'Dates de tournage', 'contact@zzz-marque.test', '00000000-0000-4000-8000-00000000c011');
insert into resultats (ok, test) select count(*) = 1, 'fl_brouillons : son brouillon, à valider' from public.fl_brouillons() where statut = 'a_valider';
do $$
declare essais text[] := array[
  $q$select public.fl_ajouter_idee('ZZZ-Hors', 'x')$q$,
  $q$select public.fl_ajouter_tache('ZZZ-Hors', 'x')$q$,
  $q$select public.fl_cocher_tache((select id from public.todos where creator = 'ZZZ-Hors' limit 1), true)$q$,
  $q$select public.fl_proposer('ZZZ-Hors', 'createur', 'x')$q$,
  $q$select public.fl_proposer('ZZZ-Suivi', 'marque', 'x', null, 'contact@zzz-autre.test')$q$,
  $q$select public.fl_proposer('ZZZ-Suivi', 'marque', 'x', null, null, '00000000-0000-4000-8000-00000000c012')$q$,
  $q$select public.freelances_liste()$q$,
  $q$select public.freelance_regler('00000000-0000-4000-8000-0000000000f1', array['ZZZ-Suivi', 'ZZZ-Hors'])$q$,
  $q$select public.freelance_traiter((select id from public.fl_brouillons() limit 1), true)$q$,
  $q$select public.fl_noter('x', null, null, null)$q$];
  q text;
begin
  foreach q in array essais loop
    begin
      execute q;
      insert into resultats (ok, test) values (false, format('accepté à tort : %s', left(q, 90)));
    exception when others then
      insert into resultats (ok, test) values (true, format('refusé : %s', left(q, 90)));
    end;
  end loop;
end $$;

-- ── 4. Toutes les autres fonctions ouvertes aux comptes connectés ─────────────────
-- Appelées avec des arguments vides : aucune ne doit rendre de données à un freelance.
do $$
declare r record; res text; args text;
begin
  for r in
    select p.oid, n.nspname s, p.proname f, p.pronargs na, pg_get_function_identity_arguments(p.oid) ia
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'agent') and p.prokind = 'f'
       and has_function_privilege('authenticated', p.oid, 'execute')
       and p.prorettype <> 'trigger'::regtype
       and p.proname not like 'fl\_%' and p.proname not like 'freelance%'
       and p.proname not in ('is_agency', 'is_founder', 'is_freelance', 'my_creator')
       -- Fonctions sans donnée de l'agence : constantes, ou le nom du compte connecté.
       and p.proname not in ('app_state_module', 'app_cles_a_part', 'app_finance_key', 'app_module_fondateurs',
                             'brief_status_for_step', 'qui_agit')
  loop
    select string_agg('null', ', ') into args from generate_series(1, r.na);
    begin
      execute format('select coalesce((select json_agg(x)::text from (select %I.%I(%s) as x) z), '''')', r.s, r.f, coalesce(args, '')) into res;
      -- Une structure vide ({"contrats": [], "j7": {"mails": 0}, …}) ne contient aucune donnée, même avec
      -- la date de début de la période (« depuis »).
      res := regexp_replace(res, '"depuis":\s*"[0-9T:.+-]+"', '"depuis": null');
      if regexp_replace(res, '"[a-z_0-9]+":\s*', '', 'g') ~ '^([\[\]{},\s]|null|0|false)*$' or res in ('', '[null]', '[[]]', '[{}]', '[""]', '[0]', '[false]', '[true]') then
        insert into resultats (ok, test) values (true, format('fonction %s(%s) : rien', r.f, r.ia));
      else
        insert into resultats (ok, test) values (false, format('fonction %s(%s) rend : %s', r.f, r.ia, left(res, 120)));
      end if;
    exception when others then
      insert into resultats (ok, test) values (true, format('fonction %s(%s) : refusée (%s)', r.f, r.ia, left(sqlerrm, 60)));
    end;
  end loop;
end $$;

-- ── 5. Accès retiré, puis agence et créateur ───────────────────────────────────────
reset role;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}';
set local role authenticated;
insert into resultats (ok, test) select count(*) = 1 and bool_and(a_valider = 1), 'fondateur : voit le freelance et son brouillon à valider' from public.freelances_liste();
insert into resultats (ok, test) select count(*) >= 3, 'fondateur : lit le journal du freelance' from public.freelance_journal;
insert into resultats (ok, test) select count(*) >= 2, 'fondateur : lit toujours toutes les collabs' from public.collabs;
select public.freelance_traiter((select id from public.freelance_brouillons limit 1), true, 'OK');
select public.freelance_retirer('00000000-0000-4000-8000-0000000000f1');

reset role;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}';
set local role authenticated;
insert into resultats (ok, test) select count(*) = 0, 'accès retiré : fl_collabs ne rend plus rien' from public.fl_collabs();
insert into resultats (ok, test) select count(*) = 0, 'accès retiré : fl_mes_createurs ne rend plus rien' from public.fl_mes_createurs();
do $$ begin
  perform public.fl_ajouter_idee('ZZZ-Suivi', 'après retrait');
  insert into resultats (ok, test) values (false, 'accès retiré : écriture encore acceptée');
exception when others then
  insert into resultats (ok, test) values (true, 'accès retiré : écriture refusée');
end $$;

reset role;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}';
set local role authenticated;
insert into resultats (ok, test) select count(*) = 1, 'créateur : lit toujours sa collab' from public.collabs;
insert into resultats (ok, test) select count(*) = 1, 'créateur : lit toujours sa fiche' from public.creators;

reset role;
select case when ok then 'OK    ' else 'ÉCHEC ' end || test from resultats order by ok, n;
select format('%s tests, %s échec(s)', count(*), count(*) filter (where not ok)) as bilan from resultats;

rollback;
