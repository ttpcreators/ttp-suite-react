-- ============================================================================
-- 2027-01-01-suivi-liens.sql : savoir quel contact ouvre les liens qu'on lui envoie
-- ----------------------------------------------------------------------------
-- Demande de Gianni, avec l'accord de Marc (1er janvier 2027) : pour chaque personne à qui l'agence
-- écrit, savoir si elle a ouvert le media kit (de l'agence ou d'un créateur) ou la page de vente, même
-- des mois après. Remplace le choix du 16 décembre (compteur sans nom, qui continue à côté).
--
-- 1. suivi_contacts : un code par adresse, tiré au hasard par la base (48 bits). Le lien envoyé finit
--    par « ?c=<code> ». Il ne contient ni nom ni adresse.
-- 2. suivi_liens : quelles pages lui ont été envoyées, quand, combien de fois.
-- 3. suivi_ouvertures : quelle page, quand. Une ligne par demi-heure au plus.
-- Rien d'autre : ni adresse IP, ni appareil, ni cookie, ni page d'origine.
--
-- La personne peut refuser (page /confidentialite/ du site) : ses ouvertures sont effacées et ses
-- prochains liens partent sans code. Tout s'efface 13 mois après le dernier envoi ou la dernière
-- ouverture ; seul un refus est gardé, pour continuer à le respecter.
-- Les codes ne sont écrits que par le serveur. Un visiteur ne peut rien lire : ses deux fonctions ne
-- répondent jamais rien. Relançable sans risque.
-- ============================================================================
create table if not exists public.suivi_contacts (
  code       text primary key check (code ~ '^[0-9a-f]{12}$'),
  email      text not null unique check (email = lower(email) and char_length(email) between 3 and 320),
  refus_le   timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.suivi_liens (
  code          text not null references public.suivi_contacts(code) on delete cascade,
  page          text not null check (page ~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$'),
  premier_envoi timestamptz not null default now(),
  dernier_envoi timestamptz not null default now(),
  envois        int not null default 1,
  primary key (code, page)
);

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
alter table public.suivi_liens enable row level security;
alter table public.suivi_ouvertures enable row level security;
revoke all on public.suivi_contacts, public.suivi_liens, public.suivi_ouvertures from anon, authenticated;
grant select on public.suivi_contacts, public.suivi_liens, public.suivi_ouvertures to authenticated;
grant all on public.suivi_contacts, public.suivi_liens, public.suivi_ouvertures to service_role;
drop policy if exists suivi_contacts_lire on public.suivi_contacts;
create policy suivi_contacts_lire on public.suivi_contacts for select to authenticated using ((select public.is_agency()));
drop policy if exists suivi_liens_lire on public.suivi_liens;
create policy suivi_liens_lire on public.suivi_liens for select to authenticated using ((select public.is_agency()));
drop policy if exists suivi_ouvertures_lire on public.suivi_ouvertures;
create policy suivi_ouvertures_lire on public.suivi_ouvertures for select to authenticated using ((select public.is_agency()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.suivi_contacts;
create policy sans_freelance on public.suivi_contacts as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.suivi_liens;
create policy sans_freelance on public.suivi_liens as restrictive for all to authenticated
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
  insert into public.suivi_liens as l (code, page)
    select c.code, p.page
      from public.suivi_contacts c, (select distinct unnest(p_pages[1:20]) as page) p
     where c.code = p_code and c.refus_le is null and p.page ~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$'
    on conflict (code, page) do update set dernier_envoi = now(), envois = l.envois + 1;
  delete from public.suivi_contacts c
   where c.refus_le is null and c.created_at < now() - interval '13 months'
     and not exists (select 1 from public.suivi_liens l where l.code = c.code and l.dernier_envoi >= now() - interval '13 months')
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
  -- Seulement si un mail est vraiment parti avec ce code.
  if not exists (select 1 from public.suivi_contacts c join public.suivi_liens l on l.code = c.code where c.code = p_code and c.refus_le is null) then return; end if;
  if (select count(*) from public.suivi_ouvertures where code = p_code and ouvert_le > now() - interval '1 day') >= 40 then return; end if;
  insert into public.suivi_ouvertures (code, page, tranche)
    values (p_code, p_page, floor(extract(epoch from now()) / 1800)::bigint)
    on conflict do nothing;
end $$;
revoke all on function public.lien_ouvert(text, text) from public, anon, authenticated;
grant execute on function public.lien_ouvert(text, text) to anon, authenticated, service_role;

-- La personne refuse : tout ce qui a été compté s'efface, et ses prochains liens partent sans code.
create or replace function public.lien_refus(p_code text) returns void
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(p_code, '') !~ '^[0-9a-f]{12}$' then return; end if;
  update public.suivi_contacts set refus_le = coalesce(refus_le, now()) where code = p_code;
  delete from public.suivi_ouvertures where code = p_code;
  delete from public.suivi_liens where code = p_code;
end $$;
revoke all on function public.lien_refus(text) from public, anon, authenticated;
grant execute on function public.lien_refus(text) to anon, authenticated, service_role;

-- Une ligne par contact et par page : envoyée quand, ouverte ou non, combien de fois. Une page ouverte
-- sans avoir été envoyée (un créateur vu depuis le media kit de l'agence) a aussi sa ligne.
-- security_invoker : les règles d'accès des tables s'appliquent à celui qui lit.
drop view if exists public.suivi_resume;
create view public.suivi_resume with (security_invoker = true) as
  select c.email, p.page, l.premier_envoi, l.dernier_envoi, coalesce(l.envois, 0) as envois,
         coalesce(o.fois, 0)::int as ouvertures, o.premiere, o.derniere
    from public.suivi_contacts c
    join (select code, page from public.suivi_liens union select code, page from public.suivi_ouvertures) p on p.code = c.code
    left join public.suivi_liens l on l.code = p.code and l.page = p.page
    left join (select code, page, count(*) as fois, min(ouvert_le) as premiere, max(ouvert_le) as derniere
                 from public.suivi_ouvertures group by code, page) o on o.code = p.code and o.page = p.page;
revoke all on public.suivi_resume from anon, authenticated;
grant select on public.suivi_resume to authenticated, service_role;

-- Les échanges rapides entre appareils, si leur fichier est déjà passé (sql/2026-12-31-echanges-rapides.sql).
do $$
declare
  t text;
begin
  if to_regprocedure('public.compter_tout_de_suite()') is not null then
    foreach t in array array['suivi_contacts', 'suivi_liens', 'suivi_ouvertures'] loop
      execute format('drop trigger if exists %I on public.%I', 'zz_compter_tout_de_suite', t);
      execute format('create trigger %I after insert or update or delete on public.%I for each statement execute function public.compter_tout_de_suite()', 'zz_compter_tout_de_suite', t);
    end loop;
  end if;
end $$;

-- Contrôle : attendu 3, 6, false, false, true, false, false.
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('suivi_contacts', 'suivi_liens', 'suivi_ouvertures')) as tables_3,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('suivi_contacts', 'suivi_liens', 'suivi_ouvertures')) as regles_6,
  has_table_privilege('anon', 'public.suivi_contacts', 'select') as visiteur_lit_non,
  has_table_privilege('authenticated', 'public.suivi_ouvertures', 'insert') as app_ecrit_non,
  has_function_privilege('anon', 'public.lien_ouvert(text, text)', 'execute') as visiteur_ouvre_oui,
  has_function_privilege('anon', 'public.suivi_code(text)', 'execute') as visiteur_code_non,
  has_table_privilege('anon', 'public.suivi_resume', 'select') as visiteur_resume_non;
