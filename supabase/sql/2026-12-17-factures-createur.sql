-- ============================================================================
-- Factures des créateurs (« Créateur encaisse »)
-- Titre Supabase : « Factures · créateurs »
-- ============================================================================
-- La marque paie le créateur : l'agence prépare sa facture, en son nom et pour son compte.
--   creator_facturation : RIB, régime de TVA et accord, saisis par le créateur dans son espace.
--     Lus par lui et par les fondateurs, écrits par lui seul (fonction ci-dessous).
--   factures_createur : factures et avoirs émis. Une suite de numéros par créateur,
--     « TTP-XXX-AAAA-NNN », jamais celle de l'agence (BOI-TVA-DECLA-30-20-20-10, § 120 et 130).
--     Pas de brouillon en base : une ligne est un document émis, figé.
-- Ne touche à aucune facture de l'agence. Relançable sans risque.
-- ============================================================================
begin;

create table if not exists public.creator_facturation (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  nom text not null,                       -- nom écrit sur la facture (personne ou société)
  societe boolean not null default false,  -- faux : entrepreneur individuel (« EI » ajouté)
  mentions text not null default '',       -- société : forme, capital, RCS
  regime_tva text not null check (regime_tva in ('franchise', 'assujetti')),
  numero_tva text not null default '',
  titulaire text not null,
  iban text not null,
  bic text not null default '',
  iban_at timestamptz not null default now(),   -- dernier changement de RIB
  accord_at timestamptz,                        -- mandat de facturation (nul : pas d'accord)
  accord_texte text,                            -- texte exact accepté
  prefixe text unique,                          -- « XXX » de ses numéros, donné à la première facture
  updated_at timestamptz not null default now()
);
alter table public.creator_facturation enable row level security;
revoke all on public.creator_facturation from anon, authenticated;
grant select on public.creator_facturation to authenticated;
drop policy if exists creator_facturation_lecture on public.creator_facturation;
create policy creator_facturation_lecture on public.creator_facturation for select to authenticated
  using (public.is_founder() or creator_id in (select c.id from public.creators c where c.name = public.my_creator()));

create table if not exists public.factures_createur (
  id uuid primary key default gen_random_uuid(),
  type text not null default 'facture' check (type in ('facture', 'avoir')),
  ref text not null unique,
  creator_id uuid references public.creators(id) on delete set null,
  creator text not null,
  collab_id uuid references public.collabs(id) on delete set null,
  facture_id uuid unique references public.factures_createur(id) on delete restrict,  -- avoir : la facture annulée
  date_emission date not null,
  echeance date not null,
  ht numeric(12,2) not null, tva numeric(12,2) not null, ttc numeric(12,2) not null,
  contenu jsonb not null,                  -- vendeur, banque, client, lignes : le PDF ne change plus
  envoyee_at timestamptz,
  payee_le date,
  created_at timestamptz not null default now(),
  check ((type = 'avoir') = (facture_id is not null))
);
create index if not exists factures_createur_creator_idx on public.factures_createur (creator_id);
create index if not exists factures_createur_collab_idx on public.factures_createur (collab_id);
alter table public.factures_createur enable row level security;
revoke all on public.factures_createur from anon, authenticated;
grant select on public.factures_createur to authenticated;
drop policy if exists factures_createur_lecture on public.factures_createur;
create policy factures_createur_lecture on public.factures_createur for select to authenticated
  using (public.is_founder() or creator_id in (select c.id from public.creators c where c.name = public.my_creator()));

-- Un document émis ne s'efface pas et ne change pas. Seuls bougent : l'envoi, le paiement, et les
-- liens vidés quand la collab ou la fiche du créateur est supprimée.
create or replace function public.factures_createur_fige()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Facture % émise : elle ne se supprime pas.', old.ref using errcode = '42501';
  end if;
  if (to_jsonb(new) - array['envoyee_at', 'payee_le', 'collab_id', 'creator_id'])
       is distinct from (to_jsonb(old) - array['envoyee_at', 'payee_le', 'collab_id', 'creator_id'])
     or (new.collab_id is not null and new.collab_id is distinct from old.collab_id)
     or (new.creator_id is not null and new.creator_id is distinct from old.creator_id) then
    raise exception 'Facture % émise : elle ne se modifie pas.', old.ref using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists factures_createur_fige on public.factures_createur;
create trigger factures_createur_fige before update or delete on public.factures_createur
  for each row execute function public.factures_createur_fige();

-- Clé de contrôle d'un IBAN (modulo 97).
create or replace function public.iban_valide(p text)
returns boolean language plpgsql immutable set search_path = public, pg_temp as $$
declare
  s text := upper(regexp_replace(coalesce(p, ''), '\s', '', 'g'));
  r int := 0;
  c text;
begin
  if s !~ '^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$' then return false; end if;
  foreach c in array regexp_split_to_array(substr(s, 5) || left(s, 4), '') loop
    if c ~ '[0-9]' then r := (r * 10 + c::int) % 97;
    else r := (r * 100 + ascii(c) - 55) % 97; end if;
  end loop;
  return r = 1;
end $$;

-- Le créateur enregistre ses informations. p_accord : texte accepté, ou nul pour retirer l'accord.
create or replace function public.facturation_createur_enregistrer(
  p_nom text, p_societe boolean, p_mentions text, p_regime text, p_numero_tva text,
  p_titulaire text, p_iban text, p_bic text, p_accord text)
returns public.creator_facturation language plpgsql security definer set search_path = public, pg_temp as $$
declare
  cid uuid;
  r public.creator_facturation;
  v_iban text := upper(regexp_replace(coalesce(p_iban, ''), '\s', '', 'g'));
  v_accord text := nullif(trim(coalesce(p_accord, '')), '');
begin
  select c.id into cid from public.creators c where c.name = public.my_creator();
  if cid is null or public.is_agency() then
    raise exception 'Réservé au créateur, dans son espace.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_nom, ''))) < 2 or length(trim(coalesce(p_titulaire, ''))) < 2 then
    raise exception 'Nom ou titulaire du compte manquant.' using errcode = '22023';
  end if;
  if p_regime is null or p_regime not in ('franchise', 'assujetti') then
    raise exception 'Régime de TVA manquant.' using errcode = '22023';
  end if;
  if p_regime = 'assujetti' and length(trim(coalesce(p_numero_tva, ''))) < 4 then
    raise exception 'Numéro de TVA manquant.' using errcode = '22023';
  end if;
  if not public.iban_valide(v_iban) then
    raise exception 'IBAN invalide.' using errcode = '22023';
  end if;
  insert into public.creator_facturation as f
    (creator_id, nom, societe, mentions, regime_tva, numero_tva, titulaire, iban, bic, accord_at, accord_texte)
  values (cid, left(trim(p_nom), 120), coalesce(p_societe, false), left(trim(coalesce(p_mentions, '')), 300), p_regime,
          case when p_regime = 'assujetti' then left(upper(regexp_replace(p_numero_tva, '\s', '', 'g')), 20) else '' end,
          left(trim(p_titulaire), 120), v_iban, left(upper(regexp_replace(coalesce(p_bic, ''), '\s', '', 'g')), 11),
          case when v_accord is not null then now() end, left(v_accord, 2000))
  on conflict (creator_id) do update set
    nom = excluded.nom, societe = excluded.societe, mentions = excluded.mentions,
    regime_tva = excluded.regime_tva, numero_tva = excluded.numero_tva,
    titulaire = excluded.titulaire, iban = excluded.iban, bic = excluded.bic,
    iban_at = case when f.iban is distinct from excluded.iban then now() else f.iban_at end,
    -- Même texte déjà accepté : la date du premier accord reste la preuve.
    accord_at = case when excluded.accord_texte is null then null
                     when f.accord_at is not null and f.accord_texte = excluded.accord_texte then f.accord_at
                     else now() end,
    accord_texte = excluded.accord_texte,
    updated_at = now()
  returning * into r;
  return r;
end $$;
revoke execute on function public.facturation_createur_enregistrer(text, boolean, text, text, text, text, text, text, text) from public, anon;
grant execute on function public.facturation_createur_enregistrer(text, boolean, text, text, text, text, text, text, text) to authenticated;

-- Émet la facture du créateur à la marque. Le vendeur, le RIB et la TVA viennent de la base, pas
-- de l'écran. Une seule facture active par collab : un double clic rend la même.
create or replace function public.facture_createur_emettre(
  p_creator uuid, p_collab uuid, p_echeance date, p_prestation date,
  p_client jsonb, p_lignes jsonb, p_marque text, p_emetteur jsonb)
returns public.factures_createur language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c public.creators;
  b public.creator_facturation;
  f public.factures_createur;
  jour date := (now() at time zone 'Europe/Paris')::date;
  base text;
  px text;
  n int;
  v_ht numeric(12,2);
  v_tva numeric(12,2);
  taux numeric;
begin
  if not public.is_founder() then
    raise exception 'Réservé aux fondateurs.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.factures_createur.ref'));
  if p_collab is not null then
    select * into f from public.factures_createur x
     where x.collab_id = p_collab and x.type = 'facture'
       and not exists (select 1 from public.factures_createur a where a.facture_id = x.id)
     limit 1;
    if found then return f; end if;
    if not exists (select 1 from public.collabs k join public.creators cr on lower(trim(cr.name)) = lower(trim(k.creator))
                    where k.id = p_collab and cr.id = p_creator) then
      raise exception 'Cette collab n''est pas celle de ce créateur.' using errcode = '22023';
    end if;
  end if;
  select * into c from public.creators where id = p_creator;
  if not found then raise exception 'Créateur introuvable.' using errcode = 'P0002'; end if;
  select * into b from public.creator_facturation where creator_id = p_creator for update;
  if not found or b.accord_at is null then
    raise exception 'Le créateur n''a pas encore donné son accord.' using errcode = '22023';
  end if;
  if regexp_replace(coalesce(c.siren, ''), '\D', '', 'g') !~ '^(\d{9}|\d{14})$' or coalesce(trim(c.address), '') = '' then
    raise exception 'SIREN ou adresse du créateur manquant.' using errcode = '22023';
  end if;
  if coalesce(trim(p_client ->> 'nom'), '') = '' or coalesce(trim(p_client ->> 'adresse'), '') = '' then
    raise exception 'Nom ou adresse du client manquant.' using errcode = '22023';
  end if;
  if p_echeance is null or p_echeance < jour then
    raise exception 'Échéance passée.' using errcode = '22023';
  end if;
  if p_prestation is null then
    raise exception 'Date de la prestation manquante.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_array_length(p_lignes) = 0
     or exists (select 1 from jsonb_array_elements(p_lignes) l
                 where coalesce(trim(l ->> 'label'), '') = '' or coalesce((l ->> 'qty')::numeric, 0) <= 0 or coalesce((l ->> 'unit')::numeric, -1) < 0) then
    raise exception 'Lignes de la facture incomplètes.' using errcode = '22023';
  end if;
  select sum(round((l ->> 'qty')::numeric * (l ->> 'unit')::numeric, 2)) into v_ht from jsonb_array_elements(p_lignes) l;
  if v_ht <= 0 then raise exception 'Montant manquant.' using errcode = '22023'; end if;
  taux := case when b.regime_tva = 'assujetti' then 20 else 0 end;
  v_tva := round(v_ht * taux / 100, 2);

  -- Lettres du créateur dans ses numéros : données une fois, uniques, jamais réutilisées.
  px := b.prefixe;
  if px is null then
    base := left(regexp_replace(upper(translate(c.name, 'àâäãáåçéèêëíìîïñóòôöõúùûüýÿÀÂÄÃÁÅÇÉÈÊËÍÌÎÏÑÓÒÔÖÕÚÙÛÜÝ',
                                                       'aaaaaaceeeeiiiinooooouuuuyyAAAAAACEEEEIIIINOOOOOUUUUY')), '[^A-Z]', '', 'g'), 3);
    if length(base) < 2 then base := 'CRE'; end if;
    px := base;
    n := 2;
    while exists (select 1 from public.creator_facturation x where x.prefixe = px)
       or exists (select 1 from public.factures_createur x where x.ref like 'TTP-' || px || '-%') loop
      px := base || n;
      n := n + 1;
    end loop;
    update public.creator_facturation set prefixe = px where creator_id = p_creator;
  end if;
  select coalesce(max(substring(x.ref from '(\d+)$')::int), 0) + 1 into n
    from public.factures_createur x where x.ref like 'TTP-' || px || '-' || to_char(jour, 'YYYY') || '-%';

  insert into public.factures_createur (type, ref, creator_id, creator, collab_id, date_emission, echeance, ht, tva, ttc, contenu)
  values ('facture', 'TTP-' || px || '-' || to_char(jour, 'YYYY') || '-' || lpad(n::text, 3, '0'),
          c.id, c.name, p_collab, jour, p_echeance, v_ht, v_tva, v_ht + v_tva,
          jsonb_build_object(
            'marque', left(coalesce(trim(p_marque), ''), 120),
            'prestation', p_prestation,
            'taux_tva', taux,
            'vendeur', jsonb_build_object('nom', b.nom, 'societe', b.societe, 'mentions', b.mentions,
                                          'adresse', trim(c.address), 'siren', regexp_replace(c.siren, '\D', '', 'g'), 'numero_tva', b.numero_tva),
            'banque', jsonb_build_object('titulaire', b.titulaire, 'iban', b.iban, 'bic', b.bic),
            'client', p_client, 'lignes', p_lignes, 'emetteur', coalesce(p_emetteur, '{}'::jsonb)))
  returning * into f;
  return f;
end $$;
revoke execute on function public.facture_createur_emettre(uuid, uuid, date, date, jsonb, jsonb, text, jsonb) from public, anon;
grant execute on function public.facture_createur_emettre(uuid, uuid, date, date, jsonb, jsonb, text, jsonb) to authenticated;

-- Suivi : 'envoyee', 'payee' (jour du paiement) ou 'impayee' (erreur de clic).
create or replace function public.facture_createur_suivi(p_id uuid, p_quoi text, p_jour date default null)
returns public.factures_createur language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f public.factures_createur;
  jour date := (now() at time zone 'Europe/Paris')::date;
begin
  if not public.is_founder() then
    raise exception 'Réservé aux fondateurs.' using errcode = '42501';
  end if;
  select * into f from public.factures_createur where id = p_id for update;
  if not found then raise exception 'Facture introuvable.' using errcode = 'P0002'; end if;
  if p_quoi = 'envoyee' then
    update public.factures_createur set envoyee_at = coalesce(envoyee_at, now()) where id = p_id returning * into f;
  elsif p_quoi in ('payee', 'impayee') then
    if f.type <> 'facture' or exists (select 1 from public.factures_createur a where a.facture_id = p_id) then
      raise exception 'Facture % annulée par un avoir.', f.ref using errcode = '22023';
    end if;
    if p_quoi = 'payee' and coalesce(p_jour, jour) > jour then
      raise exception 'Date de paiement dans le futur.' using errcode = '22023';
    end if;
    update public.factures_createur set payee_le = case when p_quoi = 'payee' then coalesce(p_jour, jour) end where id = p_id returning * into f;
  else
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  return f;
end $$;
revoke execute on function public.facture_createur_suivi(uuid, text, date) from public, anon;
grant execute on function public.facture_createur_suivi(uuid, text, date) to authenticated;

-- Avoir total d'une facture pas payée : numéro « TTP-XXX-AV-AAAA-NNN » dans la suite du créateur.
create or replace function public.facture_createur_avoir(p_id uuid, p_motif text)
returns public.factures_createur language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f public.factures_createur;
  a public.factures_createur;
  jour date := (now() at time zone 'Europe/Paris')::date;
  debut text;
  n int;
begin
  if not public.is_founder() then
    raise exception 'Réservé aux fondateurs.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.factures_createur.ref'));
  select * into f from public.factures_createur where id = p_id for update;
  if not found or f.type <> 'facture' then raise exception 'Facture introuvable.' using errcode = 'P0002'; end if;
  select * into a from public.factures_createur where facture_id = p_id;
  if found then return a; end if;
  if f.payee_le is not null then
    raise exception 'Avoir possible seulement sur une facture pas payée.' using errcode = '22023';
  end if;
  debut := regexp_replace(f.ref, '-\d{4}-\d+$', '') || '-AV-' || to_char(jour, 'YYYY') || '-';
  select coalesce(max(substring(x.ref from '(\d+)$')::int), 0) + 1 into n from public.factures_createur x where x.ref like debut || '%';
  insert into public.factures_createur (type, ref, creator_id, creator, collab_id, facture_id, date_emission, echeance, ht, tva, ttc, contenu)
  values ('avoir', debut || lpad(n::text, 3, '0'), f.creator_id, f.creator, f.collab_id, f.id, jour, jour, f.ht, f.tva, f.ttc,
          f.contenu || jsonb_build_object('motif', left(coalesce(trim(p_motif), ''), 300), 'facture_ref', f.ref, 'facture_date', f.date_emission))
  returning * into a;
  return a;
end $$;
revoke execute on function public.facture_createur_avoir(uuid, text) from public, anon;
grant execute on function public.facture_createur_avoir(uuid, text) to authenticated;

commit;

-- Contrôle. Attendu : tables = 2 ; fonctions = 4 ; factures = 0 ; écriture directe et anon = false.
select (select count(*) from pg_tables where schemaname = 'public' and tablename in ('creator_facturation', 'factures_createur')) as tables,
       (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('facturation_createur_enregistrer', 'facture_createur_emettre', 'facture_createur_suivi', 'facture_createur_avoir')) as fonctions,
       (select count(*) from public.factures_createur) as factures,
       has_table_privilege('authenticated', 'public.creator_facturation', 'insert, update, delete') as ecriture_directe,
       has_function_privilege('anon', 'public.facture_createur_emettre(uuid, uuid, date, date, jsonb, jsonb, text, jsonb)', 'execute') as anon;
