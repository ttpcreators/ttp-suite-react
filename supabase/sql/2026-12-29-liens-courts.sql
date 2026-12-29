-- ============================================================================
-- 2026-12-29-liens-courts.sql : les liens envoyés par l'agence, propres et courts
-- ----------------------------------------------------------------------------
-- Demande de Marc (29/12) : aucun lien « qui fait peur ». Un fichier partagé ou une connexion
-- (Gmail, Instagram) part avec app.ttpcreators.pro/document/?contrat-halto-3fa9c1d27b60 au lieu
-- d'une adresse supabase.co et de son long jeton. Voir _shared/lienCourt.ts, fonction `lien`.
--
-- Le code (48 bits au hasard) est tiré par la base, jamais choisi. Tout lien a une fin : 31 jours
-- au plus. L'app ne crée et ne lit que des liens de fichiers ; les liens de connexion (`cible` y
-- est un jeton signé) sont écrits et lus par le serveur seul. Aucun accès sans connexion : la page
-- publique passe par la fonction. Relançable sans risque.
-- ============================================================================
create table if not exists public.liens_courts (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  type       text not null default 'fichier' check (type in ('fichier', 'gmail', 'instagram')),
  titre      text not null check (char_length(titre) between 1 and 120),
  bucket     text not null default 'documents' check (bucket in ('documents', 'transferts')),
  cible      text not null check (char_length(cible) between 1 and 2000),
  expire_le  timestamptz not null default now() + interval '7 days',
  cree_par   uuid,
  created_at timestamptz not null default now()
);

create or replace function public.liens_courts_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  -- Les 12 premiers signes d'un uuid v4 sont tous tirés au hasard (la version vient après).
  new.code := left(replace(gen_random_uuid()::text, '-', ''), 12);
  new.expire_le := least(new.expire_le, now() + interval '31 days');
  new.cree_par := auth.uid();
  new.created_at := now();
  return new;
end $$;
revoke execute on function public.liens_courts_garde() from public, anon, authenticated;
drop trigger if exists liens_courts_garde on public.liens_courts;
create trigger liens_courts_garde before insert on public.liens_courts
  for each row execute function public.liens_courts_garde();

alter table public.liens_courts enable row level security;
revoke all on public.liens_courts from anon, authenticated;
grant select, insert on public.liens_courts to authenticated;
grant all on public.liens_courts to service_role;
drop policy if exists liens_courts_lire on public.liens_courts;
create policy liens_courts_lire on public.liens_courts for select to authenticated
  using (type = 'fichier' and (select public.is_agency()) and not (select public.is_freelance()));
drop policy if exists liens_courts_creer on public.liens_courts;
create policy liens_courts_creer on public.liens_courts for insert to authenticated
  with check (type = 'fichier' and bucket = 'documents' and (select public.is_agency()) and not (select public.is_freelance()));

-- Contrôle : la table, 2 règles, aucun accès sans connexion, aucune modification depuis l'app.
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'liens_courts') as table_1,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'liens_courts') as regles_2,
  has_table_privilege('anon', 'public.liens_courts', 'select') as visiteur_lit_non,
  has_table_privilege('authenticated', 'public.liens_courts', 'update') as app_modifie_non;
