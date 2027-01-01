-- ============================================================================
-- 2027-01-01-suivi-liens.sql : savoir quel contact ouvre les liens qu'on lui envoie
-- ----------------------------------------------------------------------------
-- Demande de Gianni, avec l'accord de Marc (1er janvier 2027) : pour chaque personne à qui l'agence
-- écrit, savoir si elle a ouvert le media kit (de l'agence ou d'un créateur) ou la page de vente, même
-- des mois après. Remplace le choix du 16 décembre (compteur sans nom, qui continue à côté).
--
-- 1. suivi_contacts : un code par adresse, tiré au hasard par la base (48 bits). Le lien envoyé finit
--    par « ?c=<code> ». Il ne contient ni nom ni adresse.
-- 2. suivi_envois : chaque envoi, avec la page et la date. C'est ce qui donne un vrai taux par période.
-- 3. suivi_ouvertures : quelle page, quand. Une ligne par demi-heure au plus.
-- Rien d'autre : ni adresse IP, ni appareil, ni cookie, ni page d'origine.
--
-- La personne peut refuser (par mail, ou en bas d'une page de vente) : tout est effacé et ses
-- prochains liens partent sans code. Tout s'efface 13 mois après le dernier envoi ou la dernière
-- ouverture ; seul un refus est gardé, pour continuer à le respecter.
-- Les codes ne sont écrits que par le serveur. Un visiteur ne peut rien lire : sa seule fonction
-- (lien_ouvert) ne répond jamais rien. Relançable sans risque.
-- ============================================================================
create table if not exists public.suivi_contacts (
  code       text primary key check (code ~ '^[0-9a-f]{12}$'),
  email      text not null unique check (email = lower(email) and char_length(email) between 3 and 320),
  refus_le   timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.suivi_envois (
  code      text not null references public.suivi_contacts(code) on delete cascade,
  page      text not null check (page ~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$'),
  envoye_le timestamptz not null default now(),
  primary key (code, page, envoye_le)
);
create index if not exists suivi_envois_date on public.suivi_envois (envoye_le desc);
create index if not exists suivi_envois_page on public.suivi_envois (page);

create table if not exists public.suivi_ouvertures (
  code      text not null references public.suivi_contacts(code) on delete cascade,
  page      text not null check (page ~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$'),
  -- La demi-heure : deux ouvertures rapprochées n'en font qu'une.
  tranche   bigint not null,
  ouvert_le timestamptz not null default now(),
  primary key (code, page, tranche)
);
create index if not exists suivi_ouvertures_date on public.suivi_ouvertures (ouvert_le desc);

-- Droits : l'agence lit, le serveur écrit. Ni créateur, ni freelance, ni visiteur.
alter table public.suivi_contacts enable row level security;
alter table public.suivi_envois enable row level security;
alter table public.suivi_ouvertures enable row level security;
revoke all on public.suivi_contacts, public.suivi_envois, public.suivi_ouvertures from anon, authenticated;
grant select on public.suivi_contacts, public.suivi_envois, public.suivi_ouvertures to authenticated;
grant all on public.suivi_contacts, public.suivi_envois, public.suivi_ouvertures to service_role;
drop policy if exists suivi_contacts_lire on public.suivi_contacts;
create policy suivi_contacts_lire on public.suivi_contacts for select to authenticated using ((select public.is_agency()));
drop policy if exists suivi_envois_lire on public.suivi_envois;
create policy suivi_envois_lire on public.suivi_envois for select to authenticated using ((select public.is_agency()));
drop policy if exists suivi_ouvertures_lire on public.suivi_ouvertures;
create policy suivi_ouvertures_lire on public.suivi_ouvertures for select to authenticated using ((select public.is_agency()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.suivi_contacts;
create policy sans_freelance on public.suivi_contacts as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.suivi_envois;
create policy sans_freelance on public.suivi_envois as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.suivi_ouvertures;
create policy sans_freelance on public.suivi_ouvertures as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Le code d'une adresse (créé au besoin), juste avant l'envoi. null : elle a refusé. Serveur seulement.
create or replace function public.suivi_code(p_email text) returns text
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  e text := lower(btrim(coalesce(p_email, '')));
  c text;
  r timestamptz;
begin
  if e !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' or char_length(e) > 320 then return null; end if;
  -- Les 12 premiers signes d'un uuid v4 : tous tirés au hasard.
  insert into public.suivi_contacts (code, email)
    values (left(replace(gen_random_uuid()::text, '-', ''), 12), e)
    on conflict (email) do nothing;
  select code, refus_le into c, r from public.suivi_contacts where email = e;
  return case when r is null then c end;
end $$;
revoke all on function public.suivi_code(text) from public, anon, authenticated;
grant execute on function public.suivi_code(text) to service_role;

-- Le mail est parti avec ces pages. Serveur seulement. Fait aussi le ménage des 13 mois.
create or replace function public.suivi_envoi(p_code text, p_pages text[]) returns void
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.suivi_envois (code, page)
    select c.code, p.page
      from public.suivi_contacts c, (select distinct unnest(p_pages[1:20]) as page) p
     where c.code = p_code and c.refus_le is null and p.page ~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$'
    on conflict do nothing;
  delete from public.suivi_contacts c
   where c.refus_le is null and c.created_at < now() - interval '13 months'
     and not exists (select 1 from public.suivi_envois l where l.code = c.code and l.envoye_le >= now() - interval '13 months')
     and not exists (select 1 from public.suivi_ouvertures o where o.code = c.code and o.ouvert_le >= now() - interval '13 months');
end $$;
revoke all on function public.suivi_envoi(text, text[]) from public, anon, authenticated;
grant execute on function public.suivi_envoi(text, text[]) to service_role;

-- La page est ouverte (appelée par le site et la page de vente). Ne répond jamais rien : un code
-- inconnu, un refus ou un excès ne se voient pas. 40 ouvertures par code et par jour au plus.
create or replace function public.lien_ouvert(p_code text, p_page text) returns void
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(p_code, '') !~ '^[0-9a-f]{12}$' or coalesce(p_page, '') !~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$' then return; end if;
  if not exists (select 1 from public.suivi_contacts where code = p_code and refus_le is null) then return; end if;
  -- Une vraie page : déjà envoyée à quelqu'un, ou le media kit d'un créateur. Personne n'invente un nom de page.
  if not exists (select 1 from public.suivi_envois where page = p_page)
     and not exists (select 1 from public.creators where 'mediakit/' || lower(coalesce(nullif(mediakit->>'slug', ''), split_part(btrim(name), ' ', 1))) = p_page) then return; end if;
  if (select count(*) from public.suivi_ouvertures where code = p_code and ouvert_le > now() - interval '1 day') >= 40 then return; end if;
  insert into public.suivi_ouvertures (code, page, tranche)
    values (p_code, p_page, floor(extract(epoch from now()) / 1800)::bigint)
    on conflict do nothing;
end $$;
revoke all on function public.lien_ouvert(text, text) from public, anon, authenticated;
grant execute on function public.lien_ouvert(text, text) to anon, authenticated, service_role;

-- La personne refuse : tout ce qui a été compté s'efface, et ses prochains liens partent sans code.
-- Serveur seulement (page de vente), ou à la main après un mail :
--   select public.lien_refus(code) from public.suivi_contacts where email = 'adresse@exemple.fr';
create or replace function public.lien_refus(p_code text) returns void
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(p_code, '') !~ '^[0-9a-f]{12}$' then return; end if;
  update public.suivi_contacts set refus_le = coalesce(refus_le, now()) where code = p_code;
  delete from public.suivi_ouvertures where code = p_code;
  delete from public.suivi_envois where code = p_code;
end $$;
revoke all on function public.lien_refus(text) from public, anon, authenticated;
grant execute on function public.lien_refus(text) to service_role;

-- Une ligne par contact et par page : envoyée quand, ouverte ou non, combien de fois. Une page ouverte
-- sans avoir été envoyée (un créateur vu depuis le media kit de l'agence) a aussi sa ligne.
-- security_invoker : les règles d'accès des tables s'appliquent à celui qui lit.
drop view if exists public.suivi_resume;
create view public.suivi_resume with (security_invoker = true) as
  with e as (select code, page, min(envoye_le) as premier_envoi, max(envoye_le) as dernier_envoi, count(*)::int as envois
               from public.suivi_envois group by code, page),
       o as (select code, page, count(*)::int as ouvertures, min(ouvert_le) as premiere, max(ouvert_le) as derniere
               from public.suivi_ouvertures group by code, page)
  select c.email, page, e.premier_envoi, e.dernier_envoi, coalesce(e.envois, 0) as envois,
         coalesce(o.ouvertures, 0) as ouvertures, o.premiere, o.derniere
    from e full join o using (code, page) join public.suivi_contacts c using (code);
revoke all on public.suivi_resume from anon, authenticated;
grant select on public.suivi_resume to authenticated, service_role;

-- Le bilan d'une période, calculé d'un seul coup par la base : l'app et l'outil ouvertures_liens lisent
-- les mêmes chiffres. Période : du p_du inclus au p_au exclu.
--   envois  : les personnes à qui un lien est parti pendant la période. « Ont ouvert » : après cet envoi,
--             même des mois plus tard. Une personne compte une fois, quel que soit le nombre de mails.
--   visites : ce qui a été ouvert pendant la période, même envoyé avant.
-- p_page : « mediakit/agence », « mediakit/ana » (et « ana-… »), ou « proposition ».
-- Avec les droits de celui qui appelle : un créateur ou un freelance ne reçoit que des zéros.
create or replace function public.suivi_bilan(p_du timestamptz, p_au timestamptz, p_email text default null, p_page text default null, p_ouvert boolean default null, p_limite int default 60)
  returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp
  -- Le calcul s'adapte à chaque période : sans ce réglage, une année de mails prenait plus d'une minute.
  set plan_cache_mode = force_custom_plan as $$
begin
  return (
  with envois as materialized (
    select e.code, c.email, e.page, e.envoye_le
      from public.suivi_envois e join public.suivi_contacts c on c.code = e.code
     where e.envoye_le >= p_du and e.envoye_le < p_au
       and (p_email is null or c.email = lower(btrim(p_email)))
       and (p_page is null or e.page = p_page or e.page like p_page || '-%' or e.page like p_page || '/%')
  ), personnes as materialized (
    select code, email, min(envoye_le) as premier, max(envoye_le) as dernier from envois group by code, email
  ), ouvertures as materialized (
    select o.code, o.page, count(*)::int as fois, min(o.ouvert_le) as premiere, max(o.ouvert_le) as derniere
      from public.suivi_ouvertures o join personnes p on p.code = o.code and o.ouvert_le >= p.premier
     where p_page is null or o.page = p_page or o.page like p_page || '-%' or o.page like p_page || '/%'
     group by o.code, o.page
  ), ouvreurs as materialized (
    select code, sum(fois)::int as fois, min(premiere) as premiere, max(derniere) as derniere from ouvertures group by code
  ), paires as materialized (
    select code, page, min(envoye_le) as premier_envoi, max(envoye_le) as dernier_envoi, count(*)::int as envois from envois group by code, page
  ), pages as (
    select page, count(*)::int as recues, count(o.code)::int as ouvertes from paires left join ouvertures o using (code, page) group by page
  ), semaines as (
    select date_trunc('week', p.premier at time zone 'Europe/Paris')::date as lundi, count(*)::int as personnes, count(o.code)::int as ont_ouvert
      from personnes p left join ouvreurs o using (code) group by 1
  ), choisies as materialized (
    select p.*, o.fois, o.derniere from personnes p left join ouvreurs o using (code)
     where p_ouvert is null or p_ouvert = (o.code is not null)
     order by o.derniere desc nulls last, p.dernier desc, p.email limit greatest(0, least(coalesce(p_limite, 60), 1000))
  ), lignes as (
    select ch.email, ch.derniere as vu, ch.dernier, x.page, x.premier_envoi, x.dernier_envoi, x.envois, 0 as fois, null::timestamptz as premiere, null::timestamptz as derniere
      from choisies ch join paires x using (code)
    union all
    select ch.email, ch.derniere, ch.dernier, y.page, null, null, 0, y.fois, y.premiere, y.derniere
      from choisies ch join ouvertures y using (code)
  ), fusion as (
    select email, vu, dernier, page, max(premier_envoi) as premier_envoi, max(dernier_envoi) as dernier_envoi, max(envois) as envois,
           max(fois) as fois, max(premiere) as premiere, max(derniere) as derniere
      from lignes group by email, vu, dernier, page
  ), detail as (
    select email, vu as derniere, dernier, jsonb_agg(jsonb_build_object('email', email, 'page', page, 'premier_envoi', premier_envoi, 'dernier_envoi', dernier_envoi,
             'envois', envois, 'ouvertures', fois, 'premiere', premiere, 'derniere', derniere) order by derniere desc nulls last, page) as pages
      from fusion group by email, vu, dernier
  ), passage as materialized (
    select c.email, o.page, count(*)::int as fois, max(o.ouvert_le) as derniere
      from public.suivi_ouvertures o join public.suivi_contacts c on c.code = o.code
     where o.ouvert_le >= p_du and o.ouvert_le < p_au
       and (p_email is null or c.email = lower(btrim(p_email)))
       and (p_page is null or o.page = p_page or o.page like p_page || '-%' or o.page like p_page || '/%')
     group by c.email, o.page
  )
  select jsonb_build_object(
    'mails', (select count(*) from (select distinct code, envoye_le from envois) m),
    'personnes', (select count(*) from personnes),
    'ont_ouvert', (select count(*) from ouvreurs),
    'sous_7_jours', (select count(*) from ouvreurs o join personnes p using (code) where o.premiere < p.premier + interval '7 days'),
    'pages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.recues desc, x.page), '[]') from pages x),
    'semaines', (select coalesce(jsonb_agg(to_jsonb(x) order by x.lundi), '[]') from semaines x),
    'liste', (select coalesce(jsonb_agg(d.pages order by d.derniere desc nulls last, d.dernier desc, d.email), '[]') from detail d),
    'visites', (select jsonb_build_object('personnes', count(distinct email), 'fois', coalesce(sum(fois), 0)) from passage),
    'visites_liste', (select coalesce(jsonb_agg(to_jsonb(x) order by x.derniere desc, x.email, x.page), '[]') from (select * from passage order by derniere desc, email, page limit greatest(0, least(coalesce(p_limite, 60), 1000))) x)
  )
  );
end $$;
revoke all on function public.suivi_bilan(timestamptz, timestamptz, text, text, boolean, int) from public, anon, authenticated;
grant execute on function public.suivi_bilan(timestamptz, timestamptz, text, text, boolean, int) to authenticated, service_role;

-- Les échanges rapides entre appareils, si leur fichier est déjà passé (sql/2026-12-31-echanges-rapides.sql).
do $$
declare
  t text;
begin
  if to_regprocedure('public.compter_tout_de_suite()') is not null then
    foreach t in array array['suivi_contacts', 'suivi_envois', 'suivi_ouvertures'] loop
      execute format('drop trigger if exists %I on public.%I', 'zz_compter_tout_de_suite', t);
      execute format('create trigger %I after insert or update or delete on public.%I for each statement execute function public.compter_tout_de_suite()', 'zz_compter_tout_de_suite', t);
    end loop;
  end if;
end $$;

-- Contrôle : attendu 3, 6, false, false, true, false, false, false, false.
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('suivi_contacts', 'suivi_envois', 'suivi_ouvertures')) as tables_3,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('suivi_contacts', 'suivi_envois', 'suivi_ouvertures')) as regles_6,
  has_table_privilege('anon', 'public.suivi_contacts', 'select') as visiteur_lit_non,
  has_table_privilege('authenticated', 'public.suivi_ouvertures', 'insert') as app_ecrit_non,
  has_function_privilege('anon', 'public.lien_ouvert(text, text)', 'execute') as visiteur_ouvre_oui,
  has_function_privilege('anon', 'public.suivi_code(text)', 'execute') as visiteur_code_non,
  has_table_privilege('anon', 'public.suivi_resume', 'select') as visiteur_resume_non,
  has_function_privilege('anon', 'public.suivi_bilan(timestamptz, timestamptz, text, text, boolean, int)', 'execute') as visiteur_bilan_non,
  has_function_privilege('anon', 'public.lien_refus(text)', 'execute') as visiteur_refus_non;
