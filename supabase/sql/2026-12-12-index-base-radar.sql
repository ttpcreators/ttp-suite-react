-- ============================================================================
-- 2026-12-12 : Base créateurs et marques chaudes plus rapides (audit du 12/12)
-- ----------------------------------------------------------------------------
-- Le connecteur lit la base avec le rôle « authenticated », plafonné à 8 secondes par
-- requête. Deux lectures dépassaient ce plafond (« statement timeout », 9 et 10/12) :
--   1) `base_createurs` avec un seuil d'abonnés : Postgres relisait les 41 000 profils
--      (colonne data, 22 Mo) pour trouver ceux au-dessus du seuil ;
--   2) `sourcing` avec `chaudes` (fonction radar_marques_chaudes) : 8,3 s mesurées, dont
--      2,9 s pour trouver les 8 500 profils de marques parmi les 41 000.
-- Trois index, sans rien changer aux données :
--   - ig_profiles_followers_idx : profils par nombre d'abonnés (filtre data->followers) ;
--   - ig_profiles_marques_idx : seulement les profils de marques (data->>'isBrand' = 'true') ;
--   - ig_radar_statut_vu_idx : radar par statut puis date du dernier passage, avec le nom
--     de la marque (sert aussi la lecture « nouveau, du plus récent au plus ancien »).
-- Bloc 2 : suppression de la copie de sécurité du ménage du radar du 25/11
-- (ig_radar_sauvegarde_20261125, 13 Mo), plus utile 17 jours après (le ménage est validé).
-- Relançable sans risque.
-- ============================================================================

-- Bloc 1 : index
create index if not exists ig_profiles_followers_idx on public.ig_profiles ((data -> 'followers'));
create index if not exists ig_profiles_marques_idx on public.ig_profiles (username) where (data ->> 'isBrand') = 'true';
create index if not exists ig_radar_statut_vu_idx on public.ig_radar (status, last_seen desc) include (brand);
analyze public.ig_profiles;
analyze public.ig_radar;

-- Bloc 2 : copie de sécurité du 25/11
drop table if exists public.ig_radar_sauvegarde_20261125;

-- Contrôle : 3 index présents, la copie n'existe plus, la fonction répond vite.
select
  (select count(*) from pg_indexes where indexname in ('ig_profiles_followers_idx', 'ig_profiles_marques_idx', 'ig_radar_statut_vu_idx')) as index_crees, -- 3
  to_regclass('public.ig_radar_sauvegarde_20261125') is null as copie_supprimee; -- true
-- Puis : explain analyze select * from public.radar_marques_chaudes(30, 30);  -- bien sous 8 s
