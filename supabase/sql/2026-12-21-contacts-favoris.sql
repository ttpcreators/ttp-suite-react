-- ============================================================================
-- Contacts : FAVORIS (21 déc. 2026, demande de Marc).
--
-- Les bons contacts du réseau (talent managers, chefs de projet, marques, agences…),
-- ceux avec qui l'équipe s'entend bien, pour que Marc et Gianni soient raccord.
-- Choix de Marc :
--   - chacun a ses favoris ; la liste montre tout, avec le prénom de qui l'a mis
--     (« Marc », « Gianni », « Marc et Gianni ») ;
--   - en mettant l'étoile, on choisit un type (Talent manager, Chef de projet, Marque,
--     Agence, Média, Autre) : la liste Favoris est rangée par type ;
--   - une note courte facultative (« on s'entend bien », « réactive ») ;
--   - seulement l'agence (et ses agents par le connecteur) : ni créateur, ni freelance.
--
-- Une ligne = un favori d'UN compte sur UN contact. La base pose user_id elle-même
-- (compte connecté) : l'app ne peut pas mettre un favori au nom d'un autre.
-- Relançable. Requête de contrôle à la fin.
-- ============================================================================

create table if not exists public.contact_favoris (
  id         uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type       text not null default 'Autre'
             check (type in ('Talent manager', 'Chef de projet', 'Marque', 'Agence', 'Média', 'Autre')),
  note       text check (note is null or char_length(note) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contact_id, user_id)
);
create index if not exists contact_favoris_contact_idx on public.contact_favoris (contact_id);
create index if not exists contact_favoris_user_idx on public.contact_favoris (user_id);

-- Garde : le compte connecté est toujours l'auteur ; on ne réattribue pas un favori.
-- (La clé service du connecteur, sans auth.uid(), pose user_id elle-même.)
create or replace function public.contact_favoris_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null then
    new.user_id := case when tg_op = 'INSERT' then auth.uid() else old.user_id end;
  end if;
  if tg_op = 'UPDATE' then
    new.contact_id := old.contact_id;
    new.created_at := old.created_at;
  end if;
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.contact_favoris_garde() from public, anon, authenticated;
drop trigger if exists contact_favoris_garde on public.contact_favoris;
create trigger contact_favoris_garde before insert or update on public.contact_favoris
  for each row execute function public.contact_favoris_garde();

-- RLS : l'agence lit tous les favoris ; chacun n'écrit que les siens.
alter table public.contact_favoris enable row level security;
revoke all on public.contact_favoris from anon;
grant select, insert, update, delete on public.contact_favoris to authenticated;
drop policy if exists contact_favoris_lire on public.contact_favoris;
create policy contact_favoris_lire on public.contact_favoris for select to authenticated
  using ((select public.is_agency()));
drop policy if exists contact_favoris_ajouter on public.contact_favoris;
create policy contact_favoris_ajouter on public.contact_favoris for insert to authenticated
  with check ((select public.is_agency()) and user_id = (select auth.uid()));
drop policy if exists contact_favoris_changer on public.contact_favoris;
create policy contact_favoris_changer on public.contact_favoris for update to authenticated
  using ((select public.is_agency()) and user_id = (select auth.uid()))
  with check ((select public.is_agency()) and user_id = (select auth.uid()));
drop policy if exists contact_favoris_retirer on public.contact_favoris;
create policy contact_favoris_retirer on public.contact_favoris for delete to authenticated
  using ((select public.is_agency()) and user_id = (select auth.uid()));
-- Règle des freelances (sql/2026-12-20-acces-freelance) : aucune lecture directe.
drop policy if exists sans_freelance on public.contact_favoris;
create policy sans_freelance on public.contact_favoris as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Contrôle : attendu « 1 · 5 · 1 » (table, politiques, garde).
select (select count(*) from pg_tables where schemaname = 'public' and tablename = 'contact_favoris') as tables,
       (select count(*) from pg_policies where schemaname = 'public' and tablename = 'contact_favoris') as politiques,
       (select count(*) from pg_trigger where tgname = 'contact_favoris_garde') as gardes;
