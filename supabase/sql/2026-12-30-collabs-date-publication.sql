-- ============================================================================
-- Date de publication d'une collab (demande de Marc, 30/12/2026)
-- ----------------------------------------------------------------------------
-- Le jour où le créateur doit publier pour la marque. Ce n'est pas la date de rendu du brief
-- (briefs.due), qui dit quand envoyer le contenu à l'agence.
--
-- Une seule colonne, vide au départ. Rien à changer aux droits : la règle de lecture des collabs la
-- montre déjà au créateur de la collab, et seule l'agence écrit dans cette table.
--
-- Relançable sans risque. L'app marche sans : le champ ne s'affiche pas.
-- ============================================================================

alter table public.collabs add column if not exists publication_le date;

-- PostgREST voit la colonne tout de suite.
notify pgrst, 'reload schema';

-- Contrôle : attendu une ligne, « date », « YES ».
select data_type, is_nullable
  from information_schema.columns
 where table_schema = 'public' and table_name = 'collabs' and column_name = 'publication_le';
