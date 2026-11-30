-- ════════════════════════════════════════════════════════════════════════════
-- « C'est fait » et « Demain » de la page Aujourd'hui, gardés par compte
-- (2026-11-30). Agence (page Aujourd'hui) et créateur (Aujourd'hui de son
-- espace) : ce qu'une personne règle sur son téléphone disparaît aussi sur son
-- ordinateur, et l'inverse. Chacun sa liste : ce que Marc cache ne disparaît pas
-- chez Gianni.
--   page  : 'agence' ou 'createur' (les deux pages gardent des listes séparées) ;
--   item  : l'id de la ligne dans la page (« relance:<id> », « brief-late:<id> »…) ;
--   kind  : 'fait' (« C'est fait », caché ce jour-là) ou 'demain' (caché jusqu'au jour dit) ;
--   day   : 'fait' : le jour où c'est fait ; 'demain' : le jour où la ligne revient ;
--   label : le titre affiché dans « déjà faites ».
-- Sans ce SQL, l'app garde ces gestes sur chaque appareil (localStorage), comme
-- avant, sans erreur visible. Modèle : nav_seen (2026-10-06).
-- RLS : chacun ne lit et n'écrit QUE ses propres lignes (user_id = auth.uid()).
-- Purge : à chaque écriture, les lignes de plus de 14 jours du même compte
-- s'effacent (aucun cron).
-- Idempotent : peut être relancé sans risque. À lancer dans le SQL Editor.
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.today_marks (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page       text not null check (page in ('agence', 'createur')),
  item       text not null check (char_length(item) between 1 and 300),
  kind       text not null check (kind in ('fait', 'demain')),
  day        date not null,
  label      text not null default '' check (char_length(label) <= 300),
  updated_at timestamptz not null default now(),
  primary key (user_id, page, kind, item)
);
alter table public.today_marks enable row level security;
drop policy if exists today_marks_own on public.today_marks;
create policy today_marks_own on public.today_marks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.today_marks from anon;
grant select, insert, update, delete on public.today_marks to authenticated;

-- Date de la dernière écriture, posée par la base.
create or replace function public.today_marks_touch() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists today_marks_touch on public.today_marks;
create trigger today_marks_touch before insert or update on public.today_marks
  for each row execute function public.today_marks_touch();

-- Purge : les vieilles lignes du compte qui écrit (droits de l'appelant, donc RLS).
create or replace function public.today_marks_purge() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null then
    delete from public.today_marks where user_id = auth.uid() and day < current_date - 14;
  end if;
  return null;
end $$;
drop trigger if exists today_marks_purge on public.today_marks;
create trigger today_marks_purge after insert on public.today_marks
  for each statement execute function public.today_marks_purge();
revoke execute on function public.today_marks_touch(), public.today_marks_purge() from public, anon, authenticated;

-- ── Contrôle (attendu : true · true · 1 · 2 · false) ─────────────────────────
select
  to_regclass('public.today_marks') is not null                                              as table_ok,
  (select relrowsecurity from pg_class where oid = 'public.today_marks'::regclass)           as rls_ok,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'today_marks') as regles,
  (select count(*) from pg_trigger where tgrelid = 'public.today_marks'::regclass and not tgisinternal) as declencheurs,
  has_table_privilege('anon', 'public.today_marks', 'select')                                as anon_lit;
