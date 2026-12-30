-- ============================================================================
-- 2026-12-22-regles-acces-rapides.sql : règles d'accès calculées une fois par requête
-- ----------------------------------------------------------------------------
-- Aucun droit ne change, aucune donnée n'est touchée. Tout passe ou rien ne passe : si une
-- table est occupée plus de 5 s, le script s'arrête sans rien changer, il suffit de le relancer.
-- Même bloc à la fin de SETUP.sql.
-- ============================================================================

-- Une policy qui mélange une fonction de rôle et une colonne (« is_agency() or creator =
-- my_creator() ») relance la fonction, donc une lecture de profiles, pour CHAQUE ligne.
-- « (select is_agency()) » ne la calcule qu'une fois par requête : mêmes droits, mesuré sur
-- todos (1 244 lignes) le 22/12/2026 : 52 ms → 0,7 ms. Relançable : ce qui est déjà dans un
-- select n'est pas retouché ; les policies réduites à la seule fonction n'en ont pas besoin.
do $regles$
declare
  p record;
  motif constant text := '(?<!SELECT )(?<![A-Za-z0-9_.])(?:public\.)?(is_agency|is_founder|my_creator)\(\)';
  v_using text;
  v_check text;
begin
  perform set_config('search_path', 'public', true);
  perform set_config('lock_timeout', '5s', true);
  for p in
    select tablename, policyname, qual, with_check from pg_policies
     where schemaname = 'public'
       and ((qual ~ motif and qual !~ '^is_[a-z]+\(\)$')
         or (with_check ~ motif and with_check !~ '^is_[a-z]+\(\)$'))
     order by tablename, policyname
  loop
    v_using := regexp_replace(p.qual, motif, '(select public.\1())', 'g');
    v_check := regexp_replace(p.with_check, motif, '(select public.\1())', 'g');
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || v_using || ')', '')
      || coalesce(' with check (' || v_check || ')', '');
  end loop;
end $regles$;

-- Contrôle. Attendu : 0 (plus aucune règle recalculée ligne par ligne).
select count(*) as regles_lentes from pg_policies
 where schemaname = 'public'
   and ((qual ~ '(?<!SELECT )(?<![A-Za-z0-9_.])(is_agency|is_founder|my_creator)\(\)' and qual !~ '^is_[a-z]+\(\)$')
     or (with_check ~ '(?<!SELECT )(?<![A-Za-z0-9_.])(is_agency|is_founder|my_creator)\(\)' and with_check !~ '^is_[a-z]+\(\)$'));
