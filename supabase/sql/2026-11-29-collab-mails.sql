-- TITRE : TTP Suite · Mails reliés aux collabs (2026-11-29)
-- ============================================================================
-- Demande de Marc (29 novembre 2026) : chaque fil de mail d'une collab (brief, validation,
-- facture) est rattaché à la bonne collab. La fiche de la collab montre ses mails, et Alfred
-- retrouve la collab d'un fil sans se tromper quand une marque travaille avec plusieurs créateurs.
-- Une ligne par collab et par fil. Agence seulement (les créateurs ne lisent pas cette table).
-- Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

create table if not exists public.collab_mails (
  id         uuid primary key default gen_random_uuid(),
  collab_id  uuid not null references public.collabs(id) on delete cascade,
  boite      text not null check (length(boite) between 1 and 200),
  fil        text not null check (fil ~ '^[A-Za-z0-9]{6,64}$'),
  objet      text check (objet is null or length(objet) <= 300),
  ajoute_par text,
  cree_le    timestamptz not null default now()
);
create unique index if not exists collab_mails_collab_fil_idx on public.collab_mails (collab_id, fil);
create index if not exists collab_mails_fil_idx on public.collab_mails (fil);
alter table public.collab_mails enable row level security;
revoke all on public.collab_mails from anon;
grant select, insert, update, delete on public.collab_mails to authenticated;
drop policy if exists collab_mails_agence on public.collab_mails;
create policy collab_mails_agence on public.collab_mails for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- Contrôle : la table, sa règle et l'index unique.
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'collab_mails') as table_ok,
  (select count(*) from pg_policies where tablename = 'collab_mails') as regles,
  (select count(*) from pg_indexes where indexname = 'collab_mails_collab_fil_idx') as index_unique;
