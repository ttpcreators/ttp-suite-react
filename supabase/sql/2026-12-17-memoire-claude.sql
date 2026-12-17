-- ============================================================================
-- 2026-12-17 : mémoire de travail des sessions Claude (décision de Gianni du 17/12/2026 :
-- « utile pour toi, ça consommera moins de tokens », rien de visible dans l'app).
--   1. regles_agence : les décisions de l'agence, une ligne par règle, avec sa cible et sa date
--      de fin (outils regles, noter_regle, changer_regle du connecteur, ttp-mcp/memoireAgence.ts).
--   2. dm_a_envoyer : les DM Instagram préparés pour Gianni et ce qui est vraiment parti
--      (outils dm_a_envoyer, proposer_dms, dms_traites).
--   3. Fiche du Scouting à jour dès qu'un mail part de la file d'envoi : last_contacted de
--      creator_pool et athlete_pool (le 17/12, 7 fiches contactées n'avaient pas de date).
--   4. Vues des reels gardées dans l'historique des profils (ig_profile_history.vues_max30).
-- Relançable sans risque. Fondateurs seulement (RLS is_founder) pour 1 et 2.
-- Ordre : ce SQL peut passer avant ou après la fusion ; les outils répondent « table pas
-- encore créée » tant qu'il n'est pas appliqué. Requête de contrôle à la fin.
-- ============================================================================

-- 1) Règles de l'agence ------------------------------------------------------------
create table if not exists public.regles_agence (
  id uuid primary key default gen_random_uuid(),
  portee text not null check (portee in ('agence', 'marque', 'createur', 'contact', 'routine')),
  cible text,
  sujet text not null,
  regle text not null,
  debut date,
  fin date,
  decide_par text,
  decide_le date not null default current_date,
  source text,
  close_le date,
  created_at timestamptz not null default now(),
  check (portee = 'agence' or coalesce(trim(cible), '') <> ''),
  check (fin is null or debut is null or fin >= debut)
);
comment on table public.regles_agence is 'Règles de l''agence pour les sessions Claude (outils regles, noter_regle, changer_regle). Pas affiché dans l''app.';
create index if not exists regles_agence_cible_idx on public.regles_agence (lower(cible));
alter table public.regles_agence enable row level security;
drop policy if exists regles_agence_fondateurs on public.regles_agence;
create policy regles_agence_fondateurs on public.regles_agence for all using (public.is_founder()) with check (public.is_founder());
revoke all on public.regles_agence from anon;

-- 2) DM Instagram à envoyer --------------------------------------------------------
create table if not exists public.dm_a_envoyer (
  id uuid primary key default gen_random_uuid(),
  compte text not null check (compte ~ '^[a-z0-9._]{1,30}$'),
  nom text,
  texte text not null,
  priorite smallint not null default 5 check (priorite between 0 and 9),
  source text,
  note text,
  statut text not null default 'a_envoyer' check (statut in ('a_envoyer', 'envoye', 'ecarte')),
  propose_le timestamptz not null default now(),
  traite_le timestamptz
);
comment on table public.dm_a_envoyer is 'DM Instagram préparés par Claude que Gianni copie-colle lui-même (outils dm_a_envoyer, proposer_dms, dms_traites). Pas affiché dans l''app.';
create unique index if not exists dm_a_envoyer_compte_attente_idx on public.dm_a_envoyer (compte) where statut = 'a_envoyer';
create index if not exists dm_a_envoyer_statut_idx on public.dm_a_envoyer (statut, propose_le);
alter table public.dm_a_envoyer enable row level security;
drop policy if exists dm_a_envoyer_fondateurs on public.dm_a_envoyer;
create policy dm_a_envoyer_fondateurs on public.dm_a_envoyer for all using (public.is_founder()) with check (public.is_founder());
revoke all on public.dm_a_envoyer from anon;

-- 3) Fiche du Scouting à jour quand un mail part de la file --------------------------
-- Les adresses sont lues dans envoi_file.destinataires (texte libre : « a@b.fr, c@d.fr »).
-- La date ne recule jamais ; une erreur ne bloque jamais l'envoi (exception when others).
create or replace function public.envoi_file_fiches_contactees() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  adresses text[];
  quand timestamptz := coalesce(new.envoye_at, now());
begin
  if new.statut = 'envoye' and coalesce(old.statut, '') <> 'envoye' then
    select array_agg(distinct lower(m[1])) into adresses
    from regexp_matches(coalesce(new.destinataires, ''), '([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})', 'g') as m;
    if adresses is not null then
      update public.creator_pool set last_contacted = quand
       where lower(trim(email)) = any (adresses) and (last_contacted is null or last_contacted < quand);
      update public.athlete_pool set last_contacted = quand
       where lower(trim(email)) = any (adresses) and (last_contacted is null or last_contacted < quand);
    end if;
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists envoi_file_fiches_contactees on public.envoi_file;
create trigger envoi_file_fiches_contactees after update of statut on public.envoi_file
  for each row execute function public.envoi_file_fiches_contactees();

-- Rattrapage : les mails déjà partis (une seule fois, la date ne recule jamais).
with envois as (
  select lower(m[1]) as adresse, max(coalesce(f.envoye_at, f.created_at)) as quand
  from public.envoi_file f,
       regexp_matches(coalesce(f.destinataires, ''), '([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})', 'g') as m
  where f.statut = 'envoye'
  group by 1
)
update public.creator_pool p set last_contacted = e.quand
from envois e
where lower(trim(p.email)) = e.adresse and (p.last_contacted is null or p.last_contacted < e.quand);

with envois as (
  select lower(m[1]) as adresse, max(coalesce(f.envoye_at, f.created_at)) as quand
  from public.envoi_file f,
       regexp_matches(coalesce(f.destinataires, ''), '([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})', 'g') as m
  where f.statut = 'envoye'
  group by 1
)
update public.athlete_pool p set last_contacted = e.quand
from envois e
where lower(trim(p.email)) = e.adresse and (p.last_contacted is null or p.last_contacted < e.quand);

-- 4) Vues des reels dans l'historique des profils -----------------------------------
-- ig_profiles.data.reelVuesMax30 (le reel le plus vu des 30 derniers jours, champ view_count de
-- Meta) n'est copié que le jour où il a été lu (reelVuesLu), jamais une vieille valeur.
alter table public.ig_profile_history add column if not exists vues_max30 int;
create or replace function public.ig_profiles_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  vues int;
begin
  if new.data is not null and new.data ? 'followers'
     and coalesce((new.data->>'isBrand')::boolean, false) = false
     and not exists (select 1 from public.creator_base_meta m where m.username = new.username and m.excluded) then
    vues := case
      when left(coalesce(new.data->>'reelVuesLu', ''), 10) = to_char(now() at time zone 'Europe/Paris', 'YYYY-MM-DD')
       and coalesce(new.data->>'reelVuesMax30', '') ~ '^[0-9]+(\.[0-9]+)?$'
      then (new.data->>'reelVuesMax30')::numeric::int
    end;
    insert into public.ig_profile_history (username, d, followers, er, vues_max30)
    values (new.username, current_date,
            nullif(new.data->>'followers', '')::numeric::int,
            nullif(new.data->>'er', '')::numeric,
            vues)
    on conflict (username, d) do update set followers = excluded.followers, er = excluded.er,
      vues_max30 = coalesce(excluded.vues_max30, public.ig_profile_history.vues_max30);
  end if;
  return new;
exception when others then
  return new;
end $$;

-- Contrôle -------------------------------------------------------------------------
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name in ('regles_agence', 'dm_a_envoyer')) as tables_creees,
  (select count(*) from pg_trigger where tgname = 'envoi_file_fiches_contactees') as declencheur_envoi,
  (select count(*) from information_schema.columns where table_name = 'ig_profile_history' and column_name = 'vues_max30') as colonne_vues,
  (select count(*) from public.creator_pool p where p.email is not null and p.last_contacted is null
     and exists (select 1 from public.envoi_file f where f.statut = 'envoye' and f.destinataires ilike '%' || lower(trim(p.email)) || '%')) as fiches_contactees_sans_date;
-- Attendu : 2, 1, 1, 0.
