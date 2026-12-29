-- ============================================================================
-- 2026-12-29 · Freelances : cocher une tâche de l'agence, garder ses tâches internes, liens courts
-- Titre Supabase : « Tâches freelance »
-- ----------------------------------------------------------------------------
-- Pourquoi : les gardes du 27 et du 28/11 prennent tout compte hors agence pour un créateur.
-- Depuis l'accès freelance (20/12) :
--   - un freelance qui coche une tâche de l'agence est refusé (« Tâche suivie par ton agence ») ;
--   - la tâche interne qu'il ajoute passe « du créateur » : le créateur la lit dans son espace,
--     et elle n'est à personne. Pareil pour l'origine d'une idée, une fois le SQL du 28/11 passé.
-- Vu le 29/12 sur une base locale, en remettant SETUP.sql à jour (scripts/rls-freelance).
--
-- Quoi :
--   1) todos_creators_guard et 2) source_createur_guard laissent passer un freelance. Il n'écrit
--      jamais dans les tables (règle sans_freelance), seulement par les fonctions fl_*, qui
--      vérifient ses créateurs et posent l'origine. Le reste est la copie exacte de
--      2026-11-28-gardes-origine-createur.sql : rien ne change pour un créateur, l'agence ou le
--      serveur.
--   3) Reprise : ce qu'un freelance a déjà ajouté redevient à l'agence.
--   4) La règle sans_freelance sur liens_courts, oubliée dans 2026-12-29-liens-courts.sql (vu en
--      ligne le 29/12, lecture seule). Rien n'était ouvert : ses deux règles écartent un freelance.
--
-- ORDRE : après 2026-11-28-gardes-origine-createur.sql, qui remet ces gardes sans la nouvelle
-- condition. Si on le relance un jour, relancer ce fichier juste après. L'app marche avant et après.
-- Contrôle : la requête à la fin. Attendu : true · true · 0 · false · false · 1
-- Relançable sans risque. Déjà replié dans SETUP.sql.
-- ============================================================================

-- 1) Garde des tâches -------------------------------------------------------------------------
create or replace function public.todos_creators_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  -- Blancs du début et de la fin : les mêmes que String.trim() de l'app (espace insécable
  -- comprise). Sinon un point ajouté par l'app ne « commencerait » plus par l'ancien texte.
  rogne constant text := '^[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$';
  ancien text;
  nouveau text;
  lignes_a text[];
  lignes_n text[];
  ajout text[] := '{}';
  ligne text;
  k int := 0;
  i int;
begin
  -- Tâche de l'étape d'une collab, créée par la base (collabs_step_task) : elle reste à
  -- l'agence telle quelle, même si l'étape a changé dans la session d'un créateur.
  if pg_trigger_depth() > 1 and coalesce(current_setting('ttp.auto_step', true), '') = '1' then
    return new;
  end if;
  if auth.uid() is not null and not public.is_agency() then
    -- Un freelance n'écrit que par les fonctions fl_*, qui vérifient ses créateurs et posent
    -- l'origine : ce qu'il ajoute reste à l'agence (sql/2026-12-29-taches-freelance).
    if public.is_freelance() then return new; end if;
    if tg_op = 'INSERT' then
      new.creators := case when nullif(btrim(new.creator), '') is null then '{}'::text[]
                           else array[btrim(new.creator)] end;
      -- Une tâche écrite par un créateur est toujours la sienne (ni « agence », ni « Alfred »).
      new.source := 'creator';
    else
      -- Tâche de l'agence : le créateur lit tout, mais ne change ni ce qu'elle dit ni pour
      -- qui elle est ; si elle est seulement suivie par l'agence, il ne la termine pas non
      -- plus. Un refus plutôt qu'un retour silencieux : sinon l'app afficherait « Fait ✓ »
      -- pour rien. L'app ne propose pas ces actions : ce refus est un filet.
      if old.source is not distinct from 'agency' then
        if new.text is distinct from old.text
           or new.descr is distinct from old.descr
           or new.due is distinct from old.due
           or new.priority is distinct from old.priority
           or new.tag is distinct from old.tag
           or new.visible_createur is distinct from old.visible_createur
           or new.pour_createur is distinct from old.pour_createur
           or new.collab_id is distinct from old.collab_id
           or new.id is distinct from old.id
           or new.created_at is distinct from old.created_at
           or (not coalesce(old.pour_createur, false) and (
                 new.status is distinct from old.status
                 or new.done is distinct from old.done
                 or new.done_at is distinct from old.done_at
                 or new.done_by is distinct from old.done_by
                 or new.subtasks is distinct from old.subtasks
                 or new.attachments is distinct from old.attachments)) then
          raise exception 'Tâche suivie par ton agence' using errcode = '42501';
        end if;
        -- « Où j'en suis » : un point s'ajoute à la suite, rien ne s'efface.
        ancien  := regexp_replace(coalesce(old.progress, ''), rogne, '', 'g');
        nouveau := regexp_replace(coalesce(new.progress, ''), rogne, '', 'g');
        if left(nouveau, length(ancien)) is distinct from ancien then
          -- La page du créateur partait d'une copie ancienne (un point de l'agence ou
          -- d'Alfred est arrivé depuis son chargement) : les lignes qu'elle ajoute vont à la
          -- suite du texte enregistré. Rien de neuf, ou une ligne enregistrée qui revient
          -- plus loin (il efface ou réécrit un point) : refus.
          lignes_a := string_to_array(ancien, E'\n');
          lignes_n := string_to_array(nouveau, E'\n');
          while k < least(cardinality(lignes_a), cardinality(lignes_n))
                and regexp_replace(lignes_a[k + 1], rogne, '', 'g') = regexp_replace(lignes_n[k + 1], rogne, '', 'g') loop
            k := k + 1;
          end loop;
          for i in k + 1 .. cardinality(lignes_n) loop
            ligne := regexp_replace(lignes_n[i], rogne, '', 'g');
            continue when ligne = '';
            if exists (select 1 from unnest(lignes_a[k + 1:]) x where regexp_replace(x, rogne, '', 'g') = ligne) then
              raise exception 'Tâche suivie par ton agence' using errcode = '42501';
            end if;
            ajout := ajout || ligne;
          end loop;
          if cardinality(ajout) = 0 then
            raise exception 'Tâche suivie par ton agence' using errcode = '42501';
          end if;
          new.progress := ancien || E'\n' || array_to_string(ajout, E'\n');
        end if;
        -- L'ordre de la To-do de l'agence reste le sien.
        new.sort_order := old.sort_order;
      end if;
      new.creator  := old.creator;
      new.creators := old.creators;
      new.source   := old.source;
    end if;
    -- « Fait par » : le nom du compte connecté, jamais un texte choisi par l'appelant.
    if new.done_by is not null
       and (tg_op = 'INSERT' or new.done_by is distinct from old.done_by) then
      new.done_by := coalesce(
        (select coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.creator_name), ''))
           from public.profiles p where p.user_id = auth.uid()),
        'Créateur');
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.todos_creators_guard() from public, anon, authenticated;

-- 2) Origine des idées, cadeaux et rendez-vous ------------------------------------------------
create or replace function public.source_createur_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_agency() then
    -- Un freelance n'écrit que par les fonctions fl_*, qui vérifient ses créateurs et posent
    -- l'origine : ce qu'il ajoute reste à l'agence (sql/2026-12-29-taches-freelance).
    if public.is_freelance() then return new; end if;
    if tg_op = 'INSERT' then
      new.source := 'creator';
    else
      new.source := old.source;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.source_createur_guard() from public, anon, authenticated;

-- 3) Reprise : la tâche (ou l'idée) et sa ligne du journal des freelances sont écrites ensemble,
-- à la même date exacte. La tâche redevient interne et Libre.
update public.todos t set source = 'agency'
  from public.freelance_journal j
 where j.action = 'tache' and j.creator = t.creator and j.created_at = t.created_at
   and t.source = 'creator';
update public.ideas i set source = 'agency'
  from public.freelance_journal j
 where j.action = 'idee' and j.creator = i.creator and j.created_at = i.created_at
   and i.source = 'creator';

-- 4) Liens courts : la règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) -------
drop policy if exists sans_freelance on public.liens_courts;
create policy sans_freelance on public.liens_courts as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Contrôle (une ligne). Attendu : true · true · 0 · false · false · 1
select
  position('is_freelance()' in pg_get_functiondef('public.todos_creators_guard'::regproc)) > 0
    and position('new.collab_id is distinct from old.collab_id' in pg_get_functiondef('public.todos_creators_guard'::regproc)) > 0 as taches,
  position('is_freelance()' in pg_get_functiondef('public.source_createur_guard'::regproc)) > 0 as origine,
  (select count(*) from public.todos t join public.freelance_journal j
     on j.action = 'tache' and j.creator = t.creator and j.created_at = t.created_at
    where t.source = 'creator') as taches_a_reprendre,
  has_function_privilege('authenticated', 'public.todos_creators_guard()', 'execute') as taches_appelable,
  has_function_privilege('authenticated', 'public.source_createur_guard()', 'execute') as origine_appelable,
  (select count(*) from pg_policies
    where schemaname = 'public' and tablename = 'liens_courts' and policyname = 'sans_freelance') as liens_courts;
