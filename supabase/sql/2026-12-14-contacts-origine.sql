-- ============================================================================
-- 2026-12-14-contacts-origine.sql : d'où vient chaque contact (demande de Gianni, 14/12)
-- ----------------------------------------------------------------------------
-- Deux colonnes sur public.contacts :
--   origine        : la source, une clé courte (liste ci-dessous) ;
--   origine_detail : la précision en clair (« liste Marques de France (bijoux) »…).
-- Clés (libellés dans src/lib/contactOrigine.ts et _shared/contactOrigine.ts) :
--   fullenrich, site, web, instagram, linkedin, whatsapp, mail, recommandation,
--   formulaire, claude, createur, app, import.
--
-- 1. Les colonnes.
-- 2. Un déclencheur qui remplit l'origine d'une nouvelle fiche quand l'outil qui la
--    crée ne l'a pas donnée (étiquette, premier échange, compte qui écrit).
-- 3. Le rattrapage des fiches existantes, d'après leur historique (notes « Source : »,
--    journal du connecteur, premier échange). Ne touche que les fiches sans origine.
-- Relançable sans risque.
-- ============================================================================

alter table public.contacts add column if not exists origine text;
alter table public.contacts add column if not exists origine_detail text;
create index if not exists contacts_origine_idx on public.contacts (origine);

-- Premier échange d'une fiche (le plus ancien de son journal), ou null.
create or replace function public.contact_premier_echange(t jsonb)
returns jsonb language sql immutable as $$
  select x from jsonb_array_elements(case when jsonb_typeof(t) = 'array' then t else '[]'::jsonb end) x
   order by x->>'date' nulls last limit 1
$$;

-- 2. Origine par défaut d'une nouvelle fiche.
create or replace function public.contacts_origine_auto()
returns trigger language plpgsql as $$
declare
  t0 jsonb := public.contact_premier_echange(new.touches);
  canal text := lower(coalesce(t0->>'canal', ''));
begin
  if nullif(trim(coalesce(new.origine, '')), '') is not null then
    new.origine := lower(trim(new.origine));
    return new;
  end if;
  if new.tag = 'Lead site' then
    new.origine := 'formulaire';
  elsif new.tag = 'File d''envoi' then
    new.origine := 'claude';
    new.origine_detail := coalesce(new.origine_detail, 'fiche créée à l''envoi d''un mail de prospection');
  elsif new.creator is not null then
    new.origine := 'createur';
  elsif canal in ('instagram', 'linkedin', 'whatsapp') then
    new.origine := canal;
  elsif coalesce(auth.role(), '') = 'service_role' then
    new.origine := 'claude';
  else
    new.origine := 'app';
  end if;
  return new;
end $$;

drop trigger if exists contacts_origine_auto on public.contacts;
create trigger contacts_origine_auto before insert on public.contacts
  for each row execute function public.contacts_origine_auto();

-- 3. Rattrapage des fiches existantes (dans l'ordre : la règle la plus sûre d'abord).
with notes as (
  select c.id, string_agg(x->>'note', ' | ') n
    from public.contacts c, jsonb_array_elements(case when jsonb_typeof(c.touches) = 'array' then c.touches else '[]'::jsonb end) x
   where c.origine is null
   group by c.id
)
update public.contacts c set origine = 'fullenrich'
  from notes where notes.id = c.id and notes.n ~* 'full ?enrich';

-- Domaine cherché avec FullEnrich (journal du connecteur), fiche créée dans les 2 jours.
update public.contacts c set origine = 'fullenrich', origine_detail = 'recherche FullEnrich sur ' || l.dom
  -- Le résumé du journal peut être coupé : on lit le domaine au texte, sans le décoder en JSON.
  from (select lower(substring(summary from '"domaine":"([^"]+)"')) dom, at from public.mcp_log
         where ok and tool in ('trouver_emails_marque', 'trouver_email_personne')) l
 where c.origine is null and coalesce(l.dom, '') <> ''
   and lower(split_part(c.email, '@', 2)) = l.dom
   and c.created_at between l.at and l.at + interval '2 days';

-- « Trouver des contacts » de la page Contacts (FullEnrich) : fiche cyan avec poste, nom et
-- LinkedIn, sans trace dans le journal du connecteur.
update public.contacts c set origine = 'fullenrich', origine_detail = 'Trouver des contacts (app)'
 where c.origine is null and c.tone = 'cyan' and c.linkedin is not null and c.role is not null and c.person is not null
   and c.creator is null and coalesce(c.tag, '') not in ('File d''envoi', 'Lead site')
   and not exists (select 1 from public.mcp_log l
                    where l.ok and coalesce(c.email, '') <> '' and position(lower(c.email) in lower(l.summary)) > 0);

-- Note « Acquisition JJ/MM : … » (prospection de Claude), sans « Source : ».
with acq as (
  select c.id, (select substring(x->>'note' from '(?i)acquisition \d{1,2}/\d{1,2}\s*[:.·]\s*([^|]{3,120})')
                  from jsonb_array_elements(case when jsonb_typeof(c.touches) = 'array' then c.touches else '[]'::jsonb end) x
                 where x->>'note' ~* 'acquisition \d{1,2}/\d{1,2}' and x->>'note' !~* 'sources? ?:' limit 1) s
    from public.contacts c where c.origine is null
)
update public.contacts c set origine = 'web', origine_detail = trim(split_part(acq.s, '.', 1))
  from acq where acq.id = c.id and acq.s is not null;

-- Note « Source : … » écrite par la prospection de Claude (annuaires, listes, radar).
with src as (
  select c.id, (select substring(x->>'note' from '(?i)sources? ?: ?([^.|]{3,120})')
                  from jsonb_array_elements(case when jsonb_typeof(c.touches) = 'array' then c.touches else '[]'::jsonb end) x
                 where x->>'note' ~* 'sources? ?:' limit 1) s
    from public.contacts c where c.origine is null
)
update public.contacts c
   set origine = case when src.s ~* '(site|page presse|page contact)' and src.s !~* '(liste|annuaire|radar)' then 'site' else 'web' end,
       origine_detail = trim(src.s)
  from src where src.id = c.id and src.s is not null;

update public.contacts set origine = 'formulaire' where origine is null and tag = 'Lead site';
update public.contacts set origine = 'claude', origine_detail = 'fiche créée à l''envoi d''un mail de prospection'
 where origine is null and tag = 'File d''envoi';
update public.contacts set origine = 'createur' where origine is null and creator is not null;
update public.contacts set origine = lower(public.contact_premier_echange(touches)->>'canal')
 where origine is null and lower(public.contact_premier_echange(touches)->>'canal') in ('instagram', 'linkedin', 'whatsapp');

-- Fiche ajoutée par Claude (ajouter_contact ou ajouter_contacts) : l'adresse est dans le journal.
update public.contacts c set origine = 'claude', origine_detail = coalesce(c.origine_detail, 'site ou recherche web')
 where c.origine is null and coalesce(c.email, '') <> ''
   and exists (select 1 from public.mcp_log l
                where l.ok and l.tool in ('ajouter_contact', 'ajouter_contacts')
                  and position(lower(c.email) in lower(l.summary)) > 0);

-- Premier échange = un mail parti par Claude.
update public.contacts set origine = 'claude', origine_detail = 'site ou recherche web'
 where origine is null and public.contact_premier_echange(touches)->>'note' ilike 'Mail envoyé par l''assistant%';

-- Premier échange = une réponse reçue par mail : la personne nous a écrit.
update public.contacts set origine = 'mail', origine_detail = 'nous a écrit'
 where origine is null and public.contact_premier_echange(touches)->>'kind' = 'reponse'
   and lower(coalesce(public.contact_premier_echange(touches)->>'canal', '')) in ('email', 'mail', '');

-- Avant le connecteur Claude (6 novembre) : l'ancien carnet de l'agence.
update public.contacts set origine = 'import', origine_detail = 'carnet de l''agence avant novembre'
 where origine is null and created_at < '2026-11-06';

update public.contacts set origine = 'app' where origine is null;

-- Contrôle. Attendu : sans_origine = 0, puis la répartition par origine.
select count(*) filter (where origine is null) as sans_origine, count(*) as total from public.contacts;
select origine, count(*) from public.contacts group by 1 order by 2 desc;
