-- ============================================================================
-- Factures : avoirs
-- Titre Supabase : « Factures · avoirs »
-- ============================================================================
-- Une facture envoyée ne s'efface pas : elle s'annule par un avoir, document numéroté qui
-- cite le numéro et la date de la facture. Suite à part, sans trou : « AV-AAAA-NNN ».
-- Avoir total seulement, sur une facture émise et pas payée.
-- N'écrit dans aucune facture existante. Relançable sans risque.
-- À lancer après 2026-12-01-factures-numero-a-lemission.sql.
-- ============================================================================
begin;

create table if not exists public.avoirs (
  id uuid primary key default gen_random_uuid(),
  ref text not null unique,
  invoice_id uuid not null unique references public.invoices(id) on delete restrict,
  invoice_ref text not null,
  date_emission date not null,
  motif text not null default '',
  ht numeric(12,2) not null, tva numeric(12,2) not null, ttc numeric(12,2) not null,
  contenu jsonb not null default '{}'::jsonb,   -- copie de la facture et de l'émetteur, pour un PDF qui ne change plus
  created_at timestamptz not null default now()
);
alter table public.avoirs enable row level security;
revoke all on public.avoirs from anon, authenticated;
grant select on public.avoirs to authenticated;
grant all on public.avoirs to service_role;
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.avoirs;
create policy sans_freelance on public.avoirs as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists avoirs_fondateurs on public.avoirs;
create policy avoirs_fondateurs on public.avoirs for select to authenticated using (public.is_founder());

-- Un avoir émis ne se modifie pas et ne se supprime pas.
create or replace function public.avoirs_fige()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  raise exception 'Avoir % émis : il ne se modifie pas et ne se supprime pas.', old.ref using errcode = '42501';
end $$;
drop trigger if exists avoirs_fige on public.avoirs;
create trigger avoirs_fige before update or delete on public.avoirs
  for each row execute function public.avoirs_fige();

-- Une facture annulée par un avoir reste annulée.
create or replace function public.invoices_avoir_fige()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if old.status = 'annulee' and new.status is distinct from 'annulee'
     and exists (select 1 from public.avoirs a where a.invoice_id = old.id) then
    raise exception 'Facture % annulée par un avoir : elle ne se réactive pas.', old.ref using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.invoices_avoir_fige() from public, anon, authenticated;
drop trigger if exists invoices_avoir_fige on public.invoices;
create trigger invoices_avoir_fige before update of status on public.invoices
  for each row execute function public.invoices_avoir_fige();

-- Avoir total d'une facture émise et pas payée : numéro suivant « AV-AAAA-NNN » (heure de
-- Paris, sous verrou) et facture annulée, en une seule opération. Fondateurs seulement.
create or replace function public.facture_avoir(
  p_invoice uuid, p_motif text, p_ht numeric, p_tva numeric, p_ttc numeric, p_contenu jsonb)
returns public.avoirs language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f public.invoices;
  a public.avoirs;
  jour date := (now() at time zone 'Europe/Paris')::date;
  n int;
begin
  if not public.is_founder() then
    raise exception 'Réservé aux fondateurs.' using errcode = '42501';
  end if;
  select * into f from public.invoices where id = p_invoice for update;
  if not found then raise exception 'Facture introuvable.' using errcode = 'P0002'; end if;
  select * into a from public.avoirs where invoice_id = p_invoice;
  if found then return a; end if;  -- déjà fait (double clic) : le même avoir
  if coalesce(trim(f.ref), '') = '' or coalesce(f.status, 'brouillon') not in ('attente', 'retard', 'annulee') then
    raise exception 'Avoir possible seulement sur une facture émise et pas payée.' using errcode = '22023';
  end if;
  if p_ht is null or p_tva is null or p_ttc is null or p_ttc < 0 or round(p_ht + p_tva, 2) <> round(p_ttc, 2) then
    raise exception 'Montants de l''avoir incohérents.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.avoirs.ref'));
  select coalesce(max(substring(x.ref from '(\d+)$')::int), 0) + 1 into n
    from public.avoirs x where x.ref like 'AV-' || to_char(jour, 'YYYY') || '-%';
  insert into public.avoirs (ref, invoice_id, invoice_ref, date_emission, motif, ht, tva, ttc, contenu)
  values ('AV-' || to_char(jour, 'YYYY') || '-' || lpad(n::text, 3, '0'), f.id, f.ref, jour,
          left(coalesce(trim(p_motif), ''), 300), p_ht, p_tva, p_ttc, coalesce(p_contenu, '{}'::jsonb))
  returning * into a;
  update public.invoices set status = 'annulee' where id = f.id and status is distinct from 'annulee';
  return a;
end $$;
revoke execute on function public.facture_avoir(uuid, text, numeric, numeric, numeric, jsonb) from public, anon;
grant execute on function public.facture_avoir(uuid, text, numeric, numeric, numeric, jsonb) to authenticated;

commit;

-- Contrôle. Attendu : table = 1 ; déclencheurs = 2 ; avoirs = 0 ; anon ne peut pas appeler la fonction (false).
select (select count(*) from pg_tables where schemaname = 'public' and tablename = 'avoirs') as "table",
       (select count(*) from pg_trigger where tgname in ('avoirs_fige', 'invoices_avoir_fige')) as declencheurs,
       (select count(*) from public.avoirs) as avoirs,
       has_function_privilege('anon', 'public.facture_avoir(uuid, text, numeric, numeric, numeric, jsonb)', 'execute') as anon;
