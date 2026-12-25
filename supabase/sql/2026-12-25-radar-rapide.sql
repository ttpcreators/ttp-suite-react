-- ============================================================================
-- 2026-12-25 : radar à marques, plus de coupure au bout de 8 secondes
-- ----------------------------------------------------------------------------
-- Le connecteur et les fonctions sont coupés à 8 s par requête. Avec 75 000 marques au radar,
-- trois lectures dépassaient (mesures du 25/12) :
--   1) les marques chaudes (radar_marques_chaudes) : 6 à 9 s. La fonction ouvrait les posts des
--      36 000 marques vues depuis 30 jours pour en garder 3 400 avec un post payé ;
--   2) la recherche d'une marque par son nom (outil sourcing) : 4,5 s, toute la table relue ;
--   3) le tour de vérification de chaque heure (ig-sourcing, « au moins 10 posts » puis
--      « au moins 5 posts ») : 6 s et plus, coupé presque toutes les heures.
-- Quatre index, et une condition de plus dans la fonction. Aucune donnée modifiée :
--   - ig_radar_payes_idx : seulement les marques avec un post payé ;
--   - ig_radar_nom_idx : recherche d'un bout de nom (extension pg_trgm) ;
--   - ig_radar_10_posts_idx et ig_radar_5_posts_idx : seulement les marques très citées.
-- La condition ajoutée ne change pas le résultat : la fonction ne gardait déjà que les posts
-- payés (« paid » est toujours un vrai booléen : 0 texte sur 75 000 lignes le 25/12).
-- Mêmes droits. Relançable sans risque. La table est bloquée en écriture un moment
-- (une minute au plus) pendant la création des index : à lancer hors de la minute 40, où ig-sourcing écrit.
-- ============================================================================

-- Bloc 1 : index
create extension if not exists pg_trgm with schema extensions;
create index if not exists ig_radar_payes_idx on public.ig_radar (last_seen desc) include (brand)
  where status = 'nouveau' and posts @> '[{"paid": true}]'::jsonb;
create index if not exists ig_radar_nom_idx on public.ig_radar using gin (brand extensions.gin_trgm_ops);
create index if not exists ig_radar_10_posts_idx on public.ig_radar (last_seen desc, brand)
  where status = 'nouveau' and (posts -> 9) is not null;
create index if not exists ig_radar_5_posts_idx on public.ig_radar (last_seen desc, brand)
  where status = 'nouveau' and (posts -> 4) is not null;
analyze public.ig_radar;

-- Bloc 2 : la fonction, avec la condition de l'index
create or replace function public.radar_marques_chaudes(p_jours int default 30, p_limite int default 50)
returns table (marque text, payes int, createurs text[], roster text[], dernier timestamptz)
language sql
stable
security invoker
set search_path = public
as $$
  -- Rapide (2026-11-27, 2026-12-25) : le carnet est normalisé une seule fois (cles), et les marques
  -- confirmées, hors carnet, sont choisies AVANT de déplier leurs posts.
  with cles as materialized (
    select regexp_replace(regexp_replace(lower(coalesce(c.instagram, '')), '^(https?://(www\.)?instagram\.com/|@)', ''), '[/?#].*$', '') as k
    from public.contacts c
    union
    select lower(replace(coalesce(c.brand, ''), ' ', '')) from public.contacts c
  ), marques as (
    select r.brand, r.posts
    from public.ig_radar r
    join public.ig_profiles ip on ip.username = r.brand and (ip.data->>'isBrand') = 'true'
    where r.status = 'nouveau'
      -- Mot pour mot la condition de l'index ig_radar_payes_idx : les 5 000 marques avec un post payé.
      and r.posts @> '[{"paid": true}]'::jsonb
      and r.last_seen > now() - make_interval(days => greatest(least(p_jours, 90), 1))
      and not exists (select 1 from cles where cles.k = r.brand)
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

-- Contrôle : 4 index, des marques chaudes, et les droits (anon et connectés : false).
select (select count(*) from pg_indexes where schemaname = 'public' and indexname in ('ig_radar_payes_idx', 'ig_radar_nom_idx', 'ig_radar_10_posts_idx', 'ig_radar_5_posts_idx')) as index_crees, -- 4
       (select count(*) from public.radar_marques_chaudes(30, 200)) as marques_chaudes,
       has_function_privilege('anon', 'public.radar_marques_chaudes(int,int)', 'execute') as anon,
       has_function_privilege('authenticated', 'public.radar_marques_chaudes(int,int)', 'execute') as connectes;
-- Puis : explain (analyze, buffers) select * from public.radar_marques_chaudes(30, 30);  -- bien sous 8 s
