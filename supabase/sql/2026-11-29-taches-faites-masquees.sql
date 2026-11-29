-- ============================================================================
-- 2026-11-29 · Une tâche de l'agence faite quitte l'espace du créateur au bout de 7 jours
-- Titre Supabase : « Tâches faites masquées »
-- ----------------------------------------------------------------------------
-- Pourquoi (contrôle « ce que voit chaque créateur » du 29/11, règle tache_indiscrete) :
-- environ 150 tâches de l'agence DÉJÀ FAITES restaient lisibles par les créateurs, sans
-- limite de temps, dont certaines avec une adresse, un montant ou un autre créateur. Décision
-- de Marc du 29/11 : une tâche de l'agence faite disparaît de l'espace du créateur 7 jours
-- après avoir été faite.
--
-- Quoi :
--   1) Date « faite le » fiable (colonne todos.done_at, créée le 03/10) : le déclencheur
--      todos_d_fait_le la pose à now() quand une tâche passe à faite sans date (outil du
--      connecteur en repli, modifier_element, ancienne page…), la garde quand elle est
--      donnée (l'app, cocher_tache, les mails : leur heure à eux), et la vide quand la tâche
--      redevient « à faire ». Il passe après todos_a_creators_guard (ordre des noms) : la
--      garde voit l'écriture du créateur telle quelle.
--   2) Règle de lecture todos_read (version du 24/11, 2026-11-24-taches-internes-privees.sql,
--      la plus récente) : pour un créateur, une tâche de l'agence visible n'est plus lue
--      quand elle est faite depuis plus de 7 jours, ou faite sans date (anciennes tâches :
--      elles disparaissent tout de suite). Rien n'est supprimé ni décoché : l'agence voit
--      tout, comme avant, et la case « Visible par le créateur » garde sa valeur.
--      Ses propres tâches (source = 'creator') ne bougent jamais.
--   Suivent d'eux-mêmes, sans changement, parce qu'ils relisent la tâche sous la règle
--   todos_read du créateur : les pièces jointes (documents_obj_creator_own_read) et les
--   repères « nouveau » (activity_events_read). L'app ne compte déjà aucune pastille sur une
--   tâche faite (keepOpen de l'espace créateur).
--   todos_update et todos_delete ne changent pas : une modification passe par la lecture.
--
-- L'app filtre la même chose de son côté dès la fusion (tacheFaiteMasquee,
-- _shared/controleCreateurs.ts), avant et après ce SQL.
-- Contrôle : la requête à la fin. Attendu : true · true · true · N · M · K (N = tâches faites
-- encore visibles, M = tâches faites masquées, K = parmi elles, faites sans date).
-- Relançable sans risque (create or replace, drop puis create). Aucune donnée réécrite.
-- Replié dans SETUP.sql (règle todos_read et déclencheur) ; la vague du 27/11 n'y est
-- toujours pas, donc SETUP.sql ne se relance toujours pas. Après ce SQL, ne plus relancer
-- 2026-11-24-taches-internes-privees.sql ni 2026-10-21-taches-plusieurs-createurs.sql
-- (déjà marqués « NE PLUS RELANCER ») : ils remettraient l'ancienne todos_read sans erreur.
-- ============================================================================

-- 1) Date « faite le » ---------------------------------------------------------------
create or replace function public.todos_fait_le() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if new.done is true then
    if tg_op = 'INSERT' then
      new.done_at := coalesce(new.done_at, now());
    elsif old.done is not true then
      -- Passe à faite : la date envoyée, sinon maintenant (jamais une date d'avant).
      if new.done_at is null or new.done_at is not distinct from old.done_at then
        new.done_at := now();
      end if;
    elsif new.done_at is null then
      new.done_at := coalesce(old.done_at, now());
    end if;
  elsif tg_op = 'UPDATE' and old.done is true and new.done_at is not distinct from old.done_at then
    new.done_at := null;
  end if;
  return new;
end $$;
revoke execute on function public.todos_fait_le() from public, anon, authenticated;
drop trigger if exists todos_d_fait_le on public.todos;
create trigger todos_d_fait_le before insert or update on public.todos
  for each row execute function public.todos_fait_le();

-- 2) Lecture côté créateur ---------------------------------------------------------------
drop policy if exists todos_read on public.todos;
create policy todos_read on public.todos for select to authenticated
  using (public.is_agency() or (
    (creator = public.my_creator() or public.my_creator() = any(creators))
    and (source is distinct from 'agency'
         or (visible_createur and (done is not true or done_at > now() - interval '7 days')))));

-- Contrôle (une ligne). Attendu : true · true · true · N · M · K
select
  exists (select 1 from pg_trigger where tgname = 'todos_d_fait_le' and not tgisinternal) as declencheur,
  (select qual like '%done_at%' and qual like '%visible_createur%' from pg_policies
    where schemaname = 'public' and tablename = 'todos' and policyname = 'todos_read') as lecture_ok,
  (select qual not like '%done_at%' from pg_policies
    where schemaname = 'public' and tablename = 'todos' and policyname = 'todos_delete') as suppression_inchangee,
  (select count(*) from public.todos
    where source = 'agency' and visible_createur and done is true and done_at > now() - interval '7 days') as faites_visibles,
  (select count(*) from public.todos
    where source = 'agency' and visible_createur and done is true
      and (done_at is null or done_at <= now() - interval '7 days')) as faites_masquees,
  (select count(*) from public.todos
    where source = 'agency' and visible_createur and done is true and done_at is null) as faites_sans_date;
