-- ============================================================================
-- 2026-11-30 · Vidéos des créateurs jusqu'à 500 Mo (bucket privé « contenus »)
-- ⏳ ATTEND LE OUI DE MARC. Ne pas lancer avant : décision de sécurité du 27/11.
-- ----------------------------------------------------------------------------
-- QUOI
-- 1. Nouveau bucket PRIVÉ « contenus » : seulement les photos et vidéos qu'un créateur envoie
--    depuis « Envoyer mon contenu ». 500 Mo par fichier (524 288 000 octets), types photo et
--    vidéo seulement (pas de SVG, pas de document, pas de fichier sans type).
-- 2. Règles Storage de ce bucket (même motif que « documents ») :
--    - l'agence gère tout ;
--    - un créateur dépose seulement dans SON dossier creator-uploads/<id du compte>/, avec une
--      extension photo ou vidéo ; il relit seulement ce dossier ;
--    - il ne supprime qu'un fichier sans fiche documents (envoi interrompu) ;
--    - aucune modification (pas d'UPDATE) : un dépôt n'est jamais remplacé en silence.
-- 3. Colonne documents.bucket (« documents » par défaut, ou « contenus ») : dit dans quel bucket
--    vit le fichier d'une fiche. Toutes les fiches existantes restent « documents ».
--
-- POURQUOI
-- Une vidéo de téléphone dépasse vite 25 Mo. Le bucket « documents » reste à 25 Mo par
-- fichier (factures, contrats, pièces jointes : décision du 27/11, sql/2026-11-27-securite-lot2).
-- Supabase n'a pas de limite par dossier : seule la limite d'un bucket est sûre (une règle RLS
-- sur la taille ne tient pas, la taille n'est pas connue quand la règle est vérifiée). Un bucket
-- à part relève donc la limite pour les seuls contenus des créateurs, sans rien ouvrir d'autre.
--
-- AVANT (Marc, tableau de bord Supabase, offre Pro)
-- Storage › Settings › « Upload file size limit » (limite globale du projet) : la relever à
-- 500 Mo au moins. Elle passe avant celle du bucket : sans elle, les envois restent bloqués à
-- l'ancienne limite globale.
--
-- ORDRE
-- 1) limite globale relevée (Marc) ; 2) ce SQL ; 3) la petite modification de l'app décrite
-- dans supabase/sql/README.md, par une PR. Ce SQL seul ne change rien pour les créateurs :
-- l'app actuelle envoie toujours dans « documents », à 25 Mo.
--
-- CONTRÔLE
-- La requête à la fin : attendu « 524288000 · false · 26214400 · 4 · true ».
-- Puis, avec un compte de test ZZZ seulement (après la modification de l'app) : envoyer une
-- vidéo de plus de 25 Mo depuis un téléphone, couper le réseau au milieu, le remettre.
--
-- Relançable sans risque (on conflict, drop policy if exists, add column if not exists).
-- PAS ENCORE reporté dans SETUP.sql (exprès : décision en attente). À reporter en section 6
-- après application, avec la colonne en section 1.
-- ============================================================================

-- 1. Bucket « contenus » : privé, 500 Mo, photos et vidéos ---------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'contenus', 'contenus', false, 524288000,
  array['video/*', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif']
)
on conflict (id) do update
  set public             = false,
      file_size_limit    = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2. Règles Storage du bucket ------------------------------------------------------------------
drop policy if exists contenus_obj_agency on storage.objects;
create policy contenus_obj_agency on storage.objects for all to authenticated
  using (bucket_id = 'contenus' and public.is_agency())
  with check (bucket_id = 'contenus' and public.is_agency());

drop policy if exists contenus_obj_creator_insert on storage.objects;
create policy contenus_obj_creator_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'contenus'
    and name like 'creator-uploads/' || auth.uid()::text || '/%'
    and storage.filename(name) like '%.%'
    and lower(coalesce(storage.extension(name), '')) = any (array[
      'mp4', 'mov', 'm4v', 'webm',
      'jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'avif', 'heic', 'heif'
    ])
  );

drop policy if exists contenus_obj_creator_read on storage.objects;
create policy contenus_obj_creator_read on storage.objects for select to authenticated
  using (bucket_id = 'contenus' and name like 'creator-uploads/' || auth.uid()::text || '/%');

drop policy if exists contenus_obj_creator_delete on storage.objects;
create policy contenus_obj_creator_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'contenus'
    and name like 'creator-uploads/' || auth.uid()::text || '/%'
    and not exists (select 1 from public.documents d where d.path = storage.objects.name)
  );

-- 3. Colonne documents.bucket -------------------------------------------------------------------
alter table public.documents add column if not exists bucket text not null default 'documents';
do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'documents_bucket_check' and conrelid = 'public.documents'::regclass
  ) then
    alter table public.documents
      add constraint documents_bucket_check check (bucket in ('documents', 'contenus'));
  end if;
end $$;

-- Contrôle (une ligne) : attendu « 524288000 · false · 26214400 · 4 · true »
select
  (select file_size_limit from storage.buckets where id = 'contenus')                     as limite_contenus,
  (select public from storage.buckets where id = 'contenus')                              as contenus_public,
  (select file_size_limit from storage.buckets where id = 'documents')                    as limite_documents_inchangee,
  (select count(*) from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and policyname like 'contenus_obj_%') as regles_contenus,
  exists (select 1 from information_schema.columns
           where table_schema = 'public' and table_name = 'documents' and column_name = 'bucket') as colonne_bucket;
