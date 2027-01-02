-- ============================================================================
-- LE JOURNAL DES APPELS DE CLAUDE SE LIT VITE (2 janvier 2027)
-- ----------------------------------------------------------------------------
-- Chaque appel laisse une ligne dans mcp_log (96 000 lignes). Avant un brouillon, un envoi ou un dossier,
-- le connecteur y cherche ce qui a déjà été fait : par outil (« un autre mail vient-il de partir vers
-- cette marque ? ») et par connexion (« cet agent tourne-t-il en rond ? »). Sans index, chaque recherche
-- relisait toute la table : 0,4 à 1,4 seconde en moyenne, 7,7 au pire, plusieurs fois par brouillon.
--
-- Aucune donnée, aucun droit et aucune règle d'accès ne changent. Le connecteur marche avec ou sans.
-- Relançable sans risque. Le journal n'accepte pas de nouvelle ligne pendant la création (moins d'une
-- seconde) ; s'il est occupé plus de 4 secondes, tout s'arrête sans rien changer.
--
-- Contrôle : select count(*) from pg_indexes where indexname in ('mcp_log_outil_idx', 'mcp_log_connexion_idx');
--            attendu : 2
-- Retour :   drop index if exists public.mcp_log_outil_idx, public.mcp_log_connexion_idx;
-- ============================================================================

begin;
set local lock_timeout = '4s';
create index if not exists mcp_log_outil_idx on public.mcp_log (tool, at desc);
create index if not exists mcp_log_connexion_idx on public.mcp_log (grant_id, at desc);
commit;
