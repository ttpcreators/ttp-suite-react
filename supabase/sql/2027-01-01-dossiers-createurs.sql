-- ============================================================================
-- 2027-01-01 : le dossier privé de chaque créateur, et ses relevés (demande de Gianni).
-- ----------------------------------------------------------------------------
-- `dossiers_createurs` : l'analyse d'un créateur (façon de parler, formats, tournage, conseils). Lue et
-- écrite par les FONDATEURS seulement : ni le créateur, ni un membre, ni un freelance, ni un visiteur.
-- `releves_createurs` : chaque chiffre relevé à la main sur une capture envoyée à Marc, avec sa date, sa
-- période et son nom exact. Un chiffre sans ligne ici ni relevé automatique ne va pas chez une marque.
-- Ajoute seulement deux tables. Aucune donnée existante ne change. Relançable sans risque.
-- ============================================================================
create table if not exists public.dossiers_createurs (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  contenu    jsonb not null default '{}'::jsonb check (pg_column_size(contenu) < 100000),
  version    int not null default 1,
  maj_par    text check (maj_par is null or char_length(maj_par) <= 80),
  maj_le     timestamptz not null default now()
);
create table if not exists public.releves_createurs (
  id         uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id) on delete cascade,
  reseau     text not null check (reseau in ('instagram', 'tiktok', 'youtube')),
  -- Le nom exact : une vue, un compte touché et une interaction ne se mélangent jamais.
  chiffre    text not null check (chiffre in ('abonnes', 'vues_habituelles', 'vues', 'comptes_touches', 'interactions', 'partages', 'enregistrements', 'vues_story', 'public')),
  valeur     numeric check (valeur is null or valeur >= 0),
  -- Pour « public » : { ages: [{nom, pct}], villes: [...], pays: [...], femmes, hommes }.
  detail     jsonb check (detail is null or pg_column_size(detail) < 8000),
  -- La période écrite sur la capture (« 30 jours ») ; vide : le chiffre du jour.
  periode    text check (periode is null or char_length(periode) <= 40),
  releve_le  date not null,
  capture    text check (capture is null or char_length(capture) <= 300),
  saisi_par  text check (saisi_par is null or char_length(saisi_par) <= 80),
  created_at timestamptz not null default now(),
  check (valeur is not null or detail is not null)
);
create index if not exists releves_createurs_idx on public.releves_createurs (creator_id, chiffre, releve_le desc);

-- `version` avance à chaque écriture : deux personnes qui modifient le même dossier ne s'effacent pas.
create or replace function public.dossiers_createurs_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
  new.maj_le := now();
  return new;
end $$;
revoke execute on function public.dossiers_createurs_garde() from public, anon, authenticated;
drop trigger if exists dossiers_createurs_garde on public.dossiers_createurs;
create trigger dossiers_createurs_garde before insert or update on public.dossiers_createurs
  for each row execute function public.dossiers_createurs_garde();

alter table public.dossiers_createurs enable row level security;
alter table public.releves_createurs enable row level security;
revoke all on public.dossiers_createurs, public.releves_createurs from anon, authenticated;
grant select, insert, update, delete on public.dossiers_createurs, public.releves_createurs to authenticated;
grant all on public.dossiers_createurs, public.releves_createurs to service_role;
drop policy if exists dossiers_createurs_fondateurs on public.dossiers_createurs;
create policy dossiers_createurs_fondateurs on public.dossiers_createurs for all to authenticated
  using ((select public.is_founder())) with check ((select public.is_founder()));
drop policy if exists releves_createurs_fondateurs on public.releves_createurs;
create policy releves_createurs_fondateurs on public.releves_createurs for all to authenticated
  using ((select public.is_founder())) with check ((select public.is_founder()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.dossiers_createurs;
create policy sans_freelance on public.dossiers_createurs as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.releves_createurs;
create policy sans_freelance on public.releves_createurs as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Contrôle : attendu 2, 4, 0.
select
  (select count(*) from pg_class where oid in ('public.dossiers_createurs'::regclass, 'public.releves_createurs'::regclass) and relrowsecurity) as protegees,
  (select count(*) from pg_policies where schemaname = 'public' and tablename in ('dossiers_createurs', 'releves_createurs')) as regles,
  (select count(*) from information_schema.role_table_grants
     where table_schema = 'public' and table_name in ('dossiers_createurs', 'releves_createurs') and grantee = 'anon') as acces_public_attendu_0;
