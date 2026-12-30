-- ============================================================================
-- « Mails envoyés pour toi » : la carte de l'accueil du créateur (demande de Marc, 30/12/2026)
-- ----------------------------------------------------------------------------
-- Combien de mails l'agence a envoyés pour ce créateur, à combien de marques, et combien ont
-- répondu, sur 30 jours et sur 7 jours. La fonction ne rend que des NOMBRES : ni marque, ni
-- adresse, ni objet, ni montant. Un créateur n'a que les siens ; l'agence passe un nom (aperçu de
-- l'espace créateur) ; un freelance n'a rien.
--
-- Ce qui compte : un mail du journal des envois (email_activity) dont l'objet cite le créateur, par
-- son nom ou par son prénom (mot entier, et seulement si aucun autre créateur ne porte ce prénom).
-- Ce qui ne compte jamais : un mail envoyé à un créateur ou à l'agence. Et côté réponses : un avis de
-- non-remise, une réponse automatique, un message d'un créateur ou de l'agence.
-- Un mail écrit hors de l'app n'est pas dans ce journal : le chiffre peut donc être un peu bas.
--
-- Relançable sans risque. L'app marche sans : la carte ne s'affiche pas.
-- ============================================================================

create or replace function public.creator_mails_envoyes(p_creator text default null)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  with noms as (
    -- Minuscules, sans accents, un seul espace : « Zoé  Martin » et « zoe martin » sont la même personne.
    select c.name, btrim(regexp_replace(lower(regexp_replace(normalize(coalesce(c.name, ''), NFD), '[̀-ͯ]', '', 'g')), '\s+', ' ', 'g')) as n
      from public.creators c
  ), moi as (
    select x.*, split_part(x.n, ' ', 1) as prenom
      from noms x
     where x.n <> ''
       and lower(btrim(x.name)) = lower(btrim(case when public.is_agency() then coalesce(p_creator, '') else coalesce(public.my_creator(), '') end))
     limit 1
  ), motif as (
    select '\m(' || regexp_replace(m.n, '([.*+?^${}()|\[\]\\])', '\\\1', 'g')
           || case when length(m.prenom) >= 3 and m.prenom ~ '^[[:alpha:]-]+$'
                    and not exists (select 1 from noms a where a.n <> m.n and m.prenom = any (string_to_array(a.n, ' ')))
                   then '|' || m.prenom else '' end
           || ')\M' as re,
           -- Les adresses de tous les créateurs : jamais une marque contactée, ni la réponse d'une marque.
           array(select lower(btrim(x.a)) from (
                   select c.email from public.creators c union select c.email_pro from public.creators c
                   union select s.alias from public.creator_mail_settings s
                   union select unnest(s.aliases) from public.creator_mail_settings s) x(a)
                  where btrim(coalesce(x.a, '')) <> '') as createurs
      from moi m
  ), envois as (
    -- Une ligne par destinataire : les lignes d'un même mail ont le même fil et le même instant.
    select coalesce(e.thread_id, e.id::text) as fil, e.thread_id, e.created_at,
           -- La marque : le domaine de l'adresse, ou l'adresse entière chez Gmail, Orange…
           case when split_part(d.a, '@', 2) ~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|orange|wanadoo|free|laposte|sfr|bbox|neuf|numericable|proton|protonmail|gmx)\.'
                then d.a else split_part(d.a, '@', 2) end as marque
      from motif, public.email_activity e, lateral (select lower(btrim(coalesce(e.contact_email, ''))) as a) d
     where e.direction = 'out' and e.created_at >= now() - interval '30 days'
       and d.a like '%_@_%' and d.a not like '%@ttpcreators.pro' and d.a <> all (motif.createurs)
       and lower(regexp_replace(normalize(coalesce(e.subject, ''), NFD), '[̀-ͯ]', '', 'g')) ~ motif.re
  ), suivis as (
    select v.*, exists (
             select 1 from public.email_activity r
              where r.direction = 'in' and r.thread_id = v.thread_id and r.created_at > v.created_at
                and coalesce(r.source, '') not in ('inbox-rebond', 'inbox-douteux')
                and lower(btrim(coalesce(r.contact_email, ''))) not like '%@ttpcreators.pro'
                and lower(btrim(coalesce(r.contact_email, ''))) <> all (motif.createurs)
                and coalesce(r.subject, '') !~* '(r[ée]ponse auto|automatic reply|auto[- ]?reply|out of office|absen[ct]|abwesen|fuori sede|fuera de (la )?oficina)'
           ) as repondu
      from envois v, motif
  )
  select jsonb_build_object(
           'j30', jsonb_build_object('mails', count(distinct (fil, created_at)), 'marques', count(distinct marque),
                                     'reponses', count(distinct marque) filter (where repondu)),
           'j7', jsonb_build_object('mails', count(distinct (fil, created_at)) filter (where recent), 'marques', count(distinct marque) filter (where recent),
                                    'reponses', count(distinct marque) filter (where recent and repondu)))
    from (select *, created_at >= now() - interval '7 days' as recent from suivis) t;
$$;
revoke all on function public.creator_mails_envoyes(text) from public, anon;
grant execute on function public.creator_mails_envoyes(text) to authenticated;

-- Contrôle : la fonction existe, un visiteur ne peut pas l'appeler, un compte connecté le peut.
-- Attendu : true, false, true.
select to_regprocedure('public.creator_mails_envoyes(text)') is not null as existe,
       has_function_privilege('anon', 'public.creator_mails_envoyes(text)', 'execute') as visiteur,
       has_function_privilege('authenticated', 'public.creator_mails_envoyes(text)', 'execute') as connecte;
