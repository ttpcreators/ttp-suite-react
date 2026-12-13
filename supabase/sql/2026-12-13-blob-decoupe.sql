-- ============================================================================
-- 2026-12-13-blob-decoupe.sql : le gros bloc de l'agence découpé (lot 7, idée 2 du 13/12)
-- ----------------------------------------------------------------------------
-- Le bloc agence (module_rows, ligne '__app_state__') est relu en entier par chaque poste à
-- chaque passage. Cinq clés lourdes ou sensibles en sortent, chacune dans SA ligne
-- ('__app_state__:<clé>', colonne a = {"<clé>": valeur}), lue seulement par sa page :
--   feHistory (Trouver des contacts), poolTracking (Scouting et Sourcing),
--   dmThreadLabels (Messages), diagnosticHistory (Diagnostic),
--   credVault (Accès › E-mails créateurs) : ligne réservée aux fondateurs, comme l'argent.
-- Les fonctions app_state_set, app_state_set_si, app_state_merge et app_state_list rangent
-- d'office chaque clé dans sa ligne : l'app n'a rien à savoir pour écrire.
--
-- Sûreté :
--   0. Une copie de sauvegarde est faite d'abord (app_state_backups), hors transaction.
--   1. Les valeurs sont COPIÉES : rien n'est effacé du bloc. Le nettoyage (retirer les cinq
--      clés du bloc) est un autre fichier, après une semaine sans souci et sur un nouveau
--      « oui » de Marc : 2026-12-20-blob-decoupe-nettoyage.sql.
--   2. Retour arrière : 2026-12-13-blob-decoupe-retour.sql.
-- Avant ce fichier : 2026-12-13-ecriture-conditionnelle.sql (idée 4). Ne plus le rejouer
-- ensuite : il remettrait app_state_set_si sans les lignes à part.
-- L'app et les fonctions (ttp-mcp, ig-sourcing, monthly-backup) lisent la ligne à part si
-- elle existe, sinon le bloc : elles peuvent être en ligne avant ce SQL.
-- ============================================================================

-- 0. Copie de sauvegarde juste avant (elle reste même si la suite échoue).
select public.backup_app_state();

begin;

-- 1. La liste des clés à part et le routage.
-- Clés du blob rangées chacune dans SA ligne ('__app_state__:<clé>', colonne a =
-- {"<clé>": valeur}), lues seulement par leur page (idée 2 du 13/12). Même liste que
-- supabase/functions/_shared/clesAPart.ts (un test vérifie que les deux concordent).
create or replace function public.app_cles_a_part() returns text[]
language sql immutable set search_path = public as $$
  select array['feHistory', 'poolTracking', 'dmThreadLabels', 'diagnosticHistory', 'credVault'];
$$;

-- Ligne où vit une clé : l'argent, une ligne à part, ou le bloc commun.
create or replace function public.app_state_module(p_key text) returns text
language sql immutable set search_path = public as $$
  select case
    when public.app_finance_key(p_key) then '__finance_state__'
    when p_key = any (public.app_cles_a_part()) then '__app_state__:' || p_key
    else '__app_state__'
  end;
$$;

-- Lignes réservées aux fondateurs : l'argent et le coffre des mots de passe.
create or replace function public.app_module_fondateurs(p_module text) returns boolean
language sql immutable set search_path = public as $$
  select p_module in ('__finance_state__', '__app_state__:credVault');
$$;

-- 2. RLS : la ligne du coffre rejoint celle de l'argent, aux seuls fondateurs.
drop policy if exists module_rows_agency on public.module_rows;
create policy module_rows_agency on public.module_rows for all to authenticated
  using (public.is_agency() and (not public.app_module_fondateurs(module) or public.is_founder()))
  with check (public.is_agency() and (not public.app_module_fondateurs(module) or public.is_founder()));

-- 3. Les quatre fonctions d'écriture rangent chaque clé dans sa ligne (le reste ne change pas).
create or replace function public.app_state_set(p_key text, p_value jsonb)
returns void
language plpgsql
security invoker              -- respecte la RLS module_rows (agence seule écrit)
set search_path = public
as $$
declare
  v_id     uuid;
  v_module text := public.app_state_module(p_key);
begin
  if public.app_module_fondateurs(v_module) and auth.uid() is not null and not public.is_founder() then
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
  v_module text := public.app_state_module(p_key);
begin
  if public.app_module_fondateurs(v_module) and auth.uid() is not null and not public.is_founder() then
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
  v_module text := public.app_state_module(p_key);
begin
  if public.app_module_fondateurs(v_module) and auth.uid() is not null and not public.is_founder() then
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
  v_module text := public.app_state_module(p_key);
begin
  if public.app_module_fondateurs(v_module) and auth.uid() is not null and not public.is_founder() then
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

-- 4. Copie de chaque clé dans sa ligne (rien n'est effacé du bloc).
do $$
declare
  v_bloc jsonb;
  v_cle  text;
begin
  -- Bloc verrouillé jusqu'à la fin : une écriture en cours passe avant ou après la copie.
  select coalesce(nullif(a, ''), '{}')::jsonb into v_bloc
    from public.module_rows
   where module = '__app_state__'
   order by created_at desc
   limit 1
   for update;
  v_bloc := coalesce(v_bloc, '{}'::jsonb);
  foreach v_cle in array public.app_cles_a_part() loop
    -- Une ligne déjà là n'est jamais écrasée (le fichier peut être rejoué sans risque).
    if not exists (select 1 from public.module_rows where module = '__app_state__:' || v_cle) then
      insert into public.module_rows (module, a)
        values ('__app_state__:' || v_cle,
                (case when v_bloc ? v_cle then jsonb_build_object(v_cle, v_bloc -> v_cle) else '{}'::jsonb end)::text);
    end if;
  end loop;
end;
$$;

-- 5. Sauvegarde quotidienne : bloc + argent + lignes à part.
create or replace function public.backup_app_state()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Bloc commun + argent + lignes à part (idée 2 du 13/12). Une ligne à part fait foi pour
  -- sa clé : la clé est retirée du bloc, puis remise depuis sa ligne si elle y est. Le
  -- coffre compris : cette table est réservée aux fondateurs.
  insert into public.app_state_backups (snapshot)
    select ((coalesce(nullif(a.a, ''), '{}')::jsonb - coalesce(p.cles, '{}'::text[]))
            || coalesce(nullif(f.a, ''), '{}')::jsonb
            || coalesce(p.valeurs, '{}'::jsonb))::text
      from (select a from public.module_rows where module = '__app_state__' and a is not null
             order by created_at desc limit 1) a
      left join lateral (select a from public.module_rows where module = '__finance_state__'
             order by created_at desc limit 1) f on true
      left join lateral (
        select array_agg(l.cle) as cles,
               jsonb_object_agg(l.cle, l.j -> l.cle) filter (where l.j ? l.cle) as valeurs
          from (select distinct on (module) substr(module, 15) as cle, coalesce(nullif(a, ''), '{}')::jsonb as j
                  from public.module_rows
                 where module = any (select '__app_state__:' || k from unnest(public.app_cles_a_part()) k)
                 order by module, created_at desc) l
      ) p on true;
  delete from public.app_state_backups where created_at < now() - interval '30 days';
end;
$$;
revoke execute on function public.backup_app_state() from public, anon, authenticated;

commit;

notify pgrst, 'reload schema';

-- Contrôle. Attendu : 5 · true · true · true · au moins 1.
select
  (select count(*) from public.module_rows
    where module = any (select '__app_state__:' || k from unnest(public.app_cles_a_part()) k)) as lignes_a_part,
  public.app_state_module('poolTracking') = '__app_state__:poolTracking'
    and public.app_state_module('invoiceDetails') = '__finance_state__'
    and public.app_state_module('notes') = '__app_state__'
    and public.app_module_fondateurs('__app_state__:credVault')
    and not public.app_module_fondateurs('__app_state__:poolTracking') as routage,
  (select bool_and(
     (select coalesce(nullif(a, ''), '{}')::jsonb -> k from public.module_rows
       where module = '__app_state__' order by created_at desc limit 1)
     is not distinct from
     (select coalesce(nullif(a, ''), '{}')::jsonb -> k from public.module_rows
       where module = '__app_state__:' || k order by created_at desc limit 1))
     from unnest(public.app_cles_a_part()) k) as copie_identique,
  (select qual from pg_policies where tablename = 'module_rows' and policyname = 'module_rows_agency')
    like '%app_module_fondateurs%' as rls_coffre,
  (select count(*) from public.app_state_backups where created_at > now() - interval '15 minutes') as sauvegardes_recentes;

-- Taille de chaque ligne (en caractères) : ce que le bloc commun perdra au nettoyage.
select module, length(a) as taille
  from public.module_rows
 where module = '__app_state__' or module = any (select '__app_state__:' || k from unnest(public.app_cles_a_part()) k)
 order by module;
