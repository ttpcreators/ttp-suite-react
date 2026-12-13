-- ============================================================================
-- 2026-12-13 : écriture conditionnelle d'une clé du blob agence.
-- Titre Supabase : « Écriture conditionnelle 2026-12-13 »
-- Lot 7 des « 20 idées du 13 décembre », idée 4 : plus d'écrasement entre Marc et Gianni.
-- ----------------------------------------------------------------------------
-- app_state_set remplace une clé entière : si deux postes changent la même clé presque en
-- même temps, le second efface le changement du premier. app_state_set_si n'écrit que si
-- la clé vaut ENCORE, en base, ce que le poste avait lu (p_avant) ; sinon elle n'écrit rien
-- et renvoie la valeur actuelle :
--   {"ok": true}                      écrit ;
--   {"ok": false, "actuel": <valeur>} refusé, la base a une autre version.
-- L'app réapplique alors sa modification sur cette version (listes, réglages changés par
-- petites touches : src/lib/ecritureConditionnelle.ts), ou recharge le réglage et prévient
-- en une ligne (formulaires). Absente, null JSON ou NULL SQL comptent pour « pas de
-- valeur ». La comparaison est celle de jsonb (l'ordre des clés d'un objet ne compte pas).
--
-- Mêmes droits que app_state_set : RLS de module_rows (agence seule), clés « argent »
-- (app_finance_key) rangées dans la ligne '__finance_state__', réservées aux fondateurs.
-- Additif : rien d'autre ne change. L'app, en ligne avant ce SQL, écrit comme avant
-- (app_state_set) tant que la fonction n'existe pas. Peut être relancé sans risque.
-- Retour : 2026-12-13-ecriture-conditionnelle-retour.sql (retire la fonction).
-- ============================================================================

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

notify pgrst, 'reload schema';

-- ----------------------------------------------------------------------------
-- Contrôle : une ligne, toutes les colonnes à true.
--   fonction : la fonction existe ;
--   droits   : un compte connecté peut l'appeler, un visiteur non ;
--   invoker  : elle s'exécute avec les droits de l'appelant (RLS respectée).
-- ----------------------------------------------------------------------------
select
  exists (select 1 from pg_proc where proname = 'app_state_set_si' and pronamespace = 'public'::regnamespace) as fonction,
  has_function_privilege('authenticated', 'public.app_state_set_si(text, jsonb, jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.app_state_set_si(text, jsonb, jsonb)', 'execute') as droits,
  (select not prosecdef from pg_proc where proname = 'app_state_set_si' and pronamespace = 'public'::regnamespace) as invoker;
