-- ============================================================================
-- 2027-01-01 : les résumés des appels de Marc (Duo Calls App), lus par deux comptes seulement.
-- ----------------------------------------------------------------------------
-- `appels_resumes` : le résumé et les moments clés d'un appel, déposés par Alfred. Jamais le texte entier.
-- `appels_lecteurs` : les comptes qui ont le droit de les lire, Marc et Gianni. Trois comptes ont le niveau
--   fondateur : ce niveau ne suffit donc pas. La liste ne se lit et ne se change que dans le SQL Editor.
-- L'app lit seulement. Rien pour un membre, un créateur, un freelance, un visiteur ou l'autre fondateur.
-- Ajoute deux tables et deux fonctions. Aucune donnée existante ne change. Relançable sans risque.
-- ============================================================================
create table if not exists public.appels_lecteurs (
  user_id uuid primary key references public.profiles(user_id) on delete cascade
);
create table if not exists public.appels_resumes (
  -- L'identifiant de l'appel dans Duo Calls App : un appel repris remplace son résumé.
  id         uuid primary key,
  contact    text not null check (char_length(contact) between 1 and 120),
  type       text not null check (type in ('createur', 'marque')),
  creator_id uuid references public.creators(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  marque     text check (marque is null or char_length(marque) <= 120),
  jour       date not null,
  heure      text check (heure is null or heure ~ '^\d{2}:\d{2}$'),
  duree_min  int check (duree_min is null or duree_min between 0 and 1440),
  resume     text not null check (char_length(resume) between 1 and 4000),
  -- [{ a: "12:40", texte }], et [{ qui, quoi, pour }] pour les promesses.
  moments    jsonb not null default '[]'::jsonb check (jsonb_typeof(moments) = 'array' and pg_column_size(moments) < 20000),
  promesses  jsonb not null default '[]'::jsonb check (jsonb_typeof(promesses) = 'array' and pg_column_size(promesses) < 20000),
  a_verifier jsonb not null default '[]'::jsonb check (jsonb_typeof(a_verifier) = 'array' and pg_column_size(a_verifier) < 8000),
  partiel    boolean not null default false,
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now()
);
create index if not exists appels_resumes_jour_idx on public.appels_resumes (jour desc, heure desc);
create index if not exists appels_resumes_createur_idx on public.appels_resumes (creator_id) where creator_id is not null;
create index if not exists appels_resumes_contact_idx on public.appels_resumes (contact_id) where contact_id is not null;

-- Ce compte peut-il lire les appels ? Dans la liste, et toujours fondateur (un accès retiré ferme tout).
create or replace function public.lit_appels() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.appels_lecteurs l join public.profiles p on p.user_id = l.user_id
    where l.user_id = (select auth.uid()) and p.role = 'agency' and p.agency_role = 'founder'
  );
$$;
revoke all on function public.lit_appels() from public, anon;
grant execute on function public.lit_appels() to authenticated, service_role;

alter table public.appels_lecteurs enable row level security;
alter table public.appels_resumes enable row level security;
revoke all on public.appels_lecteurs, public.appels_resumes from anon, authenticated;
grant select on public.appels_resumes to authenticated;
grant all on public.appels_lecteurs, public.appels_resumes to service_role;
drop policy if exists appels_resumes_lecteurs on public.appels_resumes;
create policy appels_resumes_lecteurs on public.appels_resumes for select to authenticated
  using ((select public.lit_appels()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.appels_resumes;
create policy sans_freelance on public.appels_resumes as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.appels_lecteurs;
create policy sans_freelance on public.appels_lecteurs as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Un résumé déposé ou retiré se voit tout de suite (sql/2026-12-31-echanges-rapides.sql).
do $$
begin
  if to_regprocedure('public.compter_tout_de_suite()') is not null then
    drop trigger if exists zz_compter_tout_de_suite on public.appels_resumes;
    create trigger zz_compter_tout_de_suite after insert or update or delete on public.appels_resumes
      for each statement execute function public.compter_tout_de_suite();
    drop trigger if exists zz_compter_tout_de_suite on public.appels_lecteurs;
    create trigger zz_compter_tout_de_suite after insert or update or delete on public.appels_lecteurs
      for each statement execute function public.compter_tout_de_suite();
  end if;
end $$;

-- Les deux lecteurs, une seule fois : les comptes fondateurs dont le nom affiché commence par ces prénoms.
-- Un prénom absent ou porté par deux comptes : la liste reste vide et personne ne lit rien.
do $$
declare marc uuid[]; gianni uuid[];
begin
  if exists (select 1 from public.appels_lecteurs) then return; end if;
  select coalesce(array_agg(user_id) filter (where lower(display_name) ~ '^marc\M'), '{}'),
         coalesce(array_agg(user_id) filter (where lower(display_name) ~ '^gianni\M'), '{}')
    into marc, gianni
    from public.profiles where role = 'agency' and agency_role = 'founder';
  if cardinality(marc) = 1 and cardinality(gianni) = 1 then
    insert into public.appels_lecteurs (user_id) values (marc[1]), (gianni[1]);
  else
    raise warning 'appels_lecteurs reste vide : un compte fondateur par prénom attendu (trouvés : % et %).', cardinality(marc), cardinality(gianni);
  end if;
end $$;

-- Contrôle : attendu « Gianni, Marc » (les prénoms affichés), 2, 1, 3, 0, 0.
select
  (select string_agg(split_part(p.display_name, '.', 1), ', ' order by p.display_name)
     from public.appels_lecteurs l join public.profiles p on p.user_id = l.user_id) as lecteurs,
  (select count(*) from pg_class where oid in ('public.appels_lecteurs'::regclass, 'public.appels_resumes'::regclass) and relrowsecurity) as protegees,
  (select count(*) from information_schema.role_table_grants
     where table_schema = 'public' and table_name in ('appels_lecteurs', 'appels_resumes') and grantee = 'authenticated') as droits_compte_connecte,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('appels_lecteurs', 'appels_resumes')) as regles,
  (select count(*) from information_schema.role_table_grants
     where table_schema = 'public' and table_name in ('appels_lecteurs', 'appels_resumes') and grantee = 'anon') as acces_public_attendu_0,
  (select count(*) from public.appels_resumes) as resumes_attendu_0;
