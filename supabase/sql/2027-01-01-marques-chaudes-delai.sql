-- ============================================================================
-- 2027-01-01 : les marques chaudes ne sont plus coupées le matin
-- ----------------------------------------------------------------------------
-- Malgré le SQL du 30/12, sourcing (chaudes) est encore tombé en « statement timeout » le 1er janvier
-- à 10 h 01. Mesuré le même jour : de 2 à 6 s au calme, plus quand la base travaille, pour 8 s permises.
-- Deux causes, deux remèdes :
--   1) la limite de 8 s vaut pour toute l'API : cette fonction seule reçoit 30 s (PostgREST applique le
--      statement_timeout posé sur une fonction) ;
--   2) le ménage de la base passait trop rarement sur ig_profiles et ig_radar (dernier passage le 20 et
--      le 26/12) : les index ne suffisaient plus, chaque ligne était relue dans la table. Il passe
--      désormais dès 2 % de lignes changées, au lieu de 20 %.
-- Aucune donnée modifiée, mêmes droits, relançable sans risque.
-- ============================================================================

alter function public.radar_marques_chaudes(int, int) set statement_timeout = '30s';

alter table public.ig_profiles set (autovacuum_vacuum_scale_factor = 0.02);
alter table public.ig_radar set (autovacuum_vacuum_scale_factor = 0.02);

-- Contrôle : le délai est posé, les deux réglages aussi (true partout), anon et connectés toujours fermés (false).
select (select 'statement_timeout=30s' = any(proconfig) from pg_proc where oid = 'public.radar_marques_chaudes(int,int)'::regprocedure) as delai,
       (select bool_and('autovacuum_vacuum_scale_factor=0.02' = any(reloptions)) from pg_class where oid in ('public.ig_profiles'::regclass, 'public.ig_radar'::regclass)) as menage,
       has_function_privilege('anon', 'public.radar_marques_chaudes(int,int)', 'execute') as anon,
       has_function_privilege('authenticated', 'public.radar_marques_chaudes(int,int)', 'execute') as connectes;
