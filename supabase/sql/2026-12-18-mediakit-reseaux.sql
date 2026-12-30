-- ============================================================================
-- 2026-12-18 · Media kits : les pseudos Instagram et TikTok de la fiche.
-- Demande de Marc : voir le profil de chaque réseau dans le media kit, même quand le
-- créateur n'a pas connecté son compte. La vue anon `public_mediakit` ajoute au blob
-- `mediakit` une clé `reseaux` = { instagram, tiktok } : les pseudos publics saisis dans
-- la fiche (colonnes `instagram` et `tiktok`), écrits en pseudo, en @pseudo ou en lien.
-- Rien d'autre de la fiche. Reprend tel quel 2026-12-18-mediakit-apercus-comptes
-- (aperçus, adresse du créateur, retrait des tarifs). Sans risque à relancer.
-- ============================================================================

create or replace view public.public_mediakit
with (security_invoker = false) as
  select c.name, c.handle, c.niche, c.platform, c.photo_url, c.sort_order,
         (c.mediakit - 'rates' - 'ratesNote' - 'ratesNoteEn' - 'hideRates' - 'aliasMail' - 'apercus' - 'reseaux')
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
              )))
           -- Pseudos publics de la fiche (colonnes instagram et tiktok), lus en pseudo ou en lien.
           || jsonb_build_object('reseaux', jsonb_strip_nulls(jsonb_build_object(
                'instagram', substring(btrim(coalesce(c.instagram, '')) from '^(?:https?://)?(?:www\.)?(?:instagram\.com/|@)?([A-Za-z0-9._]{2,30})/?(?:\?.*)?$'),
                'tiktok', substring(btrim(coalesce(c.tiktok, '')) from '^(?:https?://)?(?:www\.)?(?:tiktok\.com/@|@)?([A-Za-z0-9._]{2,30})/?(?:\?.*)?$')
              ))) as mediakit
  from public.creators c
  left join public.creator_mail_settings s on s.creator = c.name
  where coalesce(c.status, 'actif') <> 'inactif';

revoke insert, update, delete, truncate on public.public_mediakit from anon, authenticated, public;
grant select on public.public_mediakit to anon, authenticated;

-- Contrôle : 0 kit avec des tarifs ; aperçus Instagram ; pseudos Instagram et TikTok publiés ;
-- 0 valeur qui ne soit pas un pseudo ; nombre de kits.
select count(*) filter (where mediakit ? 'rates' or mediakit ? 'ratesNote' or mediakit ? 'ratesNoteEn') as kits_avec_tarifs,
       count(*) filter (where mediakit->'apercus' ? 'instagram') as apercus_instagram,
       count(*) filter (where mediakit->'reseaux' ? 'instagram') as pseudos_instagram,
       count(*) filter (where mediakit->'reseaux' ? 'tiktok') as pseudos_tiktok,
       count(*) filter (where exists (select 1 from jsonb_each_text(mediakit->'reseaux') r where r.value !~ '^[A-Za-z0-9._]{2,30}$')) as valeurs_suspectes,
       count(*) as kits_publics
  from public.public_mediakit;
