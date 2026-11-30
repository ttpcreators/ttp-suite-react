-- TITRE : TTP Suite · Rappels du matin aux créateurs (2026-11-30)
-- ============================================================================
-- Chaque matin, au passage de 8 h de `daily-digest`, chaque créateur qui a activé les
-- notifications reçoit au plus UN rappel, le plus urgent : contenu à rendre aujourd'hui ou
-- demain, stats à 7 jours d'un post, brief pas lu depuis 2 jours, stats du mois (du 1er au 3).
-- Règles : supabase/functions/_shared/rappelsCreateurs.ts.
--
--   1. creators.rappels_matin : le créateur peut couper ces rappels (Plus › Réglages ›
--      « Rappels du matin »). Il l'écrit sur SA fiche (règle creators_creator_update ; la garde
--      creators_guard ne bloque que les colonnes de l'agence) ; l'agence peut aussi le régler.
--      Vrai par défaut.
--   2. rappels_createurs : journal des rappels envoyés, un par créateur et par jour (clé
--      primaire) : jamais deux rappels le même jour, même si la fonction tourne deux fois.
--      Écrit par le serveur seulement (rôle service) ; lecture : l'agence, et chaque créateur
--      ses lignes. Aucune écriture depuis l'app.
--
-- Sans ce SQL, rien ne casse : l'interrupteur reste caché dans l'espace créateur, tous les
-- rappels sont actifs, et la fonction n'envoie qu'au passage de 8 h (un seul par jour).
-- Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

alter table public.creators add column if not exists rappels_matin boolean not null default true;

create table if not exists public.rappels_createurs (
  creator    text not null,
  jour       date not null,
  type       text not null check (length(type) between 1 and 40),
  ref        text check (ref is null or length(ref) <= 100),
  created_at timestamptz not null default now(),
  primary key (creator, jour)
);
alter table public.rappels_createurs enable row level security;
revoke all on public.rappels_createurs from anon;
revoke insert, update, delete on public.rappels_createurs from authenticated;
grant select on public.rappels_createurs to authenticated;
drop policy if exists rappels_createurs_lecture on public.rappels_createurs;
create policy rappels_createurs_lecture on public.rappels_createurs for select to authenticated
  using (public.is_agency() or creator = public.my_creator());

-- Contrôle : la colonne (avec son défaut), la table, sa règle de lecture et aucune règle d'écriture.
select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'creators' and column_name = 'rappels_matin') as colonne_ok,
  (select count(*) from public.creators where rappels_matin is distinct from true) as rappels_coupes,
  (select count(*) from information_schema.tables
     where table_schema = 'public' and table_name = 'rappels_createurs') as table_ok,
  (select count(*) from pg_policies where tablename = 'rappels_createurs' and cmd = 'SELECT') as regle_lecture,
  (select count(*) from pg_policies where tablename = 'rappels_createurs' and cmd <> 'SELECT') as regles_ecriture_attendu_0;
