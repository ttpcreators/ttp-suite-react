-- ============================================================================
-- Tâches : QUI S'EN CHARGE (20 déc. 2026, demande de Marc).
--
-- Chaque tâche a un responsable : un compte de l'agence, une freelance, ou personne
-- (« Libre » : celui qui a le temps la prend d'un clic). On voit aussi qui l'a donnée.
-- Choix de Marc :
--   - par défaut, une nouvelle tâche va à CELUI QUI LA CRÉE (on peut choisir Libre ou
--     quelqu'un d'autre) ; une tâche écrite par le système (formulaire du site, mails
--     automatiques) reste Libre ;
--   - une freelance voit les tâches libres de SES créateurs et toute tâche qu'on lui
--     désigne, même sans créateur ; jamais une tâche qui cite un créateur qu'elle ne
--     suit pas (la désignation est refusée) ;
--   - la personne désignée reçoit une notification sur son téléphone (team-notify lit
--     la file todo_designations, remplie ici par la base).
--
-- Colonnes : todos.assignee (responsable, null = Libre), todos.assigned_by (qui l'a
-- donnée ou prise), todos.assigned_at. La base pose assigned_by elle-même (compte
-- connecté) : l'app ne peut pas le fausser. Un créateur ne touche jamais ces colonnes.
--
-- Relançable. Requête de contrôle à la fin.
-- ============================================================================

-- 1) Colonnes ----------------------------------------------------------------------
-- Ajoutées SANS défaut (les tâches existantes restent Libres), puis le défaut est posé :
-- une tâche créée par un compte connecté lui revient si l'app ne dit rien d'autre.
alter table public.todos add column if not exists assignee uuid references auth.users(id) on delete set null;
alter table public.todos add column if not exists assigned_by uuid references auth.users(id) on delete set null;
alter table public.todos add column if not exists assigned_at timestamptz;
alter table public.todos alter column assignee set default auth.uid();
create index if not exists todos_assignee_idx on public.todos (assignee) where done is not true;
create index if not exists todos_assigned_by_idx on public.todos (assigned_by);

-- 2) File des notifications « on t'a donné une tâche » -------------------------------
-- Remplie par le déclencheur ci-dessous, lue et vidée par team-notify (clé service).
-- Aucun accès depuis l'app.
create table if not exists public.todo_designations (
  id          uuid primary key default gen_random_uuid(),
  todo_id     uuid not null references public.todos(id) on delete cascade,
  assignee    uuid not null,
  actor_id    uuid not null,
  actor_name  text,
  label       text not null,
  created_at  timestamptz not null default now(),
  pushed_at   timestamptz
);
create index if not exists todo_designations_actor_idx on public.todo_designations (actor_id, created_at) where pushed_at is null;
alter table public.todo_designations enable row level security;
revoke all on public.todo_designations from anon, authenticated;
drop policy if exists sans_freelance on public.todo_designations;
create policy sans_freelance on public.todo_designations as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- 3) Garde et traçabilité -------------------------------------------------------------
-- Créateurs cités par une tâche (liste partagée, sinon le créateur principal).
create or replace function public.todo_noms(p_creator text, p_creators text[]) returns text[]
  language sql immutable set search_path = public, pg_temp as $$
  select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}')
    from unnest(case when coalesce(array_length(p_creators, 1), 0) > 0 then p_creators
                     else array[coalesce(p_creator, '')] end) x;
$$;

create or replace function public.todos_responsable() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  v_role text;
  change boolean;
begin
  -- Un créateur (ou tout compte hors agence et freelance) ne choisit pas le responsable.
  if uid is not null and not (public.is_agency() or public.is_freelance()) then
    if tg_op = 'INSERT' then
      new.assignee := null; new.assigned_by := null; new.assigned_at := null;
    else
      new.assignee := old.assignee; new.assigned_by := old.assigned_by; new.assigned_at := old.assigned_at;
    end if;
    return new;
  end if;
  -- Une tâche écrite par un créateur reste la sienne : personne de l'agence n'en est responsable.
  if new.source = 'creator' then
    new.assignee := null; new.assigned_by := null; new.assigned_at := null;
    return new;
  end if;

  change := tg_op = 'INSERT' or new.assignee is distinct from old.assignee;
  if new.assignee is not null and (change
      or new.creator is distinct from old.creator or new.creators is distinct from old.creators) then
    select p.role into v_role from public.profiles p where p.user_id = new.assignee;
    if v_role is null or v_role not in ('agency', 'freelance') then
      raise exception 'responsable_invalide' using errcode = '22023';
    end if;
    -- Une freelance ne reçoit jamais une tâche qui cite un créateur qu'elle ne suit pas.
    if v_role = 'freelance' and exists (
         select 1 from unnest(public.todo_noms(new.creator, new.creators)) n
          where n not in (select fc.creator from public.freelance_createurs fc where fc.user_id = new.assignee)) then
      raise exception 'createur_non_assigne' using errcode = '42501';
    end if;
  end if;

  if change then
    new.assigned_at := now();
    -- Qui l'a donnée (ou prise) : le compte connecté. Sans compte (clé service : connecteur,
    -- tâches automatiques), la valeur écrite est gardée, et vidée si la tâche devient Libre.
    if uid is not null then
      new.assigned_by := uid;
    elsif tg_op = 'UPDATE' and new.assigned_by is not distinct from old.assigned_by then
      new.assigned_by := null;
    end if;
  elsif tg_op = 'UPDATE' then
    new.assigned_by := old.assigned_by;
    new.assigned_at := old.assigned_at;
  end if;
  return new;
end $$;
revoke execute on function public.todos_responsable() from public, anon, authenticated;
drop trigger if exists todos_b_responsable on public.todos;
create trigger todos_b_responsable before insert or update on public.todos
  for each row execute function public.todos_responsable();

-- Notification : une personne désignée par QUELQU'UN D'AUTRE (jamais quand on la prend soi-même).
create or replace function public.todos_designation() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  begin
    if uid is null or new.assignee is null or new.assignee = uid or coalesce(new.done, false) then return new; end if;
    if tg_op = 'UPDATE' and new.assignee is not distinct from old.assignee then return new; end if;
    insert into public.todo_designations (todo_id, assignee, actor_id, actor_name, label)
    values (new.id, new.assignee, uid, public.activity_actor_name(), left(coalesce(new.text, ''), 120));
  exception when others then
    null; -- jamais bloquant
  end;
  return new;
end $$;
revoke execute on function public.todos_designation() from public, anon, authenticated;
drop trigger if exists todos_designation on public.todos;
create trigger todos_designation after insert or update of assignee on public.todos
  for each row execute function public.todos_designation();

-- 4) Qui peut recevoir une tâche (liste du choix « Qui s'en charge ») ------------------
create or replace function public.taches_personnes()
returns table (user_id uuid, nom text, genre text)
  language sql stable security definer set search_path = public, auth as $$
  select p.user_id,
         coalesce(nullif(regexp_replace(btrim(p.display_name), '\.\w*$', ''), ''), initcap(split_part(split_part(u.email::text, '@', 1), '.', 1))),
         case when p.role = 'agency' then 'agence' else 'freelance' end
    from public.profiles p join auth.users u on u.id = p.user_id
   where p.role in ('agency', 'freelance') and public.is_agency()
   order by p.role = 'agency' desc, coalesce(p.agency_role, 'member') = 'founder' desc, 2;
$$;
revoke all on function public.taches_personnes() from public, anon;
grant execute on function public.taches_personnes() to authenticated;

-- 5) Espace freelance ---------------------------------------------------------------
-- Ce qu'elle voit : les tâches de ses créateurs (comme avant), plus celles qu'on lui
-- désigne sans créateur. Jamais une tâche qui cite un créateur qu'elle ne suit pas.
create or replace function public.fl_tache_visible(p_creator text, p_creators text[], p_assignee uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select public.is_freelance()
     and not exists (select 1 from unnest(public.todo_noms(p_creator, p_creators)) n
                      where n not in (select public.fl_createurs()))
     and (coalesce(array_length(public.todo_noms(p_creator, p_creators), 1), 0) > 0 or p_assignee = auth.uid());
$$;
revoke all on function public.fl_tache_visible(text, text[], uuid) from public, anon, authenticated;

create or replace function public.fl_nom(p_user uuid) returns text
  language sql stable security definer set search_path = public as $$
  select coalesce(nullif(regexp_replace(btrim(p.display_name), '\.\w*$', ''), ''), case when p.role = 'freelance' then 'Freelance' else 'L''agence' end)
    from public.profiles p where p.user_id = p_user;
$$;
revoke all on function public.fl_nom(uuid) from public, anon, authenticated;

drop function if exists public.fl_taches(text);
create or replace function public.fl_taches(p_creator text default null)
returns table (id uuid, text text, descr text, due text, creator text, priority text,
               done boolean, created_at timestamptz,
               responsable text, donnee_par text, a_moi boolean, libre boolean, donnee_par_moi boolean)
  language sql stable security definer set search_path = public as $$
  select t.id, t.text, t.descr, t.due, t.creator, t.priority, t.done, t.created_at,
         case when t.assignee is null then null else public.fl_nom(t.assignee) end,
         case when t.assigned_by is null then null else public.fl_nom(t.assigned_by) end,
         t.assignee is not distinct from auth.uid() and t.assignee is not null,
         t.assignee is null and t.source is distinct from 'creator',
         t.assigned_by = auth.uid() and t.assignee is distinct from auth.uid()
    from public.todos t
   where public.fl_tache_visible(t.creator, t.creators, t.assignee)
     and (p_creator is null or t.creator = p_creator)
   order by t.done, t.created_at desc
   limit 500;
$$;

-- Une tâche qu'elle crée lui revient (défaut de la colonne : le compte connecté).
create or replace function public.fl_ajouter_tache(p_creator text, p_text text, p_due text default null) returns uuid
  language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_text text := btrim(coalesce(p_text, ''));
begin
  perform public.fl_verifier(p_creator);
  if length(v_text) = 0 or length(v_text) > 300 then raise exception 'texte_invalide' using errcode = '22023'; end if;
  if p_due is not null and p_due !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'date_invalide' using errcode = '22023'; end if;
  insert into public.todos (text, creator, due, source, visible_createur, assignee)
  values (v_text, p_creator, p_due, 'agency', false, auth.uid()) returning id into v_id;
  perform public.fl_noter('tache', p_creator, v_text, p_due);
  return v_id;
end $$;

-- Cocher : une tâche qu'elle voit (ses créateurs, ou une tâche à elle sans créateur).
create or replace function public.fl_cocher_tache(p_id uuid, p_done boolean) returns void
  language plpgsql security definer set search_path = public as $$
declare v_creator text; v_text text; v_ok boolean;
begin
  select t.creator, t.text, public.fl_tache_visible(t.creator, t.creators, t.assignee)
    into v_creator, v_text, v_ok from public.todos t where t.id = p_id;
  if not coalesce(v_ok, false) then raise exception 'non_autorise' using errcode = '42501'; end if;
  update public.todos set done = coalesce(p_done, false),
         done_at = case when coalesce(p_done, false) then now() else null end
   where id = p_id;
  perform public.fl_noter(case when p_done then 'tache_faite' else 'tache_rouverte' end, v_creator, v_text, null);
end $$;

-- « Je m'en charge » (une tâche Libre de ses créateurs) ou « Je la libère » (la sienne).
create or replace function public.fl_prendre_tache(p_id uuid, p_prendre boolean default true) returns void
  language plpgsql security definer set search_path = public as $$
declare v_creator text; v_text text; v_ok boolean; v_assignee uuid; v_source text;
begin
  select t.creator, t.text, public.fl_tache_visible(t.creator, t.creators, t.assignee), t.assignee, t.source
    into v_creator, v_text, v_ok, v_assignee, v_source from public.todos t where t.id = p_id;
  if not coalesce(v_ok, false) or v_source = 'creator' then raise exception 'non_autorise' using errcode = '42501'; end if;
  if coalesce(p_prendre, true) then
    if v_assignee is not null then raise exception 'deja_prise' using errcode = '22023'; end if;
    update public.todos set assignee = auth.uid() where id = p_id;
  else
    if v_assignee is distinct from auth.uid() then raise exception 'non_autorise' using errcode = '42501'; end if;
    -- Une tâche sans créateur qu'elle libère quitterait son espace : elle la garde.
    if coalesce(array_length(public.todo_noms(v_creator, (select t.creators from public.todos t where t.id = p_id)), 1), 0) = 0 then
      raise exception 'sans_createur' using errcode = '22023';
    end if;
    update public.todos set assignee = null where id = p_id;
  end if;
  perform public.fl_noter(case when coalesce(p_prendre, true) then 'tache_prise' else 'tache_liberee' end, v_creator, v_text, null);
end $$;

do $$
declare f text;
begin
  foreach f in array array['fl_taches(text)', 'fl_ajouter_tache(text, text, text)', 'fl_cocher_tache(uuid, boolean)', 'fl_prendre_tache(uuid, boolean)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 6) Reprise des tâches ouvertes « Prénom : … » (pistes d'Alfred) -----------------------
-- Prénom affiché d'un compte : « Gianni.V » → « Gianni » (le suffixe après le point est retiré).
create or replace function public.prenom_compte(p text) returns text
  language sql immutable set search_path = public, pg_temp as $$
  select btrim(regexp_replace(btrim(coalesce(p, '')), '\.\w*$', ''));
$$;
-- Une tâche ouverte et Libre dont le titre commence par le prénom d'un compte de l'agence
-- suivi de « : » va à ce compte. Les autres tâches existantes restent Libres.
update public.todos t
   set assignee = p.user_id
  from public.profiles p
 where t.assignee is null and t.done is not true and t.source is distinct from 'creator'
   and p.role = 'agency' and nullif(public.prenom_compte(p.display_name), '') is not null
   and lower(t.text) like lower(public.prenom_compte(p.display_name)) || ' :%'
   and (select count(*) from public.profiles q where q.role = 'agency'
          and lower(public.prenom_compte(q.display_name)) = lower(public.prenom_compte(p.display_name))) = 1;

-- Contrôle : colonnes (3) · déclencheurs (2) · fonctions (3)
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'todos'
     and column_name in ('assignee', 'assigned_by', 'assigned_at')) as colonnes,
  (select count(*) from pg_trigger where tgrelid = 'public.todos'::regclass
     and tgname in ('todos_b_responsable', 'todos_designation')) as declencheurs,
  (select count(*) from pg_proc where pronamespace = 'public'::regnamespace
     and proname in ('taches_personnes', 'fl_prendre_tache', 'fl_tache_visible')) as fonctions;
