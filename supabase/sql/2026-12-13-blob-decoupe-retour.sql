-- ============================================================================
-- 2026-12-13-blob-decoupe-retour.sql : RETOUR ARRIÈRE de 2026-12-13-blob-decoupe.sql
-- ----------------------------------------------------------------------------
-- Remet les cinq clés dans le bloc commun avec leur valeur À JOUR (celle de leur ligne),
-- efface les lignes à part, et remet les fonctions, la RLS et la sauvegarde d'avant.
-- À lancer seulement sur le « oui » de Marc. Marche avant comme après le nettoyage.
-- Après ce fichier, l'app (qui lit le bloc quand la ligne à part n'existe pas) continue
-- de marcher sans rien redéployer.
-- ============================================================================

-- Copie de sauvegarde juste avant (elle contient les lignes à part).
select public.backup_app_state();

begin;

-- 1. Les valeurs des lignes à part reviennent dans le bloc.
do $$
declare
  v_id   uuid;
  v_bloc jsonb;
  r      record;
begin
  select id, coalesce(nullif(a, ''), '{}')::jsonb into v_id, v_bloc
    from public.module_rows
   where module = '__app_state__'
   order by created_at desc
   limit 1
   for update;
  v_bloc := coalesce(v_bloc, '{}'::jsonb);
  -- La ligne à part fait foi : sa valeur revient dans le bloc (ou la clé en sort si la ligne
  -- ne l'a pas).
  for r in select distinct on (module) substr(module, 15) as cle, coalesce(nullif(a, ''), '{}')::jsonb as j
             from public.module_rows
            where module in ('__app_state__:feHistory', '__app_state__:poolTracking', '__app_state__:dmThreadLabels', '__app_state__:diagnosticHistory', '__app_state__:credVault')
            order by module, created_at desc loop
    if r.j ? r.cle then
      v_bloc := jsonb_set(v_bloc, array[r.cle], r.j -> r.cle, true);
    else
      v_bloc := v_bloc - r.cle;
    end if;
  end loop;
  if v_id is null then
    insert into public.module_rows (module, a) values ('__app_state__', v_bloc::text);
  else
    update public.module_rows set a = v_bloc::text where id = v_id;
  end if;
end;
$$;

-- 2. Les fonctions d'écriture, la RLS et la sauvegarde comme avant le 13/12.
create or replace function public.app_state_set(p_key text, p_value jsonb)
returns void
language plpgsql
security invoker              -- respecte la RLS module_rows (agence seule écrit)
set search_path = public
as $$
declare
  v_id     uuid;
  v_module text := case when public.app_finance_key(p_key) then '__finance_state__' else '__app_state__' end;
begin
  if v_module = '__finance_state__' and auth.uid() is not null and not public.is_founder() then
    raise exception 'réservé aux fondateurs' using errcode = '42501';
  end if;
  select id into v_id
    from public.module_rows
   where module = v_module
   order by created_at desc
   limit 1;
  if v_id is null then
    insert into public.module_rows (module, a)
      values (v_module, jsonb_build_object(p_key, coalesce(p_value, 'null'::jsonb))::text);
  else
    update public.module_rows
       set a = jsonb_set(coalesce(nullif(a, ''), '{}')::jsonb, array[p_key], coalesce(p_value, 'null'::jsonb), true)::text
     where id = v_id;
  end if;
end;
$$;
grant execute on function public.app_state_set(text, jsonb) to authenticated;

create or replace function public.app_state_set_si(p_key text, p_value jsonb, p_avant jsonb)
returns jsonb
language plpgsql
security invoker              -- respecte la RLS module_rows (agence seule écrit)
set search_path = public
as $$
declare
  v_id     uuid;
  v_all    jsonb;
  v_module text := case when public.app_finance_key(p_key) then '__finance_state__' else '__app_state__' end;
begin
  if v_module = '__finance_state__' and auth.uid() is not null and not public.is_founder() then
    raise exception 'réservé aux fondateurs' using errcode = '42501';
  end if;
  -- Ligne verrouillée jusqu'à la fin : deux écritures conditionnelles passent l'une après
  -- l'autre, et la seconde voit la valeur écrite par la première.
  select id, coalesce(nullif(a, ''), '{}')::jsonb into v_id, v_all
    from public.module_rows
   where module = v_module
   order by created_at desc
   limit 1
   for update;
  if coalesce(v_all -> p_key, 'null'::jsonb) is distinct from coalesce(p_avant, 'null'::jsonb) then
    return jsonb_build_object('ok', false, 'actuel', coalesce(v_all -> p_key, 'null'::jsonb));
  end if;
  if v_id is null then
    insert into public.module_rows (module, a)
      values (v_module, jsonb_build_object(p_key, coalesce(p_value, 'null'::jsonb))::text);
  else
    -- coalesce : jsonb_set(…, NULL) renverrait NULL et effacerait TOUT le blob (2026-10-15).
    update public.module_rows
       set a = jsonb_set(v_all, array[p_key], coalesce(p_value, 'null'::jsonb), true)::text
     where id = v_id;
  end if;
  return jsonb_build_object('ok', true);
end;
$$;
revoke execute on function public.app_state_set_si(text, jsonb, jsonb) from public, anon;
grant execute on function public.app_state_set_si(text, jsonb, jsonb) to authenticated;

create or replace function public.app_state_merge(p_key text, p_set jsonb, p_remove text[] default '{}')
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id     uuid;
  v_all    jsonb;
  v_cur    jsonb;
  v_module text := case when public.app_finance_key(p_key) then '__finance_state__' else '__app_state__' end;
begin
  if v_module = '__finance_state__' and auth.uid() is not null and not public.is_founder() then
    raise exception 'réservé aux fondateurs' using errcode = '42501';
  end if;
  select id, coalesce(nullif(a, ''), '{}')::jsonb into v_id, v_all
    from public.module_rows
   where module = v_module
   order by created_at desc
   limit 1
   for update;
  v_cur := v_all -> p_key;
  if v_cur is null or jsonb_typeof(v_cur) <> 'object' then v_cur := '{}'::jsonb; end if;
  v_cur := (v_cur - coalesce(p_remove, '{}')) || coalesce(p_set, '{}'::jsonb);
  if v_id is null then
    insert into public.module_rows (module, a) values (v_module, jsonb_build_object(p_key, v_cur)::text);
  else
    update public.module_rows set a = jsonb_set(v_all, array[p_key], v_cur, true)::text where id = v_id;
  end if;
end;
$$;
grant execute on function public.app_state_merge(text, jsonb, text[]) to authenticated;

create or replace function public.app_state_list(p_key text, p_upsert jsonb, p_remove text[] default '{}', p_prepend boolean default false)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id     uuid;
  v_all    jsonb;
  v_cur    jsonb;
  v_out    jsonb := '[]'::jsonb;
  v_new    jsonb := '[]'::jsonb;
  v_el     jsonb;
  v_up     jsonb;
  v_ids    text[];
  v_module text := case when public.app_finance_key(p_key) then '__finance_state__' else '__app_state__' end;
begin
  if v_module = '__finance_state__' and auth.uid() is not null and not public.is_founder() then
    raise exception 'réservé aux fondateurs' using errcode = '42501';
  end if;
  select id, coalesce(nullif(a, ''), '{}')::jsonb into v_id, v_all
    from public.module_rows
   where module = v_module
   order by created_at desc
   limit 1
   for update;
  v_cur := v_all -> p_key;
  if v_cur is null or jsonb_typeof(v_cur) <> 'array' then v_cur := '[]'::jsonb; end if;
  if p_upsert is null or jsonb_typeof(p_upsert) <> 'array' then p_upsert := '[]'::jsonb; end if;
  select coalesce(array_agg(x ->> 'id'), '{}') into v_ids from jsonb_array_elements(p_upsert) x;
  for v_el in select * from jsonb_array_elements(v_cur) loop
    if (v_el ->> 'id') = any(coalesce(p_remove, '{}')) then continue; end if;
    if (v_el ->> 'id') = any(v_ids) then
      select x into v_up from jsonb_array_elements(p_upsert) x where x ->> 'id' = v_el ->> 'id' limit 1;
      v_out := v_out || jsonb_build_array(v_up);
    else
      v_out := v_out || jsonb_build_array(v_el);
    end if;
  end loop;
  for v_up in select * from jsonb_array_elements(p_upsert) loop
    if not exists (select 1 from jsonb_array_elements(v_cur) y where y ->> 'id' = v_up ->> 'id') then
      v_new := v_new || jsonb_build_array(v_up);
    end if;
  end loop;
  v_out := case when p_prepend then v_new || v_out else v_out || v_new end;
  if v_id is null then
    insert into public.module_rows (module, a) values (v_module, jsonb_build_object(p_key, v_out)::text);
  else
    update public.module_rows set a = jsonb_set(v_all, array[p_key], v_out, true)::text where id = v_id;
  end if;
end;
$$;
grant execute on function public.app_state_list(text, jsonb, text[], boolean) to authenticated;

drop policy if exists module_rows_agency on public.module_rows;
create policy module_rows_agency on public.module_rows for all to authenticated
  using (public.is_agency() and (module <> '__finance_state__' or public.is_founder()))
  with check (public.is_agency() and (module <> '__finance_state__' or public.is_founder()));

create or replace function public.backup_app_state()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.app_state_backups (snapshot)
    select (coalesce(nullif(a.a, ''), '{}')::jsonb || coalesce(nullif(f.a, ''), '{}')::jsonb)::text
      from (select a from public.module_rows where module = '__app_state__' and a is not null
             order by created_at desc limit 1) a
      left join lateral (select a from public.module_rows where module = '__finance_state__'
             order by created_at desc limit 1) f on true;
  delete from public.app_state_backups where created_at < now() - interval '30 days';
end;
$$;
revoke execute on function public.backup_app_state() from public, anon, authenticated;

-- 3. Les lignes à part et les fonctions de routage s'en vont.
delete from public.module_rows where module in ('__app_state__:feHistory', '__app_state__:poolTracking', '__app_state__:dmThreadLabels', '__app_state__:diagnosticHistory', '__app_state__:credVault');
drop function if exists public.app_module_fondateurs(text);
drop function if exists public.app_state_module(text);
drop function if exists public.app_cles_a_part();

commit;

notify pgrst, 'reload schema';

-- Contrôle. Attendu : 0 · true.
select
  (select count(*) from public.module_rows where module in ('__app_state__:feHistory', '__app_state__:poolTracking', '__app_state__:dmThreadLabels', '__app_state__:diagnosticHistory', '__app_state__:credVault')) as lignes_a_part,
  (select qual from pg_policies where tablename = 'module_rows' and policyname = 'module_rows_agency')
    like '%__finance_state__%' as rls_d_avant;
