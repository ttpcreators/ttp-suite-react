-- TITRE : TTP Suite · Mail du soir aux créateurs sans notifications (2026-12-29)
-- ============================================================================
-- Quand l'agence fait quelque chose pour un créateur, il reçoit une notification. S'il n'en a
-- pas (aucun appareil, ou aucun n'a répondu), la nouvelle est gardée, et un seul mail la lui dit
-- le soir à 18 h, sauf s'il a ouvert son espace entre-temps.
-- Règles : supabase/functions/_shared/mailDuSoir.ts et mailDuSoirDb.ts.
--
--   1. creators.mail_du_soir : le créateur peut couper ce mail (Plus › Réglages › « Mail du
--      soir »). Il l'écrit sur SA fiche (règle creators_creator_update ; la garde creators_guard
--      ne bloque que les colonnes de l'agence). Vrai par défaut.
--   2. nouvelles_createurs : les nouvelles qu'aucune notification n'a portées. `mail_le` : dite
--      dans un mail ; `vu_le` : il a ouvert son espace avant. Effacées au bout de 30 jours.
--   3. mails_du_soir : un mail par créateur et par jour (clé primaire), jamais deux, même si la
--      fonction tourne deux fois.
--   4. nouvelles_vues() : appelée par l'espace du créateur quand il l'ouvre. Elle ne touche que
--      ses lignes à lui, et ne rend rien.
--
-- Les deux tables sont écrites et lues par le serveur seulement (rôle service) : aucun compte de
-- l'app n'y a accès, ni l'agence, ni un créateur, ni un freelance.
--
-- Sans ce SQL, rien ne casse : rien n'est gardé, aucun mail ne part, l'interrupteur reste caché.
-- Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

alter table public.creators add column if not exists mail_du_soir boolean not null default true;

create table if not exists public.nouvelles_createurs (
  id         uuid primary key default gen_random_uuid(),
  creator    text not null check (length(creator) between 1 and 200),
  genre      text not null check (length(genre) between 1 and 60),
  titre      text not null default '' check (length(titre) <= 300),
  texte      text not null default '' check (length(texte) <= 1000),
  url        text not null default '/' check (length(url) <= 2000),
  nombre     integer not null default 1 check (nombre >= 0),
  qui        text check (qui is null or length(qui) <= 200),
  created_at timestamptz not null default now(),
  vu_le      timestamptz,
  mail_le    timestamptz
);
create index if not exists nouvelles_createurs_a_dire
  on public.nouvelles_createurs (creator, created_at) where mail_le is null and vu_le is null;

create table if not exists public.mails_du_soir (
  creator    text not null,
  jour       date not null,
  nouvelles  integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (creator, jour)
);

alter table public.nouvelles_createurs enable row level security;
alter table public.mails_du_soir enable row level security;
revoke all on public.nouvelles_createurs, public.mails_du_soir from anon, authenticated;
grant all on public.nouvelles_createurs, public.mails_du_soir to service_role;
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.nouvelles_createurs;
create policy sans_freelance on public.nouvelles_createurs as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.mails_du_soir;
create policy sans_freelance on public.mails_du_soir as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

create or replace function public.nouvelles_vues() returns void
  language sql security definer set search_path = public, pg_temp as $$
  update public.nouvelles_createurs set vu_le = now()
  where creator = (select public.my_creator()) and vu_le is null and mail_le is null;
$$;
revoke all on function public.nouvelles_vues() from public, anon;
grant execute on function public.nouvelles_vues() to authenticated;

-- Contrôle : attendu 1, 2, 2, 0, 1, 0.
select
  (select count(*) from information_schema.columns
     where table_schema = 'public' and table_name = 'creators' and column_name = 'mail_du_soir') as colonne,
  (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname in ('nouvelles_createurs', 'mails_du_soir') and c.relrowsecurity) as tables_protegees,
  (select count(*) from pg_policies
     where schemaname = 'public' and tablename in ('nouvelles_createurs', 'mails_du_soir') and policyname = 'sans_freelance') as regles_freelance,
  (select count(*) from information_schema.role_table_grants
     where table_schema = 'public' and table_name in ('nouvelles_createurs', 'mails_du_soir') and grantee in ('anon', 'authenticated')) as acces_app_attendu_0,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'nouvelles_vues' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'execute')) as fonction,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = 'nouvelles_vues' and has_function_privilege('anon', p.oid, 'execute')) as fonction_anon_attendu_0;
