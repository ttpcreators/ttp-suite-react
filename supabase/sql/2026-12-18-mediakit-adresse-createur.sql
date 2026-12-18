-- ============================================================================
-- 2026-12-18 · Media kits : l'adresse mail du créateur en bas de chaque page.
-- Demande de Marc : en bas de chaque page du media kit, l'adresse du créateur chez
-- l'agence (son alias, réglé dans la section « Mails » de sa fiche), puis
-- marc@ttpcreators.pro (écrite par le site, pas en base).
-- La vue anon `public_mediakit` (lue par ttpcreators.pro) ajoute donc au blob
-- `mediakit` une clé `aliasMail` : l'alias PRINCIPAL seulement, et seulement s'il est
-- en @ttpcreators.pro. Jamais les adresses en plus (`aliases`, ex. une adresse perso).
-- Sans alias : pas de clé, le site n'affiche que la ligne de Marc.
-- Les tarifs restent retirés (2026-12-05-mediakit-sans-tarifs.sql).
-- Sans risque à relancer : la vue est remplacée, rien n'est effacé.
-- ============================================================================

create or replace view public.public_mediakit
with (security_invoker = false) as
  select c.name, c.handle, c.niche, c.platform, c.photo_url, c.sort_order,
         (c.mediakit - 'rates' - 'ratesNote' - 'ratesNoteEn' - 'hideRates' - 'aliasMail')
           || case when btrim(coalesce(s.alias, '')) ~* '^[^@[:space:]"<>]+@ttpcreators\.pro$'
                   then jsonb_build_object('aliasMail', lower(btrim(s.alias)))
                   else '{}'::jsonb end as mediakit
  from public.creators c
  left join public.creator_mail_settings s on s.creator = c.name
  where coalesce(c.status, 'actif') <> 'inactif';

revoke insert, update, delete, truncate on public.public_mediakit from anon, authenticated, public;
grant select on public.public_mediakit to anon, authenticated;

-- Contrôle : toujours 0 kit avec des tarifs ; nombre de kits avec une adresse ;
-- 0 adresse hors @ttpcreators.pro.
select count(*) filter (where mediakit ? 'rates' or mediakit ? 'ratesNote' or mediakit ? 'ratesNoteEn') as kits_avec_tarifs,
       count(*) filter (where mediakit ? 'aliasMail') as kits_avec_adresse,
       count(*) filter (where mediakit ? 'aliasMail' and mediakit->>'aliasMail' !~ '@ttpcreators\.pro$') as adresses_hors_agence,
       count(*) as kits_publics
  from public.public_mediakit;
