-- Les droits écrits dans SETUP.sql suffisent-ils sur un projet Supabase neuf, qui n'en donne plus
-- aucun d'office ? À lancer juste après SETUP.sql, avant tout autre « grant ». Échoue sinon.
do $$
declare
  manque text;
begin
  select string_agg(quoi, ', ' order by quoi) into manque from (
    -- Une règle d'accès ne sert à rien si le compte n'a pas le droit de toucher la table.
    select distinct format('compte connecté : %s sur %s.%s', c.cmd, p.schemaname, p.tablename) as quoi
      from pg_policies p
      cross join lateral unnest(case p.cmd when 'ALL' then array['SELECT', 'INSERT', 'UPDATE', 'DELETE'] else array[p.cmd] end) c(cmd)
     where p.schemaname in ('public', 'agent') and p.permissive = 'PERMISSIVE'
       and p.roles && array['authenticated', 'public']::name[]
       and not has_table_privilege('authenticated', format('%I.%I', p.schemaname, p.tablename), c.cmd)
       and not (c.cmd <> 'DELETE' and has_any_column_privilege('authenticated', format('%I.%I', p.schemaname, p.tablename), c.cmd))
    union all
    select format('serveur : %s sur public.%s', d.cmd, k.relname)
      from pg_class k cross join unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) d(cmd)
     where k.relnamespace = 'public'::regnamespace and k.relkind in ('r', 'p', 'v')
       and not has_table_privilege('service_role', k.oid, d.cmd)
    union all
    select format('serveur : compteur public.%s', k.relname)
      from pg_class k
     where k.relnamespace = 'public'::regnamespace
       -- « case » : Postgres peut tester le droit avant le genre, et refuse alors une simple table.
       and case when k.relkind = 'S' then not has_sequence_privilege('service_role', k.oid, 'USAGE') else false end
    union all
    select format('serveur : fonction %s', p.oid::regprocedure)
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace and p.prorettype <> 'trigger'::regtype and not has_function_privilege('service_role', p.oid, 'EXECUTE')
  ) x;
  if manque is not null then raise exception 'Droits absents de SETUP.sql : %', manque; end if;
end $$;
