-- ============================================================================
-- Factures : une facture émise ne change plus, et son PDF est gardé
-- Titre Supabase : « Factures · émises, figées »
-- ============================================================================
-- À l'émission, la base garde une copie de tout ce que la facture imprime : client, lignes, dates,
-- émetteur, banque, créateur. Changer plus tard une adresse ou un compte ne la touche plus. Pour la
-- corriger : un avoir, puis une nouvelle facture. Le statut, la date de paiement et la collab restent libres.
--   1. factures_figees : la copie, jamais modifiée ni supprimée, et le chemin de son PDF ;
--   2. facture_figer(id) : fait la copie, juste après l'émission ;
--   3. verrou sur invoices : marque, créateur, montant, échéance, numéro ;
--   4. facture_pdf(id, chemin) : retient le PDF d'une facture ou d'un avoir, une seule fois ;
--   5. dossier factures/ du stockage : fondateurs seulement, sans modification ni suppression ;
--   6. rattrapage : les factures déjà émises, telles qu'elles sont aujourd'hui.
-- N'écrit dans aucune facture existante. Relançable sans risque.
-- À lancer après 2026-12-16-factures-avoirs.sql.
-- ============================================================================
begin;

-- 1) La copie ------------------------------------------------------------------
create table if not exists public.factures_figees (
  invoice_id uuid primary key references public.invoices(id) on delete restrict,
  ref text not null,
  contenu jsonb not null,          -- { issuer, bank, details, brand, creator, creatorLegal } (src/lib/factureHtml.ts)
  figee_at timestamptz not null default now(),
  pdf_path text,                   -- bucket documents, dossier factures/
  pdf_at timestamptz
);
alter table public.factures_figees enable row level security;
revoke all on public.factures_figees from anon, authenticated;
grant select on public.factures_figees to authenticated;
grant all on public.factures_figees to service_role;
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.factures_figees;
create policy sans_freelance on public.factures_figees as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists factures_figees_fondateurs on public.factures_figees;
create policy factures_figees_fondateurs on public.factures_figees for select to authenticated using (public.is_founder());

create or replace function public.factures_figees_garde()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  -- Seule écriture permise : le chemin du PDF, une fois.
  if tg_op = 'UPDATE' and old.pdf_path is null
     and (new.invoice_id, new.ref, new.contenu, new.figee_at) is not distinct from (old.invoice_id, old.ref, old.contenu, old.figee_at) then
    return new;
  end if;
  raise exception 'Facture % émise : sa copie ne se modifie pas et ne se supprime pas.', old.ref using errcode = '42501';
end $$;
drop trigger if exists factures_figees_garde on public.factures_figees;
create trigger factures_figees_garde before update or delete on public.factures_figees
  for each row execute function public.factures_figees_garde();

-- 2) Faire la copie --------------------------------------------------------------
-- Ce que la facture imprime, relu dans la base (jamais envoyé par l'app). Rien si ses détails
-- manquent : une ancienne facture sans lignes se complète d'abord dans Facturation.
create or replace function public.facture_contenu(p_invoice uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
           'issuer', r.fin->'invoiceIssuer',
           'bank', (select b from jsonb_array_elements(case when jsonb_typeof(r.fin->'invoiceBankAccounts') = 'array' then r.fin->'invoiceBankAccounts' else '[]'::jsonb end) b
                     where b->>'id' = d.details->>'bankId' limit 1),
           'details', d.details,
           'brand', btrim(split_part(coalesce(f.party, ''), '×', 1)),
           'creator', nullif(btrim(coalesce(f.creator, '')), ''),
           'creatorLegal', (select jsonb_build_object('address', c.address, 'siren', c.siren) from public.creators c
                             where lower(btrim(c.name)) = lower(btrim(f.creator)) limit 1))
    from public.invoices f
    cross join lateral (
      select m.a::jsonb as fin from public.module_rows m
       where m.module = '__finance_state__' and coalesce(m.a, '') <> '' order by m.created_at desc limit 1) r
    cross join lateral (select r.fin->'invoiceDetails'->(f.id::text) as details) d
   where f.id = p_invoice
     and coalesce(d.details->>'issueDate', '') <> ''
     and case when jsonb_typeof(d.details->'items') = 'array' then jsonb_array_length(d.details->'items') > 0 else false end;
$$;
revoke all on function public.facture_contenu(uuid) from public, anon, authenticated;

-- Appelée par l'app et par Alfred juste après l'émission. Déjà faite : rend la même copie.
create or replace function public.facture_figer(p_invoice uuid)
returns public.factures_figees language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f public.invoices;
  g public.factures_figees;
  c jsonb;
begin
  if not (public.is_founder() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Réservé aux fondateurs.' using errcode = '42501';
  end if;
  select * into f from public.invoices where id = p_invoice for update;
  if not found then raise exception 'Facture introuvable.' using errcode = 'P0002'; end if;
  select * into g from public.factures_figees where invoice_id = p_invoice;
  if found then return g; end if;
  if coalesce(btrim(f.ref), '') = '' or coalesce(f.status, 'brouillon') = 'brouillon' then
    raise exception 'Facture pas encore émise.' using errcode = '22023';
  end if;
  c := public.facture_contenu(p_invoice);
  if c is null then raise exception 'Facture % à compléter : date et lignes.', f.ref using errcode = '22023'; end if;
  insert into public.factures_figees (invoice_id, ref, contenu) values (f.id, f.ref, c) returning * into g;
  return g;
end $$;
revoke execute on function public.facture_figer(uuid) from public, anon;
grant execute on function public.facture_figer(uuid) to authenticated, service_role;

-- 3) Le verrou -------------------------------------------------------------------
-- Seulement si la copie existe : une ancienne version de l'app (iPhone 1.0) écrit le statut avant
-- les détails, elle doit pouvoir finir son émission.
create or replace function public.invoices_figee()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  devise text;
begin
  if (new.party, new.creator, new.date, new.ref, new.amount) is not distinct from (old.party, old.creator, old.date, old.ref, old.amount) then
    return new;
  end if;
  select coalesce(nullif(g.contenu->'details'->>'currency', ''), 'EUR') into devise from public.factures_figees g where g.invoice_id = old.id;
  if not found then return new; end if;
  -- Facture en devise : `amount` est sa valeur en euros, elle suit le taux de change noté après coup.
  if devise <> 'EUR' and (new.party, new.creator, new.date, new.ref) is not distinct from (old.party, old.creator, old.date, old.ref) then
    return new;
  end if;
  raise exception 'Facture % émise : son contenu ne change plus. Pour la corriger, fais un avoir et une nouvelle facture.', old.ref using errcode = '42501';
end $$;
revoke execute on function public.invoices_figee() from public, anon, authenticated;
drop trigger if exists invoices_figee on public.invoices;
create trigger invoices_figee before update of party, creator, date, ref, amount on public.invoices
  for each row execute function public.invoices_figee();

-- 4) Le PDF gardé ----------------------------------------------------------------
alter table public.avoirs add column if not exists pdf_path text;
create or replace function public.avoirs_fige()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  -- Seule écriture permise : le chemin du PDF, une fois.
  if tg_op = 'UPDATE' and old.pdf_path is null and (to_jsonb(new) - 'pdf_path') = (to_jsonb(old) - 'pdf_path') then
    return new;
  end if;
  raise exception 'Avoir % émis : il ne se modifie pas et ne se supprime pas.', old.ref using errcode = '42501';
end $$;

-- p_id : une facture figée ou un avoir. Le fichier doit déjà être dans le stockage. Rend le chemin
-- retenu : le premier déposé, jamais remplacé.
create or replace function public.facture_pdf(p_id uuid, p_path text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  garde text;
begin
  if not (public.is_founder() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'Réservé aux fondateurs.' using errcode = '42501';
  end if;
  if coalesce(p_path, '') !~ '^factures/\d{4}/[a-z0-9][a-z0-9-]{0,150}\.pdf$' then
    raise exception 'Chemin du PDF refusé.' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'documents' and o.name = p_path) then
    raise exception 'PDF absent du stockage.' using errcode = 'P0002';
  end if;
  update public.factures_figees set pdf_path = p_path, pdf_at = now() where invoice_id = p_id and pdf_path is null;
  update public.avoirs set pdf_path = p_path where id = p_id and pdf_path is null;
  select coalesce((select g.pdf_path from public.factures_figees g where g.invoice_id = p_id),
                  (select a.pdf_path from public.avoirs a where a.id = p_id)) into garde;
  if garde is null then raise exception 'Document introuvable.' using errcode = 'P0002'; end if;
  return garde;
end $$;
revoke execute on function public.facture_pdf(uuid, text) from public, anon;
grant execute on function public.facture_pdf(uuid, text) to authenticated, service_role;

-- 5) Le dossier factures/ du stockage ----------------------------------------------
-- Règles restrictives : elles s'ajoutent en « ET » à celles du bucket documents, ouvert à toute l'agence.
drop policy if exists factures_lecture on storage.objects;
create policy factures_lecture on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'documents' or name not like 'factures/%' or (select public.is_founder()));
drop policy if exists factures_depot on storage.objects;
create policy factures_depot on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'documents' or name not like 'factures/%' or (select public.is_founder()));
drop policy if exists factures_sans_retouche on storage.objects;
create policy factures_sans_retouche on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'documents' or name not like 'factures/%') with check (bucket_id <> 'documents' or name not like 'factures/%');
drop policy if exists factures_sans_retrait on storage.objects;
create policy factures_sans_retrait on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'documents' or name not like 'factures/%');

-- 6) Les factures déjà émises ------------------------------------------------------
insert into public.factures_figees (invoice_id, ref, contenu)
select f.id, f.ref, c.contenu
  from public.invoices f
  cross join lateral (select public.facture_contenu(f.id) as contenu) c
 where coalesce(btrim(f.ref), '') <> '' and coalesce(f.status, 'brouillon') <> 'brouillon' and c.contenu is not null
on conflict (invoice_id) do nothing;

commit;

-- Contrôle. Attendu : emises = figees + a_completer ; declencheurs = 2 ; regles = 4 ; visiteur = false.
select (select count(*) from public.invoices where coalesce(btrim(ref), '') <> '' and coalesce(status, 'brouillon') <> 'brouillon') as emises,
       (select count(*) from public.factures_figees) as figees,
       (select count(*) from public.invoices f where coalesce(btrim(f.ref), '') <> '' and coalesce(f.status, 'brouillon') <> 'brouillon'
          and not exists (select 1 from public.factures_figees g where g.invoice_id = f.id)) as a_completer,
       (select count(*) from pg_trigger where tgname in ('factures_figees_garde', 'invoices_figee')) as declencheurs,
       (select count(*) from pg_policies where schemaname = 'storage' and policyname in ('factures_lecture', 'factures_depot', 'factures_sans_retouche', 'factures_sans_retrait')) as regles,
       has_function_privilege('anon', 'public.facture_figer(uuid)', 'execute') as visiteur;
