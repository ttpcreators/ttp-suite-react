-- ============================================================================
-- 2026-12-20-blob-decoupe-nettoyage.sql : nettoyage du bloc après le découpage (idée 2)
-- ----------------------------------------------------------------------------
-- À lancer seulement après une semaine sans souci depuis 2026-12-13-blob-decoupe.sql, sur
-- un NOUVEAU « oui » de Marc, et une fois les fonctions (ttp-mcp, ig-sourcing,
-- monthly-backup) redéployées avec la lecture des lignes à part.
-- Retire du bloc commun les cinq clés dont la ligne à part existe : le bloc relu par
-- chaque poste s'allège, et le coffre des mots de passe n'y est plus du tout.
-- Retour arrière possible ensuite : 2026-12-13-blob-decoupe-retour.sql (il remet les
-- valeurs à jour des lignes à part dans le bloc).
-- ============================================================================

-- Copie de sauvegarde juste avant (elle contient les lignes à part).
select public.backup_app_state();

update public.module_rows
   set a = (coalesce(nullif(a, ''), '{}')::jsonb - (
             select coalesce(array_agg(k), '{}'::text[])
               from unnest(public.app_cles_a_part()) k
              where exists (select 1 from public.module_rows x where x.module = '__app_state__:' || k)))::text
 where module = '__app_state__';

-- Contrôle. Attendu : 0 (aucune des cinq clés dans le bloc) · 5.
select
  (select count(*) from public.module_rows b, unnest(public.app_cles_a_part()) k
    where b.module = '__app_state__' and coalesce(nullif(b.a, ''), '{}')::jsonb ? k) as cles_restees_dans_le_bloc,
  (select count(*) from public.module_rows where module in ('__app_state__:feHistory', '__app_state__:poolTracking', '__app_state__:dmThreadLabels', '__app_state__:diagnosticHistory', '__app_state__:credVault')) as lignes_a_part;

-- Taille du bloc commun après nettoyage (en caractères).
select length(a) as taille_bloc from public.module_rows where module = '__app_state__' order by created_at desc limit 1;
