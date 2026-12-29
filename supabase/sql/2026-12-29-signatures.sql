-- ============================================================================
-- 2026-12-29 : signer et parapher un document dans l'app (demande de Marc).
-- ----------------------------------------------------------------------------
-- `signatures` : la signature et le paraphe de chaque compte, tracés au doigt (des points, pas une
-- image). Chacun lit et change seulement les siens, fondateurs compris : personne ne peut signer
-- avec la signature d'un autre. Le connecteur (outil `signer_document`) lit celle du compte qui
-- appelle ou, pour un agent, celle du compte qui a validé la carte dans l'app ou sur Telegram.
-- Sans ce SQL : la signature reste gardée sur l'appareil, et l'outil d'Alfred le dit.
-- Relançable sans risque.
-- ============================================================================
create table if not exists public.signatures (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  signature  jsonb check (signature is null or pg_column_size(signature) < 60000),
  paraphe    jsonb check (paraphe is null or pg_column_size(paraphe) < 60000),
  maj_le     timestamptz not null default now()
);
alter table public.signatures enable row level security;
revoke all on public.signatures from anon, authenticated;
grant select, insert, update, delete on public.signatures to authenticated;
grant all on public.signatures to service_role;
drop policy if exists signatures_a_soi on public.signatures;
create policy signatures_a_soi on public.signatures for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.signatures;
create policy sans_freelance on public.signatures as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Contrôle : attendu true, 2, 0.
select
  (select relrowsecurity from pg_class where oid = 'public.signatures'::regclass) as protegee,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'signatures') as regles,
  (select count(*) from information_schema.role_table_grants
     where table_schema = 'public' and table_name = 'signatures' and grantee = 'anon') as acces_public_attendu_0;
