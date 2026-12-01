-- ============================================================================
-- Objectifs du créateur (feuille de route de décembre, lot 6 ; 1er déc. 2026)
-- ----------------------------------------------------------------------------
-- Une colonne JSON que le créateur remplit lui-même depuis son espace :
--   { "revenuMensuel": 2500, "avis": { "2026-T4": { "note": 4, "commentaire": "…", "at": "…" } } }
-- (objectif de revenus par mois, avis du trimestre sur l'agence). La politique
-- creators_creator_update laisse déjà le créateur modifier SA fiche, et le garde-fou
-- creators_guard ne bloque pas cette colonne. Rejouable sans risque.
-- ============================================================================

alter table public.creators add column if not exists objectifs jsonb;

-- Contrôle : select count(*) filter (where objectifs is not null) from public.creators;
