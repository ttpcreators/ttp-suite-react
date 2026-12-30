-- ============================================================================
-- 2026-12-30 : les marques chaudes ne dépassent plus les 8 secondes
-- ----------------------------------------------------------------------------
-- L'outil sourcing (chaudes) tombait encore en « statement timeout » (14 fois en 14 jours). La base
-- croyait trouver 390 marques confirmées, il y en a 13 000 : elle ouvrait leurs fiches du radar une
-- par une. Mesuré le 30/12 : 14,8 s pour la fonction ; sa partie lente passe de 4,8 s à 0,13 s ici.
-- Même résultat, mêmes droits, aucune donnée modifiée, aucun index. Relançable sans risque.
-- ============================================================================

create or replace function public.radar_marques_chaudes(p_jours int default 30, p_limite int default 50)
returns table (marque text, payes int, createurs text[], roster text[], dernier timestamptz)
language sql
stable
security invoker
set search_path = public
as $$
  -- Rapide (2026-11-27, 2026-12-25, 2026-12-30) : chaque liste de noms est lue une seule fois
  -- (materialized), croisée en mémoire, et les posts ne sont ouverts que pour les marques gardées.
  with cles as materialized (
    select regexp_replace(regexp_replace(lower(coalesce(c.instagram, '')), '^(https?://(www\.)?instagram\.com/|@)', ''), '[/?#].*$', '') as k
    from public.contacts c
    union
    select lower(replace(coalesce(c.brand, ''), ' ', '')) from public.contacts c
  ), payees as materialized (
    -- Mot pour mot la condition de l'index ig_radar_payes_idx.
    select r.brand
    from public.ig_radar r
    where r.status = 'nouveau'
      and r.posts @> '[{"paid": true}]'::jsonb
      and r.last_seen > now() - make_interval(days => greatest(least(p_jours, 90), 1))
  ), pros as materialized (
    select ip.username from public.ig_profiles ip where (ip.data->>'isBrand') = 'true'
  ), choix as materialized (
    select y.brand from payees y
    where y.brand in (select username from pros)
      and y.brand not in (select k from cles where k is not null)
  ), marques as (
    select r.brand, r.posts from choix join public.ig_radar r on r.brand = choix.brand
  ), p as (
    select m.brand, e
    from marques m
    cross join lateral jsonb_array_elements(coalesce(m.posts, '[]'::jsonb)) e
    where jsonb_typeof(e) = 'object'
      and (e->>'paid') = 'true'
      -- CASE : la conversion n'est tentée que sur une date bien formée (ordre garanti).
      and (case when (e->>'at') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then (e->>'at')::timestamptz end)
          > now() - make_interval(days => greatest(least(p_jours, 90), 1))
  ), agg as (
    select brand,
           count(*)::int as payes,
           array_agg(distinct e->>'c') filter (where coalesce(e->>'c', '') <> '') as createurs,
           array_agg(distinct e->>'c') filter (where (e->>'roster') = 'true' and coalesce(e->>'c', '') <> '') as roster,
           max(case when (e->>'at') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then (e->>'at')::timestamptz end) as dernier
    from p
    group by brand
  )
  select a.brand, a.payes, coalesce(a.createurs, '{}'), coalesce(a.roster, '{}'), a.dernier
  from agg a
  order by cardinality(coalesce(a.createurs, '{}')) desc, a.payes desc, a.dernier desc
  limit greatest(least(p_limite, 200), 1);
$$;

revoke all on function public.radar_marques_chaudes(int, int) from public, anon, authenticated;
grant execute on function public.radar_marques_chaudes(int, int) to service_role;

-- Contrôle : des marques chaudes, et les droits (anon et connectés : false).
select (select count(*) from public.radar_marques_chaudes(30, 200)) as marques_chaudes,
       has_function_privilege('anon', 'public.radar_marques_chaudes(int,int)', 'execute') as anon,
       has_function_privilege('authenticated', 'public.radar_marques_chaudes(int,int)', 'execute') as connectes;
