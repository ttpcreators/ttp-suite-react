-- ============================================================================
-- Factures : le numéro vient toujours de la base, même pour une facture créée déjà émise
-- Titre Supabase : « Factures · numéro toujours donné par la base »
-- ============================================================================
-- L'app iPhone 1.0 embarque l'ancien écran Facturation : une facture peut y être créée
-- directement « En attente », avec un numéro calculé par l'app (le plus grand, toutes années
-- confondues, + 1). La base gardait ce numéro (point 4 du fichier du 1er décembre, prévu pour
-- restaurer une sauvegarde). Sans effet en 2026 ; au 1er janvier 2027, la suite aurait continué
-- (2027-200) au lieu de repartir à 2027-001.
--
-- Maintenant : créée par un compte connecté, une facture émise reçoit le numéro suivant de
-- l'année, quel que soit celui envoyé. Une restauration (SQL Editor ou clé service, donc sans
-- compte connecté) garde le sien. Rien d'autre ne change, aucune facture n'est touchée.
--
-- Remplace la fonction de 2026-12-01-factures-numero-a-lemission.sql : si ce fichier est
-- relancé, relancer celui-ci après. Relançable sans risque. Ne dépend ni d'une fusion ni d'un
-- déploiement : à lancer avant le 1er janvier 2027.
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

  -- 4) Restauration d'une facture déjà numérotée : seulement sans compte connecté (SQL Editor,
  --    clé service). Depuis l'app, le numéro envoyé est ignoré.
  if tg_op = 'INSERT' and coalesce(trim(new.ref), '') <> '' and auth.uid() is null then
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

-- Contrôle : vrai, 1, et le prochain numéro (AAAA-001 au premier de l'année).
select 'numéro envoyé par l''app ignoré' as quoi,
       (pg_get_functiondef('public.invoices_numero_emission()'::regprocedure) like '%auth.uid() is null%')::text as valeur
union all
select 'déclencheur', count(*)::text from pg_trigger where tgname = 'invoices_numero_emission'
union all
select 'prochain numéro', y || '-' || lpad((coalesce(max(substring(i.ref from '^\d{4}-(\d+)$')::int), 0) + 1)::text, 3, '0')
  from (select to_char(now() at time zone 'Europe/Paris', 'YYYY') as y) a
  left join public.invoices i on i.ref ~ ('^' || a.y || '-\d+$')
 group by y;
