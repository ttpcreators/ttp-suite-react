-- ============================================================================
-- 2026-12-18 · Idées et Planning reliés à Alfred et Gianni.
-- Demande de Marc : une idée de contenu dite par un créateur (WhatsApp, mail, DM, espace
-- créateur) arrive seule dans Idées, et ses dates arrivent dans le Planning.
--   1. ideas.origine  : d'où vient l'idée (whatsapp, mail, dm, espace, appel, agence) ;
--   2. ideas.echeance : sa date (AAAA-MM-JJ), posée quand elle passe « En cours » ;
--   3. ideas.collab_id : la collab qu'elle sert (même garde que todos, events, briefs) ;
--   4. events.idea_id : un rendez-vous ou une deadline du Planning relié à une idée ;
--   5. le déclencheur ideas_activity prévient aussi quand le statut ou la date change.
-- Sans risque à relancer. L'app et le connecteur marchent avant comme après ce SQL.
-- ============================================================================

alter table public.ideas add column if not exists origine  text;
alter table public.ideas add column if not exists echeance text;
alter table public.ideas add column if not exists collab_id uuid references public.collabs(id) on delete set null;
alter table public.events add column if not exists idea_id uuid references public.ideas(id) on delete set null;

do $$ begin
  alter table public.ideas add constraint ideas_origine_check
    check (origine is null or origine in ('whatsapp', 'mail', 'dm', 'espace', 'appel', 'agence'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.ideas add constraint ideas_echeance_check
    check (echeance is null or echeance ~ '^\d{4}-\d{2}-\d{2}$');
exception when duplicate_object then null; end $$;

create index if not exists ideas_collab_idx on public.ideas (collab_id);
create index if not exists events_idea_idx  on public.events (idea_id);

-- Hors agence, collab_id d'une idée = vide ou une collab du créateur connecté.
drop trigger if exists ideas_collab_link_guard on public.ideas;
create trigger ideas_collab_link_guard before insert or update of collab_id on public.ideas
  for each row execute function public.collab_link_guard();

-- Hors agence, idea_id d'un rendez-vous = vide ou une idée du créateur connecté.
create or replace function public.idea_link_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.idea_id is null or auth.uid() is null or public.is_agency() then return new; end if;
  if tg_op = 'UPDATE' and new.idea_id is not distinct from old.idea_id then return new; end if;
  if not exists (select 1 from public.ideas i where i.id = new.idea_id and i.creator = public.my_creator()) then
    raise exception 'idea_id interdit' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists events_idea_link_guard on public.events;
create trigger events_idea_link_guard before insert or update of idea_id on public.events
  for each row execute function public.idea_link_guard();

-- Idées : nouvelle, texte, sous-tâche, et désormais statut et date.
create or replace function public.ideas_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor text; who text; j jsonb; o jsonb; nm text; sub text; title text; cible text;
begin
  begin
    actor := public.activity_actor();
    if actor is null then return new; end if;
    who := public.activity_actor_name();
    j := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    nm := btrim(coalesce(j->>'creator', ''));
    if nm = '' then return new; end if;
    if actor = 'creator' then nm := public.my_creator(); end if;
    title := left(coalesce(j->>'text', ''), 120);
    cible := case when actor = 'agency' then 'creator' else 'agency' end;
    if tg_op = 'INSERT' then
      perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'new', who, title);
    else
      if (j->>'text') is distinct from (o->>'text') and title <> '' then
        perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'text', who, title);
      end if;
      if (j->>'status') is distinct from (o->>'status') and coalesce(j->>'status', '') <> '' then
        perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'status', who, j->>'status');
      end if;
      if (j->>'echeance') is distinct from (o->>'echeance') and coalesce(j->>'echeance', '') <> '' then
        perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'update', who, j->>'echeance');
      end if;
      sub := public.activity_new_subtask(o->'subtasks', j->'subtasks');
      if sub is not null then
        perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'subtask', who, sub);
      end if;
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;
drop trigger if exists ideas_activity on public.ideas;
create trigger ideas_activity after insert or update on public.ideas
  for each row execute function public.ideas_activity();

-- Contrôle : les quatre colonnes existent (4) ; les deux gardes sont posées (2).
select (select count(*) from information_schema.columns
         where table_schema = 'public'
           and ((table_name = 'ideas' and column_name in ('origine', 'echeance', 'collab_id'))
             or (table_name = 'events' and column_name = 'idea_id'))) as colonnes,
       (select count(*) from pg_trigger
         where tgname in ('ideas_collab_link_guard', 'events_idea_link_guard') and not tgisinternal) as gardes;
