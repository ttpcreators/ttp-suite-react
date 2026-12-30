-- ============================================================================
-- L'APP PLUS RAPIDE (Marc, 30/12/2026 : « l'app mobile est lente ») : relançable sans risque
-- ----------------------------------------------------------------------------
-- 1. compteurs_tables() : dit quelles tables ont été écrites, sans rien en montrer. L'app ne relit
--    alors que celles-là (src/lib/lectures.ts), au lieu d'une soixantaine de listes à chaque tour.
-- 2. Les règles d'accès « réservé à l'agence » étaient recalculées à CHAQUE ligne lue (168 ms pour
--    compter 2 928 mails). Écrites « (select ...) », elles le sont une fois par requête. Personne ne
--    voit ni n'écrit rien de plus qu'avant : c'est la même question, posée une seule fois.
-- ============================================================================

-- ── 1. Les compteurs ──
-- Une empreinte par table, qui change à chaque ajout, modification ou suppression : ni nombre de
-- lignes, ni contenu. Un créateur n'a pas les tables des agents ; un freelance, un visiteur ou un compte
-- sans rôle, rien.
create or replace function public.compteurs_tables()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when not (select public.is_agency()) and coalesce((select public.my_creator()), '') = '' then null else (
    select jsonb_object_agg(s.schemaname || '.' || s.relname,
                            left(md5((s.n_tup_ins + s.n_tup_upd + s.n_tup_del)::text || (select auth.uid())::text), 10))
      from pg_catalog.pg_stat_all_tables s
     where s.schemaname = 'public' or (s.schemaname = 'agent' and (select public.is_agency()))
  ) end;
$$;
revoke all on function public.compteurs_tables() from public, anon;
grant execute on function public.compteurs_tables() to authenticated;

-- ── 2. Les règles d'accès, calculées une fois par requête ──
do $$
declare
  p record;
  seule constant text := '^(public\.)?is_(agency|founder)\(\)$';
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
     where schemaname in ('public', 'agent') and (qual ~ seule or with_check ~ seule)
  loop
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
      || case when p.qual ~ seule then ' using ((select public.' || regexp_replace(p.qual, '^public\.', '') || '))' else '' end
      || case when p.with_check ~ seule then ' with check ((select public.' || regexp_replace(p.with_check, '^public\.', '') || '))' else '' end;
  end loop;
end $$;

-- Contrôle : « regles_a_chaque_ligne » vaut 0 et « compteurs » vaut true.
select (select count(*) from pg_policies
         where schemaname in ('public', 'agent')
           and (qual ~ '^(public\.)?is_(agency|founder)\(\)$' or with_check ~ '^(public\.)?is_(agency|founder)\(\)$')) as regles_a_chaque_ligne,
       to_regprocedure('public.compteurs_tables()') is not null as compteurs;
