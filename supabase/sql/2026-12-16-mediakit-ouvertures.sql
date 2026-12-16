-- ============================================================================
-- 2026-12-16-mediakit-ouvertures.sql : compteur anonyme des ouvertures de media kits
-- ----------------------------------------------------------------------------
-- Choix de Marc (16/12) : savoir qu'un media kit est ouvert, SANS savoir par qui. Un lien
-- propre à chaque marque demanderait l'accord du visiteur (EDPB, lignes directrices 2/2023,
-- § 49 à 51 ; CNIL, recommandation du 12 mars 2026). Ici, seulement un nombre par créateur et par
-- jour : ni heure, ni adresse IP, ni appareil, ni page d'origine, ni marque.
-- À ne jamais faire : ajouter une colonne qui décrit le visiteur, ou rapprocher ces nombres
-- des envois à une marque (ce ne serait plus une statistique anonyme).
--
-- 1. La table, lue par l'agence seulement ; personne n'y écrit directement.
-- 2. La fonction appelée par le site (clé publique) : ajoute 1 au jour en cours.
--    Garde-fous : créateur publié seulement, 300 par créateur et par jour au plus, et
--    les jours de plus de 13 mois sont effacés.
-- Relançable sans risque.
-- ============================================================================

create table if not exists public.mediakit_ouvertures (
  creator_id uuid not null references public.creators(id) on delete cascade,
  jour date not null,
  n int not null default 0,
  primary key (creator_id, jour)
);
alter table public.mediakit_ouvertures enable row level security;
revoke all on public.mediakit_ouvertures from anon, authenticated;
grant select on public.mediakit_ouvertures to authenticated;
drop policy if exists mediakit_ouvertures_lecture on public.mediakit_ouvertures;
create policy mediakit_ouvertures_lecture on public.mediakit_ouvertures
  for select to authenticated using (public.is_agency());

create or replace function public.mediakit_ouverture(p_nom text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c uuid;
  j date := (now() at time zone 'Europe/Paris')::date;
begin
  if p_nom is null or length(p_nom) > 120 then return; end if;
  select id into c from public.creators
   where name = p_nom and coalesce(status, 'actif') <> 'inactif' order by sort_order limit 1;
  if c is null then return; end if;
  insert into public.mediakit_ouvertures as o (creator_id, jour, n) values (c, j, 1)
    on conflict (creator_id, jour) do update set n = o.n + 1 where o.n < 300;
  delete from public.mediakit_ouvertures where jour < (j - interval '13 months')::date;
end $$;
revoke all on function public.mediakit_ouverture(text) from public, anon, authenticated;
grant execute on function public.mediakit_ouverture(text) to anon;

-- Contrôle : 3 colonnes, une règle de lecture, l'appel ouvert au site seulement.
select
  (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'mediakit_ouvertures') as colonnes,
  (select count(*) from pg_policies where tablename = 'mediakit_ouvertures') as regles,
  has_function_privilege('anon', 'public.mediakit_ouverture(text)', 'execute') as site_peut_compter,
  has_table_privilege('anon', 'public.mediakit_ouvertures', 'select') as site_peut_lire;
