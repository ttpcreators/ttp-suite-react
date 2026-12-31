-- ============================================================================
-- DES ÉCHANGES PLUS RAPIDES ENTRE L'APP IPHONE ET LA WEBAPP (Marc, 31/12/2026 : « je veux 0 bug »)
-- ----------------------------------------------------------------------------
-- L'app demande toutes les 10 secondes ce qui a changé (compteurs_tables, sql/2026-12-30-app-plus-rapide.sql).
-- Ces compteurs viennent des statistiques de Postgres, qui ne les publie qu'une dizaine de secondes après
-- une écriture : un changement mettait donc jusqu'à 20 secondes à arriver sur l'autre appareil. Rien ne se
-- perdait, c'était seulement long.
--
-- Ici, chaque écriture demande à Postgres de publier ses compteurs tout de suite. Mesuré sur une base
-- locale, deux appareils côte à côte : 10 secondes au plus, au lieu de 20.
--
-- Aucune donnée, aucun droit et aucune règle d'accès ne changent. Si la demande échoue, l'écriture passe
-- quand même. Relançable sans risque, et l'app marche avec ou sans.
-- Une table créée plus tard n'a pas ce déclencheur : relancer ce fichier le lui donne (sinon, 20 secondes).
-- ============================================================================

create or replace function public.compter_tout_de_suite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_stat_force_next_flush();
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.compter_tout_de_suite() from public, anon, authenticated;

do $$
declare
  t record;
begin
  -- Une table occupée plus de 5 secondes : tout s'arrête sans rien changer, il suffit de relancer.
  perform set_config('lock_timeout', '5s', true);
  for t in
    select n.nspname, c.relname
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and n.nspname in ('public', 'agent')
     order by 1, 2
  loop
    execute format('drop trigger if exists zz_compter_tout_de_suite on %I.%I', t.nspname, t.relname);
    execute format('create trigger zz_compter_tout_de_suite after insert or update or delete on %I.%I for each statement execute function public.compter_tout_de_suite()', t.nspname, t.relname);
  end loop;
end $$;

-- Contrôle : 0 table sans le déclencheur, et « false » (personne ne peut appeler la fonction soi-même).
select (select count(*)
          from pg_catalog.pg_class c
          join pg_catalog.pg_namespace n on n.oid = c.relnamespace
         where c.relkind = 'r' and n.nspname in ('public', 'agent')
           and not exists (select 1 from pg_catalog.pg_trigger g where g.tgrelid = c.oid and g.tgname = 'zz_compter_tout_de_suite')) as tables_oubliees,
       has_function_privilege('authenticated', 'public.compter_tout_de_suite()', 'execute') as appelable;

-- Pour revenir en arrière :
-- drop function public.compter_tout_de_suite() cascade;
