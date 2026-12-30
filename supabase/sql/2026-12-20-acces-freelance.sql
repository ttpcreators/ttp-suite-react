-- ============================================================================
-- Accès FREELANCE (20 déc. 2026) : talent managers externes qui suivent certains
-- créateurs de l'agence. Choix de Marc :
--   - il voit SEULEMENT les créateurs qu'on lui assigne ;
--   - AUCUN montant (ni cachet, ni budget, ni CA, ni commission, ni factures, compta,
--     tarifs, stratégie) ;
--   - il n'envoie rien : il écrit des brouillons, validés par un fondateur ;
--   - il voit les marques des collabs de ses créateurs, pas la prospection, pas Alfred,
--     pas le connecteur Claude.
--
-- Principe de sécurité : un compte freelance (profiles.role = 'freelance') n'a AUCUN
-- accès direct aux tables. is_agency() est faux pour lui, my_creator() est nul (la
-- contrainte ci-dessous l'impose), et une politique RESTRICTIVE « sans_freelance »
-- posée sur chaque table lui ferme tout, même les branches larges qui existent
-- (annonces `creator is null`…). Il lit et écrit UNIQUEMENT par les fonctions fl_*,
-- qui vérifient l'assignation et ne renvoient que des colonnes sans argent. Chaque
-- écriture est notée dans freelance_journal.
--
-- Relançable. Requête de contrôle à la fin.
-- ============================================================================

-- 1) Rôle -----------------------------------------------------------------------
-- Un freelance n'est jamais rattaché à un créateur par son profil (sinon my_creator()
-- lui ouvrirait l'espace de ce créateur, gains compris).
alter table public.profiles drop constraint if exists profiles_freelance_sans_createur;
alter table public.profiles add constraint profiles_freelance_sans_createur
  check (role not in ('freelance', 'freelance_retire') or creator_name is null);

create or replace function public.is_freelance() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'freelance');
$$;
revoke all on function public.is_freelance() from public, anon;
grant execute on function public.is_freelance() to authenticated;

-- 2) Tables ----------------------------------------------------------------------
-- Ses créateurs (lien par le nom, comme le reste de l'app).
create table if not exists public.freelance_createurs (
  user_id uuid not null references auth.users(id) on delete cascade,
  creator text not null,
  ajoute_par uuid,
  created_at timestamptz not null default now(),
  primary key (user_id, creator)
);
alter table public.freelance_createurs enable row level security;
drop policy if exists freelance_createurs_fondateurs on public.freelance_createurs;
create policy freelance_createurs_fondateurs on public.freelance_createurs for select to authenticated
  using (public.is_founder());

-- Journal : ce que fait chaque freelance (et ce que les fondateurs règlent pour lui).
create table if not exists public.freelance_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  par uuid,
  action text not null,
  creator text,
  cible text,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists freelance_journal_user_idx on public.freelance_journal (user_id, created_at desc);
alter table public.freelance_journal enable row level security;
drop policy if exists freelance_journal_fondateurs on public.freelance_journal;
create policy freelance_journal_fondateurs on public.freelance_journal for select to authenticated
  using (public.is_founder());

-- Brouillons : un message pour un créateur ou un mail pour une marque, à valider.
create table if not exists public.freelance_brouillons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  creator text not null,
  pour text not null check (pour in ('createur', 'marque')),
  collab_id uuid,
  destinataire text check (destinataire is null or length(destinataire) <= 200),
  objet text check (objet is null or length(objet) <= 200),
  corps text not null check (length(corps) between 1 and 5000),
  statut text not null default 'a_valider' check (statut in ('a_valider', 'valide', 'refuse')),
  note text check (note is null or length(note) <= 500),
  traite_par uuid,
  traite_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists freelance_brouillons_statut_idx on public.freelance_brouillons (statut, created_at desc);
alter table public.freelance_brouillons enable row level security;
drop policy if exists freelance_brouillons_fondateurs on public.freelance_brouillons;
create policy freelance_brouillons_fondateurs on public.freelance_brouillons for select to authenticated
  using (public.is_founder());

-- Lecture seule pour les comptes connectés (la RLS garde les fondateurs) ; les écritures
-- passent par les fonctions ci-dessous. Rien pour les visiteurs.
revoke all on public.freelance_createurs, public.freelance_journal, public.freelance_brouillons from anon, authenticated;
grant select on public.freelance_createurs, public.freelance_journal, public.freelance_brouillons to authenticated;

-- 3) Fermeture : une politique restrictive sur CHAQUE table protégée ---------------
-- Une politique restrictive s'ajoute en « ET » aux autres : quoi que disent les
-- politiques existantes, un freelance ne lit ni n'écrit aucune ligne en direct.
-- `(select …)` : évalué une fois par requête, pas à chaque ligne.
-- ⚠️ Une NOUVELLE table doit recevoir la même politique : relancer ce bloc
-- (SETUP.sql le relance à la fin) ; le test local `scripts/test-rls-freelance.sh`
-- échoue sinon.
do $$
declare r record;
begin
  for r in
    select n.nspname as s, c.relname as t
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and c.relrowsecurity
       and n.nspname in ('public', 'agent')
       and not (n.nspname = 'public' and c.relname = 'profiles')
  loop
    execute format('drop policy if exists sans_freelance on %I.%I', r.s, r.t);
    execute format(
      'create policy sans_freelance on %I.%I as restrictive for all to authenticated '
      || 'using (not (select public.is_freelance())) with check (not (select public.is_freelance()))',
      r.s, r.t);
  end loop;
end $$;

-- Seule exception : sa PROPRE ligne de profil, en lecture (l'app y lit son rôle pour ouvrir
-- l'espace freelance). Jamais en écriture : il ne peut pas changer son rôle.
drop policy if exists sans_freelance on public.profiles;
drop policy if exists sans_freelance_lecture on public.profiles;
drop policy if exists sans_freelance_ajout on public.profiles;
drop policy if exists sans_freelance_modif on public.profiles;
drop policy if exists sans_freelance_retrait on public.profiles;
create policy sans_freelance_lecture on public.profiles as restrictive for select to authenticated
  using (not (select public.is_freelance()) or user_id = auth.uid());
create policy sans_freelance_ajout on public.profiles as restrictive for insert to authenticated
  with check (not (select public.is_freelance()));
create policy sans_freelance_modif on public.profiles as restrictive for update to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
create policy sans_freelance_retrait on public.profiles as restrictive for delete to authenticated
  using (not (select public.is_freelance()));

drop policy if exists sans_freelance on storage.objects;
create policy sans_freelance on storage.objects as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- 4) Lecture freelance (colonnes sans argent, seulement ses créateurs) ------------
create or replace function public.fl_createurs() returns setof text
  language sql stable security definer set search_path = public as $$
  select fc.creator from public.freelance_createurs fc
   where fc.user_id = auth.uid() and public.is_freelance();
$$;

create or replace function public.fl_mes_createurs()
returns table (name text, handle text, niche text, platform text, followers text,
               photo_url text, instagram text, tiktok text, status text, lang text)
  language sql stable security definer set search_path = public as $$
  select c.name, c.handle, c.niche, c.platform, c.followers,
         c.photo_url, c.instagram, c.tiktok, c.status, c.lang
    from public.creators c
   where c.name in (select public.fl_createurs())
   order by c.sort_order, c.name;
$$;

-- Collabs : sans cachet ni note interne.
create or replace function public.fl_collabs(p_creator text default null)
returns table (id uuid, brand text, creator text, contact text, title text, deliverables text,
               step int, status text, brief_id uuid, created_at timestamptz, updated_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select c.id, c.brand, c.creator, c.contact, c.title, c.deliverables,
         c.step, c.status, c.brief_id, c.created_at, c.updated_at
    from public.collabs c
   where c.creator in (select public.fl_createurs())
     and (p_creator is null or c.creator = p_creator)
   order by c.updated_at desc nulls last
   limit 500;
$$;

-- Briefs : sans budget, sans note interne, sans résumé (il peut citer le budget).
create or replace function public.fl_briefs(p_creator text default null)
returns table (id uuid, brand text, creator text, deliverables text, due text, status text,
               consignes text, objectif text, validated boolean, concept text,
               concept_status text, created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select b.id, b.brand, b.creator, b.deliverables, b.due, b.status,
         b.consignes, b.objectif, b.validated, b.concept,
         b.concept_status, b.created_at
    from public.briefs b
   where b.creator in (select public.fl_createurs())
     and (p_creator is null or b.creator = p_creator)
   order by b.created_at desc
   limit 500;
$$;

create or replace function public.fl_idees(p_creator text default null)
returns table (id uuid, text text, creator text, status text, echeance text, created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select i.id, i.text, i.creator, i.status, i.echeance::text, i.created_at
    from public.ideas i
   where i.creator in (select public.fl_createurs())
     and (p_creator is null or i.creator = p_creator)
   order by i.created_at desc
   limit 500;
$$;

-- Relancée après sql/2026-12-20-taches-responsable.sql : relancer celle-ci ensuite (fl_taches y gagne le responsable).
drop function if exists public.fl_taches(text);
create or replace function public.fl_taches(p_creator text default null)
returns table (id uuid, text text, descr text, due text, creator text, priority text,
               done boolean, created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select t.id, t.text, t.descr, t.due, t.creator, t.priority, t.done, t.created_at
    from public.todos t
   where t.creator in (select public.fl_createurs())
     and (p_creator is null or t.creator = p_creator)
   order by t.done, t.created_at desc
   limit 500;
$$;

-- Planning : rendez-vous où apparaît un de ses créateurs ; « who » ne garde que les siens
-- (jamais le nom d'un créateur qu'il ne suit pas).
create or replace function public.fl_planning(p_depuis text default null)
returns table (id uuid, date text, "time" text, title text, type text, who text)
  language sql stable security definer set search_path = public as $$
  select e.id, e.date, e.time, e.title, e.type,
         (select string_agg(w, ', ') from unnest(string_to_array(coalesce(e.who, ''), ', ')) w
           where w in (select public.fl_createurs()))
    from public.events e
   where coalesce(e.deleted, false) = false
     and exists (select 1 from unnest(string_to_array(coalesce(e.who, ''), ', ')) w
                  where w in (select public.fl_createurs()))
     and (p_depuis is null or e.date >= p_depuis)
   order by e.date, e.time
   limit 500;
$$;

-- Contenus publiés des collabs (vues, likes… : pas d'argent).
create or replace function public.fl_contenus(p_creator text default null)
returns table (id uuid, collab_id uuid, creator text, url text, platform text, views bigint,
               likes bigint, comments bigint, shares bigint, saves bigint, stats_at timestamptz,
               created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select p.id, p.collab_id, p.creator, p.url, p.platform, p.views,
         p.likes, p.comments, p.shares, p.saves, p.stats_at, p.created_at
    from public.collab_posts p
   where p.creator in (select public.fl_createurs())
     and (p_creator is null or p.creator = p_creator)
   order by p.created_at desc
   limit 500;
$$;

-- Marques : seulement celles des collabs de ses créateurs, avec le contact (sans téléphone).
create or replace function public.fl_marques()
returns table (brand text, person text, role text, email text)
  language sql stable security definer set search_path = public as $$
  select distinct on (lower(k.brand), lower(coalesce(k.email, '')))
         k.brand, k.person, k.role, k.email
    from public.contacts k
   where lower(btrim(k.brand)) in (
           select lower(btrim(c.brand)) from public.collabs c
            where c.creator in (select public.fl_createurs()))
   order by lower(k.brand), lower(coalesce(k.email, ''))
   limit 500;
$$;

create or replace function public.fl_brouillons()
returns table (id uuid, creator text, pour text, collab_id uuid, destinataire text, objet text,
               corps text, statut text, note text, traite_at timestamptz, created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select b.id, b.creator, b.pour, b.collab_id, b.destinataire, b.objet,
         b.corps, b.statut, b.note, b.traite_at, b.created_at
    from public.freelance_brouillons b
   where b.user_id = auth.uid() and public.is_freelance()
   order by b.created_at desc
   limit 200;
$$;

-- 5) Écriture freelance (toujours journalisée) ------------------------------------
create or replace function public.fl_noter(p_action text, p_creator text, p_cible text, p_detail text)
returns void language sql security definer set search_path = public as $$
  insert into public.freelance_journal (user_id, par, action, creator, cible, detail)
  values (auth.uid(), auth.uid(), p_action, p_creator, left(p_cible, 200), left(p_detail, 500));
$$;
revoke all on function public.fl_noter(text, text, text, text) from public, anon, authenticated;

create or replace function public.fl_verifier(p_creator text) returns void
  language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_freelance() then raise exception 'non_autorise' using errcode = '42501'; end if;
  if p_creator is null or p_creator not in (select public.fl_createurs()) then
    raise exception 'createur_non_assigne' using errcode = '42501';
  end if;
end $$;
revoke all on function public.fl_verifier(text) from public, anon, authenticated;

-- Ouverture de l'espace : une ligne de journal toutes les 6 heures au plus.
create or replace function public.fl_bonjour() returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.is_freelance() then return; end if;
  if not exists (select 1 from public.freelance_journal j
                  where j.user_id = auth.uid() and j.action = 'connexion'
                    and j.created_at > now() - interval '6 hours') then
    perform public.fl_noter('connexion', null, null, null);
  end if;
end $$;

create or replace function public.fl_ajouter_idee(p_creator text, p_text text) returns uuid
  language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_text text := btrim(coalesce(p_text, ''));
begin
  perform public.fl_verifier(p_creator);
  if length(v_text) = 0 or length(v_text) > 500 then raise exception 'texte_invalide' using errcode = '22023'; end if;
  insert into public.ideas (text, creator, source) values (v_text, p_creator, 'agency') returning id into v_id;
  perform public.fl_noter('idee', p_creator, v_text, null);
  return v_id;
end $$;

-- Tâche interne de l'agence (non visible par le créateur, comme un rappel d'équipe).
create or replace function public.fl_ajouter_tache(p_creator text, p_text text, p_due text default null) returns uuid
  language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_text text := btrim(coalesce(p_text, ''));
begin
  perform public.fl_verifier(p_creator);
  if length(v_text) = 0 or length(v_text) > 300 then raise exception 'texte_invalide' using errcode = '22023'; end if;
  if p_due is not null and p_due !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'date_invalide' using errcode = '22023'; end if;
  insert into public.todos (text, creator, due, source, visible_createur)
  values (v_text, p_creator, p_due, 'agency', false) returning id into v_id;
  perform public.fl_noter('tache', p_creator, v_text, p_due);
  return v_id;
end $$;

create or replace function public.fl_cocher_tache(p_id uuid, p_done boolean) returns void
  language plpgsql security definer set search_path = public as $$
declare v_creator text; v_text text;
begin
  select t.creator, t.text into v_creator, v_text from public.todos t where t.id = p_id;
  perform public.fl_verifier(v_creator);
  update public.todos set done = coalesce(p_done, false),
         done_at = case when coalesce(p_done, false) then now() else null end
   where id = p_id;
  perform public.fl_noter(case when p_done then 'tache_faite' else 'tache_rouverte' end, v_creator, v_text, null);
end $$;

-- Brouillon : rien ne part. Un fondateur le valide dans Réglages › Freelances.
create or replace function public.fl_proposer(p_creator text, p_pour text, p_corps text,
  p_objet text default null, p_destinataire text default null, p_collab uuid default null) returns uuid
  language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.fl_verifier(p_creator);
  if p_pour not in ('createur', 'marque') then raise exception 'type_invalide' using errcode = '22023'; end if;
  if p_collab is not null and not exists (select 1 from public.collabs c where c.id = p_collab and c.creator = p_creator) then
    raise exception 'collab_invalide' using errcode = '42501';
  end if;
  -- Un mail de marque ne vise qu'un contact d'une marque de ses collabs.
  if p_pour = 'marque' and p_destinataire is not null
     and lower(btrim(p_destinataire)) not in (select lower(btrim(m.email)) from public.fl_marques() m where m.email is not null) then
    raise exception 'destinataire_invalide' using errcode = '42501';
  end if;
  insert into public.freelance_brouillons (user_id, creator, pour, collab_id, destinataire, objet, corps)
  values (auth.uid(), p_creator, p_pour, p_collab, nullif(btrim(p_destinataire), ''), nullif(btrim(p_objet), ''), btrim(p_corps))
  returning id into v_id;
  perform public.fl_noter('brouillon', p_creator, coalesce(nullif(btrim(p_objet), ''), left(btrim(p_corps), 80)), p_pour);
  return v_id;
end $$;

-- 6) Fondateurs : liste, créateurs, retrait, validation ---------------------------
create or replace function public.freelances_liste()
returns table (user_id uuid, email text, nom text, actif boolean, createurs text[],
               derniere_action timestamptz, a_valider int, created_at timestamptz)
  language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  return query
  select p.user_id, u.email::text, p.display_name, p.role = 'freelance',
         coalesce((select array_agg(fc.creator order by fc.creator) from public.freelance_createurs fc where fc.user_id = p.user_id), '{}'),
         (select max(j.created_at) from public.freelance_journal j where j.user_id = p.user_id),
         (select count(*)::int from public.freelance_brouillons b where b.user_id = p.user_id and b.statut = 'a_valider'),
         p.created_at
    from public.profiles p join auth.users u on u.id = p.user_id
   where p.role in ('freelance', 'freelance_retire')
   order by p.role = 'freelance' desc, p.created_at desc;
end $$;

create or replace function public.freelance_regler(p_user uuid, p_createurs text[], p_nom text default null) returns void
  language plpgsql security definer set search_path = public as $$
declare v_avant text[]; v_apres text[];
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.user_id = p_user and p.role = 'freelance') then
    raise exception 'pas_un_freelance' using errcode = '22023';
  end if;
  select coalesce(array_agg(creator order by creator), '{}') into v_avant from public.freelance_createurs where user_id = p_user;
  select coalesce(array_agg(distinct c.name order by c.name), '{}') into v_apres
    from public.creators c where c.name = any(coalesce(p_createurs, '{}'));
  delete from public.freelance_createurs where user_id = p_user and not (creator = any(v_apres));
  insert into public.freelance_createurs (user_id, creator, ajoute_par)
    select p_user, x, auth.uid() from unnest(v_apres) x
  on conflict do nothing;
  if p_nom is not null and length(btrim(p_nom)) between 1 and 80 then
    update public.profiles set display_name = btrim(p_nom) where user_id = p_user;
  end if;
  if v_avant is distinct from v_apres then
    insert into public.freelance_journal (user_id, par, action, detail)
    values (p_user, auth.uid(), 'createurs', array_to_string(v_apres, ', '));
  end if;
end $$;

-- Retirer l'accès : effet immédiat (chaque fonction relit le rôle), créateurs détachés.
create or replace function public.freelance_retirer(p_user uuid) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  update public.profiles set role = 'freelance_retire' where user_id = p_user and role = 'freelance';
  if not found then raise exception 'pas_un_freelance' using errcode = '22023'; end if;
  delete from public.freelance_createurs where user_id = p_user;
  insert into public.freelance_journal (user_id, par, action) values (p_user, auth.uid(), 'acces_retire');
end $$;

create or replace function public.freelance_rendre(p_user uuid) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  update public.profiles set role = 'freelance' where user_id = p_user and role = 'freelance_retire';
  if not found then raise exception 'pas_un_freelance' using errcode = '22023'; end if;
  insert into public.freelance_journal (user_id, par, action) values (p_user, auth.uid(), 'acces_rendu');
end $$;

create or replace function public.freelance_traiter(p_id uuid, p_valide boolean, p_note text default null) returns void
  language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_creator text;
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  update public.freelance_brouillons
     set statut = case when p_valide then 'valide' else 'refuse' end,
         note = left(nullif(btrim(p_note), ''), 500), traite_par = auth.uid(), traite_at = now()
   where id = p_id and statut = 'a_valider'
  returning user_id, creator into v_user, v_creator;
  if v_user is null then raise exception 'deja_traite' using errcode = '22023'; end if;
  insert into public.freelance_journal (user_id, par, action, creator, cible)
  values (v_user, auth.uid(), case when p_valide then 'brouillon_valide' else 'brouillon_refuse' end, v_creator, p_id::text);
end $$;

-- 7) Droits d'exécution : jamais anon ------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'fl_createurs()', 'fl_mes_createurs()', 'fl_collabs(text)', 'fl_briefs(text)', 'fl_idees(text)',
    'fl_taches(text)', 'fl_planning(text)', 'fl_contenus(text)', 'fl_marques()', 'fl_brouillons()',
    'fl_bonjour()', 'fl_ajouter_idee(text, text)', 'fl_ajouter_tache(text, text, text)',
    'fl_cocher_tache(uuid, boolean)', 'fl_proposer(text, text, text, text, text, uuid)',
    'freelances_liste()', 'freelance_regler(uuid, text[], text)', 'freelance_retirer(uuid)',
    'freelance_rendre(uuid)', 'freelance_traiter(uuid, boolean, text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Contrôle : 3 tables, la politique restrictive partout, aucun freelance rattaché à un créateur.
select
  (select count(*) from pg_tables where schemaname = 'public'
     and tablename in ('freelance_createurs', 'freelance_journal', 'freelance_brouillons')) as tables_freelance, -- 3
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and c.relrowsecurity and n.nspname in ('public', 'agent')
       and not exists (select 1 from pg_policies p where p.schemaname = n.nspname and p.tablename = c.relname
                        and p.policyname like 'sans_freelance%')) as tables_sans_fermeture, -- 0
  (select count(*) from public.profiles where role in ('freelance', 'freelance_retire') and creator_name is not null) as freelances_rattaches; -- 0
