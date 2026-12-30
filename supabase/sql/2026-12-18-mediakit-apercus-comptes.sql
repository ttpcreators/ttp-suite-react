-- ============================================================================
-- 2026-12-18 · Media kits : aperçu des comptes Instagram et TikTok.
-- Demande de Marc : une page « Ses comptes » dans chaque media kit, comme un aperçu de
-- profil (pseudo, abonnés, derniers posts). La vue anon `public_mediakit` ajoute au blob
-- `mediakit` une clé `apercus` faite UNIQUEMENT de ce qui est déjà public sur les réseaux :
--   instagram : pseudo, abonnés, nombre de posts, 6 derniers posts (image copiée dans le
--               bucket public `avatars` par ig-sync, lien, format) ;
--   tiktok    : pseudo, abonnés, j'aime, photo et 6 dernières vidéos (image copiée par
--               tt-sync, lien, vues).
-- Jamais les chiffres privés (portée, enregistrements, partages, légendes, historique).
-- Les images sont des CHEMINS du bucket `avatars` : le site ajoute l'adresse du projet.
-- Garde l'adresse du créateur (2026-12-18-mediakit-adresse-createur) et le retrait des
-- tarifs (2026-12-05-mediakit-sans-tarifs). Sans risque à relancer : la vue est remplacée.
-- ============================================================================

create or replace view public.public_mediakit
with (security_invoker = false) as
  select c.name, c.handle, c.niche, c.platform, c.photo_url, c.sort_order,
         (c.mediakit - 'rates' - 'ratesNote' - 'ratesNoteEn' - 'hideRates' - 'aliasMail' - 'apercus')
           || case when btrim(coalesce(s.alias, '')) ~* '^[^@[:space:]"<>]+@ttpcreators\.pro$'
                   then jsonb_build_object('aliasMail', lower(btrim(s.alias)))
                   else '{}'::jsonb end
           || jsonb_build_object('apercus', jsonb_strip_nulls(jsonb_build_object(
                'instagram', case when coalesce(c.ig->>'username', '') ~ '^[A-Za-z0-9._]{1,30}$' then jsonb_build_object(
                    'username', c.ig->>'username',
                    'followers', case when jsonb_typeof(c.ig->'followers') = 'number' then c.ig->'followers' end,
                    'posts', case when jsonb_typeof(c.ig->'posts') = 'number' then c.ig->'posts' end,
                    'items', (select coalesce(jsonb_agg(x.j order by x.n), '[]'::jsonb) from (
                        select e.n, jsonb_build_object('img', e.p->>'thumb', 'url', e.p->>'url', 'type', e.p->>'type') as j
                          from jsonb_array_elements(case when jsonb_typeof(c.ig->'feed') = 'array' then c.ig->'feed' else '[]'::jsonb end)
                               with ordinality as e(p, n)
                         where coalesce(e.p->>'thumb', '') ~ '^feed/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg$'
                           and coalesce(e.p->>'url', '') ~ '^https://(www\.)?instagram\.com/'
                         order by e.n limit 6) x)) end,
                'tiktok', case when coalesce(c.tt->>'username', '') ~ '^[A-Za-z0-9._]{1,30}$' then jsonb_build_object(
                    'username', c.tt->>'username',
                    'followers', case when jsonb_typeof(c.tt->'followers') = 'number' then c.tt->'followers' end,
                    'likes', case when jsonb_typeof(c.tt->'likes') = 'number' then c.tt->'likes' end,
                    'avatar', case when coalesce(c.tt->>'avatarThumb', '') ~ '^tt/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg$' then c.tt->>'avatarThumb' end,
                    'items', (select coalesce(jsonb_agg(x.j order by x.n), '[]'::jsonb) from (
                        select e.n, jsonb_build_object('img', e.v->>'thumb', 'url', e.v->>'url',
                                 'views', case when jsonb_typeof(e.v->'views') = 'number' then e.v->'views' end) as j
                          from jsonb_array_elements(case when jsonb_typeof(c.tt->'recent') = 'array' then c.tt->'recent' else '[]'::jsonb end)
                               with ordinality as e(v, n)
                         where coalesce(e.v->>'thumb', '') ~ '^tt/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg$'
                           and coalesce(e.v->>'url', '') ~ '^https://(www\.)?tiktok\.com/'
                         order by e.n limit 6) x)) end
              ))) as mediakit
  from public.creators c
  left join public.creator_mail_settings s on s.creator = c.name
  where coalesce(c.status, 'actif') <> 'inactif';

revoke insert, update, delete, truncate on public.public_mediakit from anon, authenticated, public;
grant select on public.public_mediakit to anon, authenticated;

-- Contrôle : 0 kit avec des tarifs ; kits avec un aperçu Instagram (et combien de posts) ;
-- kits avec un aperçu TikTok ; 0 champ privé dans les aperçus.
select count(*) filter (where mediakit ? 'rates' or mediakit ? 'ratesNote' or mediakit ? 'ratesNoteEn') as kits_avec_tarifs,
       count(*) filter (where mediakit->'apercus' ? 'instagram') as apercus_instagram,
       coalesce(sum(jsonb_array_length(mediakit->'apercus'->'instagram'->'items')), 0) as posts_instagram,
       count(*) filter (where mediakit->'apercus' ? 'tiktok') as apercus_tiktok,
       count(*) filter (where (mediakit->'apercus')::text ~ '"(reach|saves|shares|caption|history|token)"') as champs_prives,
       count(*) as kits_publics
  from public.public_mediakit;
