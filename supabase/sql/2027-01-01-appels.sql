-- ============================================================================
-- 2027-01-01 : les appels de Marc (Duo Calls App), résumé et texte entier, lus par deux comptes seulement.
-- ----------------------------------------------------------------------------
-- `appels_resumes` : le compte rendu (l'essentiel, décidé, à faire, à savoir, pas tranché, à vérifier, la suite), déposé par Alfred.
-- `appels_textes` : le texte entier et le débrief de Marc, envoyés par le programme de l'iMac. Il part avec son résumé.
-- `chercher_appels` : les appels dont le texte contient ces mots, et les passages. Mêmes droits que la table.
-- `appels_lecteurs` : les comptes qui ont le droit de les lire, Marc et Gianni. Trois comptes ont le niveau
--   fondateur : ce niveau ne suffit donc pas. La liste ne se lit et ne se change que dans le SQL Editor.
-- L'app lit seulement. Rien pour un membre, un créateur, un freelance, un visiteur ou l'autre fondateur.
-- Ajoute trois tables et deux fonctions. Aucune donnée existante ne change. Relançable sans risque.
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
  presents   text check (presents is null or char_length(presents) <= 300),
  -- L'essentiel, en quelques phrases.
  resume     text not null check (char_length(resume) between 1 and 4000),
  -- Le reste du compte rendu : [{ a: "12:40", texte }], et [{ a, qui, quoi, pour }] pour ce qui est à faire.
  decide      jsonb not null default '[]'::jsonb check (jsonb_typeof(decide) = 'array' and pg_column_size(decide) < 20000),
  promesses   jsonb not null default '[]'::jsonb check (jsonb_typeof(promesses) = 'array' and pg_column_size(promesses) < 20000),
  a_savoir    jsonb not null default '[]'::jsonb check (jsonb_typeof(a_savoir) = 'array' and pg_column_size(a_savoir) < 20000),
  pas_tranche jsonb not null default '[]'::jsonb check (jsonb_typeof(pas_tranche) = 'array' and pg_column_size(pas_tranche) < 20000),
  a_verifier  jsonb not null default '[]'::jsonb check (jsonb_typeof(a_verifier) = 'array' and pg_column_size(a_verifier) < 20000),
  ensuite     text check (ensuite is null or char_length(ensuite) <= 400),
  -- Les marques à démarcher : [{ marque, de }], « de » disant qui en a parlé (createur, marc ou autre).
  pistes     jsonb not null default '[]'::jsonb check (jsonb_typeof(pistes) = 'array' and pg_column_size(pistes) < 8000),
  partiel    boolean not null default false,
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now()
);
-- Le texte, dans une table à part : une liste d'appels ne le lit jamais par mégarde.
create table if not exists public.appels_textes (
  id        uuid primary key references public.appels_resumes(id) on delete cascade,
  texte     text check (texte is null or char_length(texte) <= 1000000),
  debrief   text check (debrief is null or char_length(debrief) <= 20000),
  -- Ce qui manque, en une phrase (« la voix de Nova manque à partir de 2:34 ») ; null : appel complet.
  manque    text check (manque is null or char_length(manque) <= 300),
  maj_le    timestamptz not null default now(),
  -- Sans accents ni majuscules, pour la recherche.
  recherche text generated always as (lower(regexp_replace(normalize(coalesce(debrief, '') || E'\n' || coalesce(texte, ''), NFD), '[\u0300-\u036f]', '', 'g'))) stored,
  check (texte is not null or debrief is not null)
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

-- Les appels dont le texte ou le débrief contient tous ces mots, avec quatre passages au plus (« [12:40] … »).
-- Droits de celui qui cherche (security invoker) : un autre compte ne trouve rien.
create or replace function public.chercher_appels(p_mots text) returns table (id uuid, extraits text[])
  language sql stable security invoker set search_path = '' as $$
  with cherche as (
    select array_agg(distinct m) as mots
    from regexp_split_to_table(lower(regexp_replace(normalize(left(coalesce(p_mots, ''), 120), NFD), '[\u0300-\u036f]', '', 'g')), '[^a-z0-9]+') m
    where char_length(m) >= 2
  )
  select t.id, coalesce((
    select array_agg(x.ligne order by x.n) from (
      select left(l.ligne, 300) as ligne, l.n
      from regexp_split_to_table(t.texte, E'\n') with ordinality l(ligne, n)
      cross join lateral (
        select count(*) as trouves from unnest(c.mots) m
        where strpos(lower(regexp_replace(normalize(l.ligne, NFD), '[\u0300-\u036f]', '', 'g')), m) > 0
      ) k
      where l.ligne like '[%' and k.trouves > 0
      order by k.trouves desc, l.n limit 4
    ) x), '{}')
  from public.appels_textes t, cherche c
  where cardinality(c.mots) > 0 and not exists (select 1 from unnest(c.mots) m where strpos(t.recherche, m) = 0);
$$;
revoke all on function public.chercher_appels(text) from public, anon;
grant execute on function public.chercher_appels(text) to authenticated, service_role;

alter table public.appels_lecteurs enable row level security;
alter table public.appels_resumes enable row level security;
alter table public.appels_textes enable row level security;
revoke all on public.appels_lecteurs, public.appels_resumes, public.appels_textes from anon, authenticated;
grant select on public.appels_resumes, public.appels_textes to authenticated;
grant all on public.appels_lecteurs, public.appels_resumes, public.appels_textes to service_role;
drop policy if exists appels_resumes_lecteurs on public.appels_resumes;
create policy appels_resumes_lecteurs on public.appels_resumes for select to authenticated
  using ((select public.lit_appels()));
drop policy if exists appels_textes_lecteurs on public.appels_textes;
create policy appels_textes_lecteurs on public.appels_textes for select to authenticated
  using ((select public.lit_appels()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.appels_resumes;
create policy sans_freelance on public.appels_resumes as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.appels_textes;
create policy sans_freelance on public.appels_textes as restrictive for all to authenticated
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
    drop trigger if exists zz_compter_tout_de_suite on public.appels_textes;
    create trigger zz_compter_tout_de_suite after insert or update or delete on public.appels_textes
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

-- Contrôle : attendu « Gianni, Marc » (les prénoms affichés), 3, 2, 5, 0, 0.
select
  (select string_agg(split_part(p.display_name, '.', 1), ', ' order by p.display_name)
     from public.appels_lecteurs l join public.profiles p on p.user_id = l.user_id) as lecteurs,
  (select count(*) from pg_class where oid in ('public.appels_lecteurs'::regclass, 'public.appels_resumes'::regclass, 'public.appels_textes'::regclass) and relrowsecurity) as protegees,
  (select count(*) from information_schema.role_table_grants
     where table_schema = 'public' and table_name in ('appels_lecteurs', 'appels_resumes', 'appels_textes') and grantee = 'authenticated') as droits_compte_connecte,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('appels_lecteurs', 'appels_resumes', 'appels_textes')) as regles,
  (select count(*) from information_schema.role_table_grants
     where table_schema = 'public' and table_name in ('appels_lecteurs', 'appels_resumes', 'appels_textes') and grantee = 'anon')
    + has_function_privilege('anon', 'public.chercher_appels(text)', 'execute')::int + has_function_privilege('anon', 'public.lit_appels()', 'execute')::int as acces_public_attendu_0,
  (select count(*) from public.appels_resumes) as resumes_attendu_0;
