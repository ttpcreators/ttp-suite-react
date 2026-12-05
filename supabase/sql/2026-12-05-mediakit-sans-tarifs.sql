-- ============================================================================
-- 2026-12-05 · Media kits publics : les tarifs ne sont JAMAIS publiés.
-- Décision de Marc : plus d'exception selon la case « Prix masqués ». La vue anon
-- `public_mediakit` (lue par ttpcreators.pro) retire toujours la grille et ses notes.
-- Les tarifs restent dans `creators.mediakit` pour l'usage interne de l'agence.
-- Sans risque à relancer : la vue est remplacée, rien n'est effacé.
-- (Le media kit est toujours un objet : contrainte `creators_mediakit_objet`, 2026-11-27.)
-- ============================================================================

create or replace view public.public_mediakit
with (security_invoker = false) as
  select name, handle, niche, platform, photo_url, sort_order,
         mediakit - 'rates' - 'ratesNote' - 'ratesNoteEn' - 'hideRates' as mediakit
  from public.creators
  where coalesce(status, 'actif') <> 'inactif';

revoke insert, update, delete, truncate on public.public_mediakit from anon, authenticated, public;
grant select on public.public_mediakit to anon, authenticated;

-- Contrôle : 0 media kit public avec des tarifs.
select count(*) filter (where mediakit ? 'rates' or mediakit ? 'ratesNote' or mediakit ? 'ratesNoteEn') as kits_avec_tarifs,
       count(*) as kits_publics
  from public.public_mediakit;
