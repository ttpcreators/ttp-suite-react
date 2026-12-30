-- ============================================================================
-- Factures : numéro donné à l'ÉMISSION, jamais au brouillon, suite sans trou
-- Titre Supabase : « Factures · numéro à l'émission, suite sans trou »
-- Reprise de la PR #97 (13/11) sur le main du 1er décembre 2026.
-- ============================================================================
-- Avant : chaque brouillon prenait un numéro dès sa création. Un brouillon jamais émis
-- laissait un trou dans la suite, ce qu'un contrôle relève en premier.
--
-- Règles (les mêmes que l'app et Alfred : supabase/functions/_shared/factureNumero.ts) :
-- 1) Un brouillon n'a pas de numéro, d'où qu'il vienne (app, Alfred, ancienne version).
--    Une facture annulée sans avoir jamais été émise n'en a pas non plus.
-- 2) Au passage à « émise » (en attente, payée, en retard), la base donne le numéro suivant
--    de l'année en cours, heure de Paris : « AAAA-NNN ». Le 1er janvier, la suite repart à
--    AAAA-001. Verrou : deux émissions en même temps ne prennent jamais le même numéro.
--    Le numéro éventuellement envoyé par l'app est ignoré : c'est toujours la base qui décide.
-- 3) Une facture émise garde son numéro et ne redevient jamais un brouillon : elle s'annule
--    (statut « annulee »). Un numéro faux se corrige par « Changer le numéro », jamais autrement
--    (fonction facture_changer_numero, sql/2026-12-30-factures-figees.sql).
--    La suppression d'une facture émise est déjà refusée (invoices_no_delete, 01/11).
-- 4) Réintégration : une facture insérée déjà numérotée et pas en brouillon (restauration
--    d'une sauvegarde par exemple) garde son numéro (le numéro unique invoices_ref_unique
--    empêche un doublon).
--    Resserré ensuite aux restaurations sans compte connecté : après une relance de ce
--    fichier, relancer 2026-12-30-factures-numero-par-la-base.sql.
-- 5) Les brouillons existants libèrent le numéro qu'ils bloquaient : ils n'ont jamais été
--    émis. AUCUNE facture émise (en attente, payée, en retard, annulée) n'est touchée,
--    supprimée ni renumérotée.
--
-- AVANT DE LANCER : vérifier qu'aucun des brouillons numérotés n'a été envoyé à un client
-- (PDF parti à la main avec son numéro). Liste :
--   select ref, party, created_at::date from public.invoices
--    where coalesce(status, 'brouillon') = 'brouillon' and coalesce(trim(ref), '') <> '' order by ref;
-- Si l'un d'eux est parti, le passer d'abord « En attente » dans l'app (il garde alors son
-- numéro), puis lancer ce script.
--
-- Ordre de mise en ligne : fusion de la PR (l'app marche sans ce SQL : elle donne alors
-- elle-même le numéro à l'émission), puis CE SQL le jour même, puis déploiement de ttp-mcp.
-- Relançable sans risque.
-- ============================================================================

create or replace function public.invoices_numero_emission()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  emise_avant boolean := tg_op = 'UPDATE'
    and coalesce(old.status, 'brouillon') <> 'brouillon'
    and coalesce(trim(old.ref), '') <> '';
  y text;
  n int;
begin
  -- 3) Facture déjà émise : numéro figé, jamais de retour au brouillon.
  if emise_avant then
    if coalesce(new.status, 'brouillon') = 'brouillon' then
      raise exception 'Facture % émise : elle ne redevient pas un brouillon (annule-la).', old.ref
        using errcode = '42501';
    end if;
    if coalesce(trim(new.ref), '') = '' then
      new.ref := old.ref;
    elsif new.ref is distinct from old.ref
      and coalesce(current_setting('ttp.facture_numero', true), '') <> old.id::text then
      -- Seule facture_changer_numero pose ce réglage, le temps de sa correction.
      raise exception 'Facture % émise : son numéro se corrige avec « Changer le numéro ».', old.ref
        using errcode = '42501';
    end if;
    return new;
  end if;

  -- 1) Brouillon : jamais de numéro.
  if coalesce(new.status, 'brouillon') = 'brouillon' then
    new.ref := null;
    return new;
  end if;

  -- 4) Réintégration d'une facture déjà numérotée (insertion seulement).
  if tg_op = 'INSERT' and coalesce(trim(new.ref), '') <> '' then
    return new;
  end if;

  -- 1) Annulée sans avoir été émise : pas de numéro.
  if new.status not in ('attente', 'payee', 'retard') then
    new.ref := null;
    return new;
  end if;

  -- 2) Émission : numéro suivant de l'année (heure de Paris), sous verrou.
  perform pg_advisory_xact_lock(hashtext('public.invoices.ref'));
  y := to_char(now() at time zone 'Europe/Paris', 'YYYY');
  select coalesce(max(substring(i.ref from '^\d{4}-(\d+)$')::int), 0) + 1 into n
    from public.invoices i
   where i.ref ~ ('^' || y || '-\d+$')
     and i.id <> new.id;
  new.ref := y || '-' || lpad(n::text, 3, '0');
  return new;
end $$;
revoke execute on function public.invoices_numero_emission() from public, anon, authenticated;

drop trigger if exists invoices_numero_emission on public.invoices;
create trigger invoices_numero_emission before insert or update on public.invoices
  for each row execute function public.invoices_numero_emission();

-- 5) Les brouillons existants libèrent leur numéro (jamais une facture émise).
update public.invoices
   set ref = null
 where coalesce(status, 'brouillon') = 'brouillon'
   and coalesce(trim(ref), '') <> '';

-- Contrôle. Attendu : déclencheur = 1 ; brouillons numérotés = 0 ; factures émises sans
--   numéro = 0 ; prochain numéro = dernier numéro émis + 1. Les trous anciens ne se comblent
--   pas (l'ordre chronologique serait cassé) : les noter avec leur explication pour le comptable.
with annee as (select to_char(now() at time zone 'Europe/Paris', 'YYYY') as y),
nums as (
  select substring(i.ref from '^\d{4}-(\d+)$')::int as n
    from public.invoices i, annee
   where i.ref ~ ('^' || annee.y || '-\d+$')
)
select 'déclencheur' as quoi, count(*)::text as valeur from pg_trigger where tgname = 'invoices_numero_emission'
union all
select 'brouillons numérotés', count(*)::text from public.invoices
 where coalesce(status, 'brouillon') = 'brouillon' and coalesce(trim(ref), '') <> ''
union all
select 'factures émises sans numéro', count(*)::text from public.invoices
 where status in ('attente', 'payee', 'retard') and coalesce(trim(ref), '') = ''
union all
select 'prochain numéro', (select y from annee) || '-' || lpad((coalesce(max(n), 0) + 1)::text, 3, '0') from nums
union all
select 'trous', coalesce(string_agg((select y from annee) || '-' || lpad(g::text, 3, '0'), ', ' order by g), 'aucun')
  from generate_series((select min(n) from nums), (select max(n) from nums)) g
 where g not in (select n from nums);
