-- ============================================================================
-- 2026-12-28-pages-de-vente.sql : la page de vente privée d'une marque
-- ----------------------------------------------------------------------------
-- Demande de Marc (28/12) : au lieu d'un mail avec des prix, la marque reçoit un lien rien que
-- pour elle (app.ttpcreators.pro/proposition/?p=<jeton>) : l'idée, les créateurs, trois formules,
-- « Je choisis celle-ci ». Voir docs/pages-de-vente.md.
--
-- 1. propositions : une page par marque. `brouillon` se modifie librement (app, Alfred) ;
--    `publie` est la copie que la marque voit, posée par « Mettre en ligne ». Le jeton du lien
--    est tiré par la base (244 bits au hasard), jamais choisi.
-- 2. propositions_suivi : ouvertures (avec l'accord du visiteur seulement : EDPB, lignes
--    directrices 2/2023, § 49 à 51 ; CNIL, recommandation du 12 mars 2026), choix et questions.
--    Écrit par la fonction `proposition` seule. Ni adresse IP, ni appareil, ni cookie.
-- 3. fiches_vente : le dossier de vente d'un créateur (accroche, photo, idée, prix), repris dans
--    chaque nouvelle page.
-- 4. Stockage « pages-vente » : images et vidéos des pages.
-- Aucun accès sans connexion : la page publique passe par la fonction, qui choisit ce qui sort.
-- Relançable sans risque.
-- ============================================================================

create table if not exists public.propositions (
  id          uuid primary key default gen_random_uuid(),
  jeton       text not null unique,
  marque      text not null check (char_length(marque) between 1 and 120),
  contact_id  uuid references public.contacts(id) on delete set null,
  prospect_id uuid references public.prospects(id) on delete set null,
  brouillon   jsonb not null default '{}'::jsonb check (pg_column_size(brouillon) < 200000),
  publie      jsonb check (publie is null or pg_column_size(publie) < 200000),
  publie_le   timestamptz,
  coupe_le    timestamptz,
  version     int not null default 1,
  maj_par     text,
  maj_le      timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
create index if not exists propositions_prospect_idx on public.propositions (prospect_id);
create index if not exists propositions_contact_idx on public.propositions (contact_id);

create table if not exists public.propositions_suivi (
  id             uuid primary key default gen_random_uuid(),
  proposition_id uuid not null references public.propositions(id) on delete cascade,
  type           text not null check (type in ('ouverture', 'choix', 'question')),
  cle            text not null,          -- empêche de compter deux fois la même action
  createur       text,
  formule        text,
  montant        int,                    -- HT, recalculé par le serveur au moment du choix
  detail         jsonb,
  nom            text check (nom is null or char_length(nom) <= 80),
  message        text check (message is null or char_length(message) <= 1000),
  created_at     timestamptz not null default now(),
  unique (proposition_id, cle)
);
create index if not exists propositions_suivi_date_idx on public.propositions_suivi (proposition_id, created_at desc);

create table if not exists public.fiches_vente (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  contenu    jsonb not null default '{}'::jsonb check (pg_column_size(contenu) < 100000),
  version    int not null default 1,
  maj_par    text,
  maj_le     timestamptz not null default now()
);

-- Le jeton est tiré par la base (vide ou d'une autre forme : un nouveau), `version` avance à
-- chaque écriture : deux personnes qui modifient la même page ne s'effacent pas.
create or replace function public.propositions_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(new.jeton, '') !~ '^[0-9a-f]{64}$' then
    new.jeton := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  end if;
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
    new.created_at := old.created_at;
  end if;
  new.maj_le := now();
  return new;
end $$;
revoke execute on function public.propositions_garde() from public, anon, authenticated;
drop trigger if exists propositions_garde on public.propositions;
create trigger propositions_garde before insert or update on public.propositions
  for each row execute function public.propositions_garde();

create or replace function public.fiches_vente_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
  new.maj_le := now();
  return new;
end $$;
revoke execute on function public.fiches_vente_garde() from public, anon, authenticated;
drop trigger if exists fiches_vente_garde on public.fiches_vente;
create trigger fiches_vente_garde before insert or update on public.fiches_vente
  for each row execute function public.fiches_vente_garde();

-- RLS : l'agence seulement (ni créateurs, ni freelances, ni visiteurs).
alter table public.propositions enable row level security;
alter table public.propositions_suivi enable row level security;
alter table public.fiches_vente enable row level security;
revoke all on public.propositions, public.propositions_suivi, public.fiches_vente from anon, authenticated;
grant select, insert, update, delete on public.propositions, public.fiches_vente to authenticated;
grant select, delete on public.propositions_suivi to authenticated;
grant all on public.propositions, public.propositions_suivi, public.fiches_vente to service_role;
drop policy if exists propositions_agence on public.propositions;
create policy propositions_agence on public.propositions for all to authenticated
  using ((select public.is_agency())) with check ((select public.is_agency()));
drop policy if exists propositions_suivi_lire on public.propositions_suivi;
create policy propositions_suivi_lire on public.propositions_suivi for select to authenticated
  using ((select public.is_agency()));
drop policy if exists propositions_suivi_effacer on public.propositions_suivi;
create policy propositions_suivi_effacer on public.propositions_suivi for delete to authenticated
  using ((select public.is_agency()));
drop policy if exists fiches_vente_agence on public.fiches_vente;
create policy fiches_vente_agence on public.fiches_vente for all to authenticated
  using ((select public.is_agency())) with check ((select public.is_agency()));
-- Règle des freelances (sql/2026-12-20-acces-freelance) : aucune lecture directe.
drop policy if exists sans_freelance on public.propositions;
create policy sans_freelance on public.propositions as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.propositions_suivi;
create policy sans_freelance on public.propositions_suivi as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.fiches_vente;
create policy sans_freelance on public.fiches_vente as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Images et vidéos des pages : lues par adresse (nom au hasard), écrites par l'agence.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('pages-vente', 'pages-vente', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists pages_vente_obj_agence on storage.objects;
create policy pages_vente_obj_agence on storage.objects for all to authenticated
  using (bucket_id = 'pages-vente' and (select public.is_agency()) and not (select public.is_freelance()))
  with check (bucket_id = 'pages-vente' and (select public.is_agency()) and not (select public.is_freelance()));

-- Contrôle : 3 tables, 7 règles, aucun accès sans connexion, le stockage en place.
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('propositions', 'propositions_suivi', 'fiches_vente')) as tables_3,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('propositions', 'propositions_suivi', 'fiches_vente')) as regles_7,
  has_table_privilege('anon', 'public.propositions', 'select') as visiteur_lit_non,
  has_table_privilege('authenticated', 'public.propositions_suivi', 'insert') as app_ecrit_suivi_non,
  (select count(*) from storage.buckets where id = 'pages-vente') as stockage_1;
