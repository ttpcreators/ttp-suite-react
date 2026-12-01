-- ============================================================================
-- Échéances d'un créateur : + ses droits d'utilisation en cours (demande de Marc, 1er déc. 2026)
-- ----------------------------------------------------------------------------
-- Même fonction que 2026-11-04-echeances-createur.sql, avec une liste de plus, `droits` :
-- les lignes du registre `usageRights` (blob agence) de CE créateur, pas closes. Le créateur
-- voit la marque, le type de droit, les dates et le contenu concerné. Le prix et la note
-- interne ne sortent pas. Rejouable sans risque (create or replace).
-- ============================================================================

create or replace function public.creator_echeances(p_creator text default null)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  with me as (
    select lower(btrim(case when public.is_agency() then coalesce(p_creator, '') else coalesce(public.my_creator(), '') end)) as n
  ), blob as (
    select a::jsonb as j from public.module_rows where module = '__app_state__' limit 1
  ), dl as (
    select d from blob, me,
      jsonb_array_elements(case when jsonb_typeof(blob.j -> 'contractDeadlines') = 'array' then blob.j -> 'contractDeadlines' else '[]'::jsonb end) d
    where me.n <> '' and jsonb_typeof(d) = 'object' and lower(btrim(coalesce(d ->> 'creator', ''))) = me.n
  ), ex as (
    select x from blob, me,
      jsonb_array_elements(case when jsonb_typeof(blob.j -> 'exclusivites') = 'array' then blob.j -> 'exclusivites' else '[]'::jsonb end) x
    where me.n <> '' and jsonb_typeof(x) = 'object'
      and lower(btrim(coalesce(x ->> 'creator', ''))) = me.n
      and coalesce(x -> 'pending', 'false'::jsonb) <> 'true'::jsonb
  ), dr as (
    select u from blob, me,
      jsonb_array_elements(case when jsonb_typeof(blob.j -> 'usageRights') = 'array' then blob.j -> 'usageRights' else '[]'::jsonb end) u
    where me.n <> '' and jsonb_typeof(u) = 'object'
      and lower(btrim(coalesce(u ->> 'createur', ''))) = me.n
      and coalesce(u -> 'clos', 'false'::jsonb) <> 'true'::jsonb
  )
  select jsonb_build_object(
    'contrats', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d ->> 'id', 'creator', d ->> 'creator', 'type', d ->> 'type', 'start', d ->> 'start', 'months', d -> 'months')) from dl), '[]'::jsonb),
    'exclusivites', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x ->> 'id', 'creator', x ->> 'creator', 'brand', x ->> 'brand', 'scope', x ->> 'scope',
        'competitors', coalesce(x -> 'competitors', '[]'::jsonb), 'start', x ->> 'start', 'end', x ->> 'end')) from ex), '[]'::jsonb),
    'droits', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u ->> 'id', 'brand', u ->> 'marque', 'type', u ->> 'type', 'start', u ->> 'debut', 'end', u ->> 'fin',
        'content', u ->> 'contenu')) from dr), '[]'::jsonb)
  );
$$;

revoke all on function public.creator_echeances(text) from public, anon;
grant execute on function public.creator_echeances(text) to authenticated;

-- Contrôle (agence) : select public.creator_echeances('Nom du créateur') -> 'droits';
