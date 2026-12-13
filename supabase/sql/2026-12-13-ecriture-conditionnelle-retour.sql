-- ============================================================================
-- RETOUR de 2026-12-13-ecriture-conditionnelle.sql (idée 4 du lot 7).
-- Titre Supabase : « Écriture conditionnelle : retour 2026-12-13 »
-- ----------------------------------------------------------------------------
-- Retire la fonction app_state_set_si. L'app s'en aperçoit d'elle-même (fonction absente)
-- et écrit de nouveau la clé entière avec app_state_set, comme avant le 13/12. Aucune donnée
-- n'est touchée. Peut être relancé sans risque.
-- ============================================================================

drop function if exists public.app_state_set_si(text, jsonb, jsonb);

notify pgrst, 'reload schema';

-- Contrôle : une ligne, retiree = true.
select not exists (select 1 from pg_proc where proname = 'app_state_set_si' and pronamespace = 'public'::regnamespace) as retiree;
