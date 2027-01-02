-- ============================================================================
-- TTP Suite — SCRIPT MAÎTRE UNIQUE (schéma + sécurité)
-- ============================================================================
-- C'EST LE SEUL SCRIPT À UTILISER. Il remplace toutes les anciennes migrations
-- numérotées (0001→0009), qui sont conservées uniquement pour l'historique.
--
-- • Idempotent : tu peux le relancer autant de fois que tu veux, sans rien casser.
-- • Il (re)crée les tables manquantes, les fonctions, le trigger, le rôle agence,
--   puis REMET la sécurité finale d'aplomb (supprime TOUTE policy existante puis
--   recrée le bon modèle).
--
-- MODÈLE DE SÉCURITÉ :
--   • anonyme (non connecté)  → AUCUN accès
--   • agence (rôle 'agency')  → accès total
--   • créateur connecté       → uniquement SES données
--
-- À LANCER : Supabase → SQL Editor → coller CE fichier en entier → Run.
-- ⚠️ NE RELANCE JAMAIS l'ancienne 0002 : elle rouvre l'accès anonyme.
-- ============================================================================

create extension if not exists "pgcrypto";
-- Tâches planifiées (pg_cron, qui s'installe dans pg_catalog) et appels HTTP depuis la base
-- (pg_net, dans public comme en production : sans clause schema, comme dans les scripts
-- datés 05-cron-alertes-email.sql et suivants). Seules les extensions sont ici : les tâches
-- planifiées restent dans les scripts datés de sql/, jamais dans ce fichier.
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- ----------------------------------------------------------------------------
-- 1) TABLES (créées seulement si absentes — ne touche pas aux données existantes)
-- ----------------------------------------------------------------------------
create table if not exists public.creators (
  id uuid primary key default gen_random_uuid(),
  sort_order int not null default 0,
  name text not null, handle text, niche text, platform text,
  followers text, reach text, er text, ca text,
  status text default 'actif', tone text default 'cyan', trend int default 0,
  ville text, phone text, email text, address text, siren text, birth text,
  exclu boolean default false, commission text,
  stats jsonb,
  created_at timestamptz default now()
);
-- colonnes coordonnées ajoutées si la table existait sans elles (sans risque)
alter table public.creators add column if not exists ville text;
alter table public.creators add column if not exists phone text;
alter table public.creators add column if not exists email text;
alter table public.creators add column if not exists address text;
alter table public.creators add column if not exists siren text;
alter table public.creators add column if not exists birth text;
alter table public.creators add column if not exists exclu boolean default false;
alter table public.creators add column if not exists commission text;
alter table public.creators add column if not exists stats jsonb;
alter table public.creators add column if not exists stats_history jsonb;
alter table public.creators add column if not exists followers_history jsonb;
alter table public.creators add column if not exists photo_url text;
alter table public.creators add column if not exists email_pro text;
alter table public.creators add column if not exists instagram text;
alter table public.creators add column if not exists tiktok text;
alter table public.creators add column if not exists stats_month text;   -- sql/11 : mois de dernière MAJ des datas
alter table public.creators add column if not exists mediakit jsonb;     -- sql/14 : contenu du media kit (bio, audience, stats par plateforme, marques, photos)
-- sql/2026-11-27-mediakit-objet : un media kit est un objet (ou vide), jamais du texte (le site ne lit qu'un objet).
alter table public.creators drop constraint if exists creators_mediakit_objet;
alter table public.creators add constraint creators_mediakit_objet check (mediakit is null or jsonb_typeof(mediakit) in ('object', 'null'));
alter table public.creators add column if not exists ig jsonb;           -- chiffres Instagram (Meta), écrits par ig-sync (sql/2026-10-13-instagram-api)

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  ref text, party text, amount text, date text, status text default 'brouillon',
  creator text,
  sort_order int default 0, created_at timestamptz default now()
);
alter table public.invoices add column if not exists creator text;
-- Date de paiement, remplie par le déclencheur invoices_paid_at, et numéro de facture
-- unique (les brouillons sans numéro ne comptent pas) (sql/2026-11-01-factures-garde-fous).
alter table public.invoices add column if not exists paid_at timestamptz;
create unique index if not exists invoices_ref_unique on public.invoices (ref)
  where coalesce(trim(ref), '') <> '';

create table if not exists public.contacts (
  id uuid primary key default gen_random_uuid(),
  brand text not null, person text, role text, tag text,
  email text, phone text, tone text default 'cyan',
  sort_order int default 0, created_at timestamptz default now()
);
alter table public.contacts add column if not exists first_name text;
alter table public.contacts add column if not exists last_name text;
alter table public.contacts add column if not exists creator text;       -- sql/12 : contact ajouté par un créateur (NULL = agence)
alter table public.contacts add column if not exists instagram text;     -- @ de la marque (sql/2026-09-08-contacts-instagram-city)
alter table public.contacts add column if not exists city text;          -- ville de la marque
alter table public.contacts add column if not exists touches jsonb;      -- journal de contact multi-canal (sql/2026-09-28-contacts-touches)
alter table public.contacts add column if not exists ig jsonb;           -- chiffres Instagram de la marque, écrits par ig-sync (sql/2026-10-13-instagram-api)
alter table public.contacts add column if not exists linkedin text;      -- profil LinkedIn de la personne, rempli par « Trouver des contacts » (sql/2026-10-28-contacts-linkedin)
-- Séquence de prospection en cours (règles dans supabase/functions/_shared/sequence.ts) et
-- état de l'adresse (rebond, domaine sans serveur mail) (sql/2026-11-20-sequences-contacts).
alter table public.contacts add column if not exists sequence jsonb;
alter table public.contacts add column if not exists email_check jsonb;
-- D'où vient chaque fiche (sql/2026-12-14-contacts-origine : le rattrapage des fiches
-- existantes est dans le fichier daté).
alter table public.contacts add column if not exists origine text;
alter table public.contacts add column if not exists origine_detail text;
create index if not exists contacts_origine_idx on public.contacts (origine);

-- Premier échange d'une fiche (le plus ancien de son journal), ou null.
create or replace function public.contact_premier_echange(t jsonb)
returns jsonb language sql immutable as $$
  select x from jsonb_array_elements(case when jsonb_typeof(t) = 'array' then t else '[]'::jsonb end) x
   order by x->>'date' nulls last limit 1
$$;

-- 2. Origine par défaut d'une nouvelle fiche.
create or replace function public.contacts_origine_auto()
returns trigger language plpgsql as $$
declare
  t0 jsonb := public.contact_premier_echange(new.touches);
  canal text := lower(coalesce(t0->>'canal', ''));
begin
  if nullif(trim(coalesce(new.origine, '')), '') is not null then
    new.origine := lower(trim(new.origine));
    return new;
  end if;
  if new.tag = 'Lead site' then
    new.origine := 'formulaire';
  elsif new.tag = 'File d''envoi' then
    new.origine := 'claude';
    new.origine_detail := coalesce(new.origine_detail, 'fiche créée à l''envoi d''un mail de prospection');
  elsif new.creator is not null then
    new.origine := 'createur';
  elsif canal in ('instagram', 'linkedin', 'whatsapp') then
    new.origine := canal;
  elsif coalesce(auth.role(), '') = 'service_role' then
    new.origine := 'claude';
  else
    new.origine := 'app';
  end if;
  return new;
end $$;

create or replace trigger contacts_origine_auto before insert on public.contacts
  for each row execute function public.contacts_origine_auto();
-- Contacts à relancer : séquence en cours, triés par date de la prochaine étape.
create index if not exists contacts_sequence_prochaine_idx
  on public.contacts ((sequence ->> 'prochaine'))
  where (sequence ->> 'statut') = 'en_cours';

create table if not exists public.prospects (
  id uuid primary key default gen_random_uuid(),
  brand text not null, contact text, value text,
  stage text default 'Prospection', tone text default 'cyan',
  sort_order int default 0, created_at timestamptz default now()
);

create table if not exists public.todos (
  id uuid primary key default gen_random_uuid(),
  text text not null, descr text, tag text, due text,
  creator text, priority text default 'moyenne', source text default 'agency',
  done boolean default false, sort_order int default 0, created_at timestamptz default now()
);
alter table public.todos add column if not exists status text default 'À faire';  -- sql/04
update public.todos set status = case when done then 'Fait' else 'À faire' end where status is null;
-- « Visible par le créateur » : une tâche de l'agence n'est lue par le créateur que si elle
-- est cochée (sql/2026-11-24-taches-internes-privees). Créée ici, avant les règles todos_read,
-- todos_update et todos_delete, la fonction todos_activity et la règle des pièces jointes.
alter table public.todos add column if not exists visible_createur boolean not null default false;

create table if not exists public.briefs (
  id uuid primary key default gen_random_uuid(),
  brand text, creator text, who text, deliverables text, due text,
  status text default 'cours', tone text default 'cyan',
  consignes text, budget text, objectif text, validated boolean default false,
  note text, sort_order int default 0, created_at timestamptz default now()
);

-- Collabs : cycle de vie complet d'une collaboration (11 étapes datées) —
-- étape courante sur `collabs.step`, historique daté dans `collab_steps`.
-- (cf. sql/2026-09-27-collabs.sql) — sert de socle à l'agent (détection de ce qui stagne).
create table if not exists public.collabs (
  id uuid primary key default gen_random_uuid(),
  brand text not null, creator text, contact text, title text,
  deliverables text, cachet text,
  step int not null default 1 check (step between 1 and 11),
  status text not null default 'active', brief_id uuid, note text,
  sort_order int default 0,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create index if not exists collabs_sort_idx    on public.collabs (sort_order);
create index if not exists collabs_creator_idx on public.collabs (creator);
create index if not exists collabs_step_idx     on public.collabs (step);
alter table public.collabs add column if not exists ig jsonb;            -- publications de la marque repérées par ig-sync (sql/2026-10-13-instagram-api)
alter table public.collabs add column if not exists publication_le date; -- jour où le créateur publie pour la marque (sql/2026-12-30-collabs-date-publication)
create table if not exists public.collab_steps (
  id uuid primary key default gen_random_uuid(),
  collab_id uuid not null references public.collabs(id) on delete cascade,
  step int not null check (step between 1 and 11),
  reached_at timestamptz default now(), note text
);
create index if not exists collab_steps_collab_idx on public.collab_steps (collab_id);

-- Gifting : cadeaux/dotations produits reçus par les créateurs (cf. sql/gifting.sql).
create table if not exists public.gifting (
  id uuid primary key default gen_random_uuid(),
  creator text, brand text, product text, value text,
  contact_name text, contact_email text, received_on date,
  content_expected boolean default false, deliverables text,
  status text default 'recu', mentions text, note text,
  source text default 'agency', sort_order int default 0,
  created_at timestamptz default now()
);

create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  text text not null, creator text, status text default 'À explorer',
  source text default 'agency', sort_order int default 0, created_at timestamptz default now()
);

create table if not exists public.events (
  id uuid primary key default gen_random_uuid(),
  day int, date text, time text, title text, type text default 'call', who text,
  source text default 'agency',
  sort_order int default 0, created_at timestamptz default now()
);
-- date complète (YYYY-MM-DD) d'un événement : ajoutée si la table existait sans elle.
alter table public.events add column if not exists date text;
-- source ('agency'|'creator') : permet à la cloche de signaler un évènement ajouté
-- par un créateur (comme todos/ideas). Ajoutée si la table existait sans elle.
alter table public.events add column if not exists source text default 'agency';
alter table public.events add column if not exists description text;                       -- sql/09 (Planning + sync Google)
-- Colonnes de synchronisation Google Agenda (migrations/20260702_google_calendar.sql) :
alter table public.events add column if not exists google_event_id text;
alter table public.events add column if not exists google_etag     text;
alter table public.events add column if not exists updated_at      timestamptz not null default now();
alter table public.events add column if not exists last_synced_at  timestamptz;
alter table public.events add column if not exists sync_source     text default 'agence';
alter table public.events add column if not exists deleted         boolean not null default false;
alter table public.events add column if not exists deleted_at      timestamptz;
-- Rendez-vous interne de l'agence, jamais lu par le créateur (sql/2026-11-24-taches-internes-privees).
-- Créée ici, avant les règles events_read et events_write et le déclencheur events_interne_auto.
alter table public.events add column if not exists interne         boolean not null default false;

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  thread_key text not null, sender text not null default 'me', body text not null,
  creator text, sort_order int default 0, created_at timestamptz default now()
);

create table if not exists public.module_rows (
  id uuid primary key default gen_random_uuid(),
  module text not null, a text, b text, c text, tone text default 'cyan',
  sort_order int default 0, created_at timestamptz default now()
);

-- Documents : métadonnées des fichiers (le binaire vit dans le bucket Storage
-- `documents`). `creator` = nom du créateur propriétaire (null = doc agence).
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  creator text, name text not null, type text default 'autre',
  size text, path text not null, sort_order int default 0,
  created_at timestamptz default now()
);

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'creator',
  creator_name text,
  created_at timestamptz default now()
);

-- ----------------------------------------------------------------------------
-- 2) INDEX (listes rapides à grande échelle)
-- ----------------------------------------------------------------------------
create index if not exists creators_sort_idx   on public.creators (sort_order);
create index if not exists contacts_sort_idx    on public.contacts  (sort_order);
create index if not exists prospects_sort_idx   on public.prospects (sort_order);
create index if not exists invoices_sort_idx    on public.invoices  (sort_order);
create index if not exists todos_creator_idx    on public.todos     (creator);
create index if not exists briefs_creator_idx   on public.briefs    (creator);
create index if not exists gifting_creator_idx  on public.gifting   (creator);
create index if not exists gifting_sort_idx     on public.gifting   (sort_order);
create index if not exists ideas_creator_idx    on public.ideas     (creator);
create index if not exists events_who_idx        on public.events    (who);
create index if not exists messages_thread_idx  on public.messages (thread_key, created_at);
create index if not exists messages_creator_idx on public.messages (creator);

-- ----------------------------------------------------------------------------
-- 3) FONCTIONS RÔLE + TRIGGER D'INSCRIPTION
-- ----------------------------------------------------------------------------
create or replace function public.is_agency() returns boolean
  language sql stable security definer as $$
  select coalesce((select p.role = 'agency' from public.profiles p where p.user_id = auth.uid()), false);
$$;

-- Niveau agence : 'founder' (accès total, Marc & Gianni) | 'member' (tout sauf
-- Finance & Accès). is_founder() = agence ET fondateur. Voir sql/2026-09-08-agency-roles.sql.
alter table public.profiles add column if not exists agency_role text not null default 'member';
create or replace function public.is_founder() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.user_id = auth.uid()
      and p.role = 'agency'
      and coalesce(p.agency_role, 'member') = 'founder'
  );
$$;

-- Clés « argent » du blob agence, rangées dans la ligne '__finance_state__' (fondateurs).
-- + comptaSettings, collabCashMode : page Compta (sql/2026-10-29-compta.sql).
-- + quotes : les devis, rangés avec l'argent comme les factures (audit du 2 nov.,
--   sql/2026-11-02-corrections-audit.sql). Sans elle, les montants des devis partiraient
--   dans la ligne commune '__app_state__', que lisent tous les comptes agence.
create or replace function public.app_finance_key(p_key text) returns boolean
language sql immutable set search_path = public as $$
  select p_key = any (array['invoiceDetails', 'invoiceBankAccounts', 'invoiceIssuer', 'creatorPayouts', 'creatorCommission', 'comptaSettings', 'collabCashMode', 'quotes']);
$$;

-- Clés du blob rangées chacune dans SA ligne ('__app_state__:<clé>', colonne a =
-- {"<clé>": valeur}), lues seulement par leur page (idée 2 du 13/12,
-- sql/2026-12-13-blob-decoupe.sql). Même liste que supabase/functions/_shared/clesAPart.ts
-- (un test vérifie que les deux concordent).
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

create or replace function public.my_creator() returns text
  language sql stable security definer as $$
  select creator_name from public.profiles where user_id = auth.uid();
$$;

-- À l'inscription, on ne fait JAMAIS confiance aux métadonnées envoyées par le
-- client. NI le rôle (sinon un compte se déclarerait 'agency'), NI le creator_name
-- (sinon n'importe qui s'inscrirait en « LÉA EXEMPLE » et récupérerait, via la
-- policy RLS `name = my_creator()`, l'accès à sa fiche + ses données privées — les
-- noms étant publics dans public_roster). Donc ici : rôle TOUJOURS 'creator',
-- creator_name TOUJOURS NULL. Le rattachement à une créatrice est fait UNIQUEMENT
-- côté serveur par la fonction admin create-access (réservée à l'agence), qui upsert
-- profiles juste après. Un signup public reste creator_name = NULL → my_creator()
-- = NULL → ne matche aucune fiche. La promotion agence se fait via la section 4.
-- (cf. supabase/sql/securite-signup-creator-name.sql)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer as $$
begin
  insert into public.profiles (user_id, role, creator_name)
  values (new.id, 'creator', null)
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 4) RÔLE AGENCE (fait AVANT le verrouillage → pas de lock-out)
-- ----------------------------------------------------------------------------
-- SÉCURITÉ (audit 2026-07-13) : uniquement des emails d'un domaine POSSÉDÉ + email
-- confirmé. Le placeholder 'agence@ttp.com' (domaine non contrôlé) a été retiré : il
-- était squattable via signup public → relancer SETUP.sql aurait promu ce compte en
-- agence. Bootstrap ponctuel d'un compte réel = sql/admin-role-agence.sql (par user_id).
insert into public.profiles (user_id, role)
  select id, 'agency' from auth.users
   where email in ('partnerships@ttpcreators.pro','marcbouraoui@gmail.com')
     and email_confirmed_at is not null
  on conflict (user_id) do update set role = 'agency';

-- ----------------------------------------------------------------------------
-- 5) SÉCURITÉ : on supprime TOUTE policy existante, RLS ON partout,
--    puis on recrée UNIQUEMENT le bon modèle.
-- ----------------------------------------------------------------------------
do $$
declare r record; t text;
declare tbls text[] := array[
  'creators','contacts','invoices','prospects','module_rows',
  'todos','briefs','gifting','ideas','events','messages','profiles','documents',
  'collabs','collab_steps'
];
begin
  for r in select policyname, tablename from pg_policies
            where schemaname='public' and tablename = any(tbls)
  loop execute format('drop policy if exists %I on public.%I;', r.policyname, r.tablename); end loop;
  foreach t in array tbls loop
    execute format('alter table public.%I enable row level security;', t);
  end loop;
end $$;

-- CREATORS : agence = tout ; créateur = sa propre fiche EN LECTURE + UPDATE seulement.
-- INSERT et DELETE réservés à l'agence : sinon (creators_guard n'étant que BEFORE
-- UPDATE) un créateur pouvait FORGER à l'INSERT une fiche à son nom avec ca/commission/
-- status/exclu/sort_order arbitraires, ou supprimer sa fiche. (audit 2026-07-13)
create policy creators_read           on public.creators for select to authenticated
  using (public.is_agency() or name = public.my_creator());
create policy creators_creator_update on public.creators for update to authenticated
  using (public.is_agency() or name = public.my_creator())
  with check (public.is_agency() or name = public.my_creator());
create policy creators_agency_insert  on public.creators for insert to authenticated
  with check (public.is_agency());
create policy creators_agency_delete  on public.creators for delete to authenticated
  using (public.is_agency());

-- GARDE-FOU colonnes sensibles : la policy `for all` ci-dessus laisse un créateur
-- écrire SA fiche — donc, via un appel API direct (hors UI), modifier des colonnes
-- qui ne le regardent pas : ca (CA, calculé depuis les factures), commission, status
-- (actif/inactif), exclu (exclusivité), sort_order (ordre roster de l'agence).
-- Même logique que pour invoices : on ferme le trou côté base, pas seulement côté UI.
-- Un trigger BEFORE UPDATE force ces colonnes à conserver leur ANCIENNE valeur quand
-- l'auteur n'est pas l'agence. L'agence n'est jamais affectée ; les vraies éditions du
-- créateur (coordonnées, réseaux, followers/ER/reach, bio, media kit…) passent normalement.
-- Langue de l'espace créateur (sql/2026-10-21-langue-createur.sql).
alter table public.creators add column if not exists lang text not null default 'fr';
alter table public.creators drop constraint if exists creators_lang_check;
alter table public.creators add constraint creators_lang_check check (lang in ('fr', 'en'));
-- Rappels du matin aux créateurs : le créateur peut les couper (sql/2026-11-30-rappels-createurs.sql).
alter table public.creators add column if not exists rappels_matin boolean not null default true;
-- Mail du soir au créateur sans notifications : il peut le couper (sql/2026-12-29-mail-du-soir.sql).
alter table public.creators add column if not exists mail_du_soir boolean not null default true;
-- Objectif de revenus et avis du trimestre, remplis par le créateur (sql/2026-12-01-objectifs-createur.sql).
alter table public.creators add column if not exists objectifs jsonb;

-- Sans compte connecté (serveur, SQL Editor) : rien n'est bloqué (sql/2026-10-25-audit).
-- Le mois des stats, la niche, le réseau principal et tout le media kit restent à l'agence ; la
-- photo vient seulement du bucket avatars du projet (sql/2026-11-28-creators-guard-kit).
create or replace function public.creators_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_agency() then
    new.ca          := old.ca;
    new.commission  := old.commission;
    new.status      := old.status;
    new.exclu       := old.exclu;
    new.sort_order  := old.sort_order;
    new.stats_month := old.stats_month;
    -- Entrées de la calculette de prix et kit public (tarifs, vues, audience, adresse,
    -- marques, photos) : à l'agence.
    new.niche       := old.niche;
    new.platform    := old.platform;
    new.mediakit    := old.mediakit;
    -- Photo : une adresse publique du bucket avatars de ce projet, ou rien.
    if new.photo_url is distinct from old.photo_url
       and nullif(btrim(new.photo_url), '') is not null
       and new.photo_url !~ '^https://zizvggziggswhrbuyhuo\.supabase\.co/storage/v1/object/public/avatars/([A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.[A-Za-z0-9]+$' then
      new.photo_url := old.photo_url;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.creators_guard() from public, anon, authenticated;
drop trigger if exists creators_guard_upd on public.creators;
create trigger creators_guard_upd before update on public.creators
  for each row execute function public.creators_guard();

-- Chiffres Instagram (colonne `ig`) : écrits par l'agence et le serveur (ig-sync)
-- seulement ; une créatrice ne peut pas les gonfler par un appel direct à l'API.
-- (sql/2026-10-13-instagram-api ; collabs : écriture déjà réservée à l'agence.)
create or replace function public.ig_guard() returns trigger
  language plpgsql set search_path = public as $$
begin
  if public.is_agency()
     or coalesce(auth.role(), '') = 'service_role'
     or current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.ig := null;
  else
    new.ig := old.ig;
  end if;
  return new;
end $$;
drop trigger if exists creators_ig_guard on public.creators;
create trigger creators_ig_guard before insert or update on public.creators
  for each row execute function public.ig_guard();
drop trigger if exists contacts_ig_guard on public.contacts;
create trigger contacts_ig_guard before insert or update on public.contacts
  for each row execute function public.ig_guard();

-- Jetons Instagram des créatrices qui ont connecté leur compte (ig-connect /
-- ig-callback). AUCUNE politique : illisible depuis l'app, serveur seulement.
create table if not exists public.ig_accounts (
  creator_id   uuid primary key references public.creators(id) on delete cascade,
  ig_user_id   text not null,
  username     text,
  token        text not null,
  expires_at   timestamptz,
  scopes       text,
  connected_at timestamptz default now(),
  refreshed_at timestamptz
);
alter table public.ig_accounts enable row level security;
revoke all on public.ig_accounts from anon, authenticated;

-- Journal des connexions Instagram (sql/2026-11-25-ig-connexions) : une ligne par
-- tentative (ig-callback), réussie ou non, avec l'étape, la raison et le message brut
-- de Meta. Écriture serveur ; lecture agence + la créatrice pour ses lignes.
create table if not exists public.ig_connexions (
  id           bigint generated always as identity primary key,
  at           timestamptz not null default now(),
  creator_id   uuid references public.creators(id) on delete cascade,
  via          text not null default 'espace',
  etape        text not null,
  ok           boolean not null default false,
  raison       text,
  message      text,
  ig_username  text,
  account_type text
);
-- Description de la table, la même qu'en production (sql/2026-11-25-ig-connexions).
comment on table public.ig_connexions is 'Une ligne par tentative de connexion Instagram d''une créatrice (ig-callback). Lecture : agence, et la créatrice pour ses lignes.';
create index if not exists ig_connexions_creator_idx on public.ig_connexions (creator_id, at desc);
alter table public.ig_connexions enable row level security;
revoke all on public.ig_connexions from anon, authenticated;
grant select on public.ig_connexions to authenticated;
drop policy if exists ig_connexions_lecture on public.ig_connexions;
create policy ig_connexions_lecture on public.ig_connexions
  for select to authenticated
  using (public.is_agency() or creator_id in (select c.id from public.creators c where c.name = public.my_creator()));

-- Sourcing + Radar à marques (sql/2026-10-13-instagram-sourcing) : profils Instagram
-- lus par ig-sourcing (gardés 7 j) et marques citées par les créatrices. Écriture
-- serveur seulement ; l'agence lit, et change le statut d'une marque du radar.
create table if not exists public.ig_profiles (
  username   text primary key,
  data       jsonb,
  why        text,
  scanned_at timestamptz,
  at         timestamptz not null default now()
);
create table if not exists public.ig_radar (
  brand      text primary key,
  posts      jsonb not null default '[]'::jsonb,
  status     text not null default 'nouveau' check (status in ('nouveau', 'ignore', 'pipeline')),
  first_seen timestamptz default now(),
  last_seen  timestamptz default now()
);
-- Agence détectée et date de lecture par les outils Claude (sql/2026-11-24-base-createurs-profils).
alter table public.ig_profiles add column if not exists agence text
  check (agence is null or agence in ('oui', 'non', 'a_verifier'));
alter table public.ig_profiles add column if not exists agence_nom text;
alter table public.ig_profiles add column if not exists profil_lu_at timestamptz;
create index if not exists ig_profiles_profil_lu_idx on public.ig_profiles (profil_lu_at asc nulls first);
-- Lectures rapides sous le plafond de 8 s du connecteur (sql/2026-12-12-index-base-radar).
create index if not exists ig_profiles_followers_idx on public.ig_profiles ((data -> 'followers'));
create index if not exists ig_profiles_marques_idx on public.ig_profiles (username) where (data ->> 'isBrand') = 'true';
create index if not exists ig_radar_statut_vu_idx on public.ig_radar (status, last_seen desc) include (brand);
-- Page Radar : marques vues en dernier, et trouvées depuis le début d'un passage (sql/2026-11-27-radar-page).
create index if not exists ig_radar_last_seen_idx on public.ig_radar (last_seen desc, brand);
create index if not exists ig_radar_first_seen_idx on public.ig_radar (first_seen desc);
-- Radar à 75 000 marques : posts payés, bout de nom, marques très citées (sql/2026-12-25-radar-rapide).
create extension if not exists pg_trgm with schema extensions;
create index if not exists ig_radar_payes_idx on public.ig_radar (last_seen desc) include (brand)
  where status = 'nouveau' and posts @> '[{"paid": true}]'::jsonb;
create index if not exists ig_radar_nom_idx on public.ig_radar using gin (brand extensions.gin_trgm_ops);
create index if not exists ig_radar_10_posts_idx on public.ig_radar (last_seen desc, brand)
  where status = 'nouveau' and (posts -> 9) is not null;
create index if not exists ig_radar_5_posts_idx on public.ig_radar (last_seen desc, brand)
  where status = 'nouveau' and (posts -> 4) is not null;
alter table public.ig_profiles enable row level security;
alter table public.ig_radar    enable row level security;
revoke all on public.ig_profiles from anon;
revoke all on public.ig_radar    from anon;
-- (select public.is_agency()) : la fonction n'est appelée qu'une fois par requête, pas à chaque
-- ligne (sql/2026-11-27-radar-page).
drop policy if exists ig_profiles_agency_read on public.ig_profiles;
create policy ig_profiles_agency_read on public.ig_profiles for select to authenticated using ((select public.is_agency()));
drop policy if exists ig_radar_agency_read on public.ig_radar;
create policy ig_radar_agency_read on public.ig_radar for select to authenticated using ((select public.is_agency()));
drop policy if exists ig_radar_agency_update on public.ig_radar;
create policy ig_radar_agency_update on public.ig_radar for update to authenticated
  using ((select public.is_agency())) with check ((select public.is_agency()));
-- Marques chaudes du radar (sql/2026-11-25-radar-marques-chaudes.sql, rendue rapide par sql/2026-11-27-marques-chaudes-rapide.sql puis sql/2026-12-25-radar-rapide.sql) : lues par le connecteur.
-- 30 s au lieu des 8 s de l'API, et un ménage plus fréquent (sql/2027-01-01-marques-chaudes-delai.sql).
alter table public.ig_profiles set (autovacuum_vacuum_scale_factor = 0.02);
alter table public.ig_radar set (autovacuum_vacuum_scale_factor = 0.02);
create or replace function public.radar_marques_chaudes(p_jours int default 30, p_limite int default 50)
returns table (marque text, payes int, createurs text[], roster text[], dernier timestamptz)
language sql
stable
security invoker
set search_path = public
set statement_timeout = '30s'
as $$
  -- Rapide (2026-11-27, 2026-12-25, 2026-12-30) : chaque liste de noms est lue une seule fois
  -- (materialized), croisée en mémoire, et les posts ne sont ouverts que pour les marques gardées.
  with cles as materialized (
    select regexp_replace(regexp_replace(lower(coalesce(c.instagram, '')), '^(https?://(www\.)?instagram\.com/|@)', ''), '[/?#].*$', '') as k
    from public.contacts c
    union
    select lower(replace(coalesce(c.brand, ''), ' ', '')) from public.contacts c
  ), payees as materialized (
    -- Mot pour mot la condition de l'index ig_radar_payes_idx.
    select r.brand
    from public.ig_radar r
    where r.status = 'nouveau'
      and r.posts @> '[{"paid": true}]'::jsonb
      and r.last_seen > now() - make_interval(days => greatest(least(p_jours, 90), 1))
  ), pros as materialized (
    select ip.username from public.ig_profiles ip where (ip.data->>'isBrand') = 'true'
  ), choix as materialized (
    select y.brand from payees y
    where y.brand in (select username from pros)
      and y.brand not in (select k from cles where k is not null)
  ), marques as (
    select r.brand, r.posts from choix join public.ig_radar r on r.brand = choix.brand
  ), p as (
    select m.brand, e
    from marques m
    cross join lateral jsonb_array_elements(coalesce(m.posts, '[]'::jsonb)) e
    where jsonb_typeof(e) = 'object'
      and (e->>'paid') = 'true'
      -- CASE : la conversion n'est tentée que sur une date bien formée (ordre garanti).
      and (case when (e->>'at') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then (e->>'at')::timestamptz end)
          > now() - make_interval(days => greatest(least(p_jours, 90), 1))
  ), agg as (
    select brand,
           count(*)::int as payes,
           array_agg(distinct e->>'c') filter (where coalesce(e->>'c', '') <> '') as createurs,
           array_agg(distinct e->>'c') filter (where (e->>'roster') = 'true' and coalesce(e->>'c', '') <> '') as roster,
           max(case when (e->>'at') ~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}' then (e->>'at')::timestamptz end) as dernier
    from p
    group by brand
  )
  select a.brand, a.payes, coalesce(a.createurs, '{}'), coalesce(a.roster, '{}'), a.dernier
  from agg a
  order by cardinality(coalesce(a.createurs, '{}')) desc, a.payes desc, a.dernier desc
  limit greatest(least(p_limite, 200), 1);
$$;

revoke all on function public.radar_marques_chaudes(int, int) from public, anon, authenticated;
grant execute on function public.radar_marques_chaudes(int, int) to service_role;

-- Compteur de demandes à Meta (sql/2026-10-13-instagram-quota) : une ligne, écrite
-- par les fonctions Instagram, lue par l'agence (Sourcing, Scouting).
create table if not exists public.ig_quota (
  id   int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  at   timestamptz not null default now()
);
alter table public.ig_quota enable row level security;
revoke all on public.ig_quota from anon;
drop policy if exists ig_quota_agency_read on public.ig_quota;
create policy ig_quota_agency_read on public.ig_quota for select to authenticated using (public.is_agency());

-- YouTube · Sourcing (sql/2026-10-14-youtube-sourcing) : chaînes lues par yt-sourcing
-- (cache 7 j) et unités YouTube consommées par jour. Lecture agence, écriture serveur.
create table if not exists public.yt_channels (
  id   text primary key,
  data jsonb not null,
  at   timestamptz not null default now()
);
create table if not exists public.yt_quota (
  day   date primary key,
  units int not null default 0
);
alter table public.yt_channels enable row level security;
alter table public.yt_quota    enable row level security;
revoke all on public.yt_channels from anon;
revoke all on public.yt_quota    from anon;
drop policy if exists yt_channels_agency_read on public.yt_channels;
create policy yt_channels_agency_read on public.yt_channels for select to authenticated using (public.is_agency());
drop policy if exists yt_quota_agency_read on public.yt_quota;
create policy yt_quota_agency_read on public.yt_quota for select to authenticated using (public.is_agency());

-- TikTok · connexion des créatrices (sql/2026-10-14-tiktok-connexion ; cron tt-sync-quotidien
-- dans ce fichier daté) : jetons dans tt_accounts (aucune politique), chiffres dans
-- creators.tt / collabs.tt (écrits par tt-sync, garde tt_guard comme pour ig).
create table if not exists public.tt_accounts (
  creator_id         uuid primary key references public.creators(id) on delete cascade,
  open_id            text not null,
  username           text,
  token              text not null,
  expires_at         timestamptz,
  refresh_token      text,
  refresh_expires_at timestamptz,
  scopes             text,
  connected_at       timestamptz default now(),
  refreshed_at       timestamptz
);
alter table public.tt_accounts enable row level security;
revoke all on public.tt_accounts from anon, authenticated;

alter table public.creators add column if not exists tt jsonb;
alter table public.collabs  add column if not exists tt jsonb;

-- Même garde que creators.ig : une créatrice ne peut pas écrire ses propres chiffres.
create or replace function public.tt_guard() returns trigger
  language plpgsql set search_path = public as $$
begin
  if public.is_agency()
     or coalesce(auth.role(), '') = 'service_role'
     or current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.tt := null;
  else
    new.tt := old.tt;
  end if;
  return new;
end $$;
drop trigger if exists creators_tt_guard on public.creators;
create trigger creators_tt_guard before insert or update on public.creators
  for each row execute function public.tt_guard();

-- TikTok · radar à collabs (sql/2026-10-14-tiktok-radar ; cron tt-radar-quotidien dans ce
-- fichier daté) : contenus sponsorisés en France (API Commercial Content de TikTok).
create table if not exists public.tt_commercial (
  id         text primary key,                 -- id du contenu chez TikTok
  created    date,                             -- date de publication
  label      text,                             -- « Paid partnership »…
  brands     text[] not null default '{}',     -- marques qui paient
  creator    text,                             -- @ TikTok de la créatrice (minuscules)
  video_url  text,
  cover      text,
  country    text not null default 'FR',
  fetched_at timestamptz not null default now()
);
create index if not exists tt_commercial_created_idx on public.tt_commercial (created desc);
create index if not exists tt_commercial_creator_idx on public.tt_commercial (creator);
create table if not exists public.tt_brand_status (
  brand  text primary key,                     -- nom de marque en minuscules, sans accents
  status text not null default 'nouveau' check (status in ('nouveau', 'ignore', 'pipeline')),
  at     timestamptz not null default now()
);
alter table public.tt_commercial   enable row level security;
alter table public.tt_brand_status enable row level security;
revoke all on public.tt_commercial   from anon;
revoke all on public.tt_brand_status from anon;
drop policy if exists tt_commercial_agency_read on public.tt_commercial;
create policy tt_commercial_agency_read on public.tt_commercial for select to authenticated using (public.is_agency());
drop policy if exists tt_brand_status_agency on public.tt_brand_status;
create policy tt_brand_status_agency on public.tt_brand_status for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- YouTube · radar à collabs (sql/2026-10-14-youtube-radar ; cron yt-radar-quotidien dans ce
-- fichier daté) : vidéos sponsorisées des créatrices, regroupées par marque.
create table if not exists public.yt_radar (
  brand      text primary key,                -- clé de marque (minuscules, sans ponctuation)
  name       text not null,                   -- nom affiché
  posts      jsonb not null default '[]'::jsonb,
  status     text not null default 'nouveau' check (status in ('nouveau', 'ignore', 'pipeline')),
  first_seen timestamptz not null default now(),
  last_seen  timestamptz not null default now()
);
alter table public.yt_radar enable row level security;
revoke all on public.yt_radar from anon;
drop policy if exists yt_radar_agency_read on public.yt_radar;
create policy yt_radar_agency_read on public.yt_radar for select to authenticated using (public.is_agency());
drop policy if exists yt_radar_agency_update on public.yt_radar;
create policy yt_radar_agency_update on public.yt_radar for update to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- YouTube · connexion des créatrices (sql/2026-10-14-youtube-connexion ; cron yt-sync-quotidien
-- dans ce fichier daté) : jetons dans yt_accounts (aucune politique), chiffres dans creators.yt.
create table if not exists public.yt_accounts (
  creator_id    uuid primary key references public.creators(id) on delete cascade,
  channel_id    text not null,
  title         text,
  token         text,
  expires_at    timestamptz,
  refresh_token text not null,
  scopes        text,
  connected_at  timestamptz default now(),
  refreshed_at  timestamptz
);
alter table public.yt_accounts enable row level security;
revoke all on public.yt_accounts from anon, authenticated;

alter table public.creators add column if not exists yt jsonb;

alter table public.collabs add column if not exists yt jsonb;

create or replace function public.yt_guard() returns trigger
  language plpgsql set search_path = public as $$
begin
  if public.is_agency()
     or coalesce(auth.role(), '') = 'service_role'
     or current_user in ('postgres', 'service_role', 'supabase_admin') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.yt := null;
  else
    new.yt := old.yt;
  end if;
  return new;
end $$;
drop trigger if exists creators_yt_guard on public.creators;
create trigger creators_yt_guard before insert or update on public.creators
  for each row execute function public.yt_guard();

-- Instagram · DM de TTP, posts programmés, agences concurrentes
-- (sql/2026-10-14-instagram-dm-posts-concurrents ; crons ig-inbox-horaire et
-- ig-publish-minute dans ce fichier daté, pas ici).
-- 1. Messages privés ---------------------------------------------------------
create table if not exists public.ig_threads (
  id           text primary key,              -- id de conversation chez Meta
  username     text,                          -- @ de l'interlocuteur, minuscules
  name         text,
  igsid        text,                          -- id Instagram de l'interlocuteur (propre à TTP)
  picture      text,
  followers    int,
  updated_at   timestamptz,                   -- dernier message
  last_text    text,
  last_from_me boolean,
  emails       text[] not null default '{}',  -- emails donnés par l'interlocuteur
  contact_id   uuid references public.contacts(id) on delete set null,
  hidden       boolean not null default false,
  synced_at    timestamptz not null default now()
);
-- Date du premier message (import de l'historique, sql/2026-11-24-dm-historique).
alter table public.ig_threads add column if not exists first_at timestamptz;
create index if not exists ig_threads_updated_idx  on public.ig_threads (updated_at desc);
create index if not exists ig_threads_username_idx on public.ig_threads (username);
create table if not exists public.ig_messages (
  id        text primary key,                 -- id du message chez Meta
  thread_id text not null references public.ig_threads(id) on delete cascade,
  at        timestamptz not null,
  me        boolean not null default false,   -- envoyé par TTP
  text      text not null default ''
);
create index if not exists ig_messages_thread_idx on public.ig_messages (thread_id, at);
-- Photos, vidéos, vocaux et partages d'un message, lus à part par ig-inbox :
-- [{ kind, path?, src?, link?, name? }] (sql/2026-10-28-dm-instagram-medias).
alter table public.ig_messages add column if not exists media jsonb;
alter table public.ig_threads  enable row level security;
alter table public.ig_messages enable row level security;
revoke all on public.ig_threads  from anon;
revoke all on public.ig_messages from anon;
drop policy if exists ig_threads_agency_read on public.ig_threads;
create policy ig_threads_agency_read on public.ig_threads for select to authenticated using (public.is_agency());
drop policy if exists ig_threads_agency_update on public.ig_threads;
create policy ig_threads_agency_update on public.ig_threads for update to authenticated
  using (public.is_agency()) with check (public.is_agency());
drop policy if exists ig_messages_agency_read on public.ig_messages;
create policy ig_messages_agency_read on public.ig_messages for select to authenticated using (public.is_agency());
-- Fichiers des DM (photos, vidéos, vocaux, partages : colonne media ci-dessus, même script
-- sql/2026-10-28-dm-instagram-medias) : ig-inbox les recopie dans ce bucket PRIVÉ, car leurs
-- adresses chez Meta expirent. Lecture par l'agence seulement (liens signés d'une heure),
-- écriture par le serveur seulement. Pas de limite de taille ni de type, comme en production.
insert into storage.buckets (id, name, public)
  values ('ig-media', 'ig-media', false)
  on conflict (id) do update set public = false;
drop policy if exists ig_media_agency_read on storage.objects;
create policy ig_media_agency_read on storage.objects for select to authenticated
  using (bucket_id = 'ig-media' and public.is_agency());

-- 2. Posts programmés ----------------------------------------------------------
create table if not exists public.ig_planned (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null default 'post' check (kind in ('post', 'carrousel', 'reel', 'story')),
  caption       text not null default '' check (char_length(caption) <= 2200),
  media         jsonb not null default '[]'::jsonb,   -- [{ url, path, type: image|video, w, h }]
  cover_url     text,                                 -- couverture d'un reel (facultative)
  collaborators text[] not null default '{}',         -- 3 @ max, invités en collaboration
  share_to_feed boolean not null default true,        -- reel : aussi dans la grille
  template      text,                                 -- signature | collab | null
  ref           jsonb,                                -- { creator, collab_id, brand }
  scheduled_at  timestamptz,                          -- null = brouillon
  status        text not null default 'brouillon'
                check (status in ('brouillon', 'programme', 'en_cours', 'publie', 'erreur')),
  container_id  text,                                 -- préparation chez Meta (serveur)
  children      jsonb,                                -- carrousel : une préparation par photo
  started_at    timestamptz,
  media_id      text,
  permalink     text,
  error         text,
  attempts      int not null default 0,
  lock_until    timestamptz,                          -- verrou : jamais publié deux fois
  created_by    text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  published_at  timestamptz
);
create index if not exists ig_planned_due_idx on public.ig_planned (status, scheduled_at);
-- Un contenu modifié repart de zéro chez Meta (sinon on publierait l'ancienne version).
create or replace function public.ig_planned_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    if (new.kind, new.caption, new.media, new.cover_url, new.collaborators, new.share_to_feed)
       is distinct from (old.kind, old.caption, old.media, old.cover_url, old.collaborators, old.share_to_feed) then
      new.container_id := null;
      new.children := null;
      new.started_at := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists ig_planned_touch on public.ig_planned;
create trigger ig_planned_touch before insert or update on public.ig_planned
  for each row execute function public.ig_planned_touch();
alter table public.ig_planned enable row level security;
revoke all on public.ig_planned from anon;
drop policy if exists ig_planned_agency on public.ig_planned;
create policy ig_planned_agency on public.ig_planned for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- Photos et vidéos des posts : lecture publique (Meta les télécharge), écriture agence.
insert into storage.buckets (id, name, public, allowed_mime_types)
  values ('ig-posts', 'ig-posts', true, array['image/jpeg', 'video/mp4', 'video/quicktime'])
  on conflict (id) do update set public = true, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists ig_posts_obj_agency on storage.objects;
create policy ig_posts_obj_agency on storage.objects for all to authenticated
  using (bucket_id = 'ig-posts' and public.is_agency())
  with check (bucket_id = 'ig-posts' and public.is_agency());

-- 3. Agences concurrentes ------------------------------------------------------
create table if not exists public.ig_rivals (
  username  text primary key check (username ~ '^[a-z0-9._]{1,30}$'),
  self      boolean not null default false,          -- le compte de TTP, pour comparer
  data      jsonb,                                   -- dernier relevé (abonnés, rythme…)
  history   jsonb not null default '[]'::jsonb,      -- [{ d, f, p }] un point par jour
  creators  jsonb not null default '[]'::jsonb,      -- créatrices mises en avant
  brands    jsonb not null default '[]'::jsonb,      -- marques avec qui elle travaille
  why       text,                                    -- raison si illisible (compte perso…)
  added_at  timestamptz not null default now(),
  read_at   timestamptz
);
alter table public.ig_rivals enable row level security;
revoke all on public.ig_rivals from anon;
drop policy if exists ig_rivals_agency_read on public.ig_rivals;
create policy ig_rivals_agency_read on public.ig_rivals for select to authenticated using (public.is_agency());
drop policy if exists ig_rivals_agency_insert on public.ig_rivals;
create policy ig_rivals_agency_insert on public.ig_rivals for insert to authenticated with check (public.is_agency());
drop policy if exists ig_rivals_agency_delete on public.ig_rivals;
create policy ig_rivals_agency_delete on public.ig_rivals for delete to authenticated using (public.is_agency() and not self);

-- 4. Dernier passage des fonctions -----------------------------------------------
create table if not exists public.ig_sync_state (
  key  text primary key,
  data jsonb not null default '{}'::jsonb,
  at   timestamptz not null default now()
);
alter table public.ig_sync_state enable row level security;
revoke all on public.ig_sync_state from anon;
drop policy if exists ig_sync_state_agency_read on public.ig_sync_state;
create policy ig_sync_state_agency_read on public.ig_sync_state for select to authenticated using (public.is_agency());


-- DONNÉES AGENCE PURES : agence seulement
-- contacts : partagés — l'agence voit/gère tout ; le créateur voit ceux de l'agence
-- (creator NULL) + ajoute/gère les siens (creator = son nom). (sql/12)
-- LECTURE large (agence + contacts partagés `creator is null` + les siens) MAIS
-- ÉCRITURE (INSERT/UPDATE/DELETE) réservée à `is_agency() or creator = my_creator()` :
-- sans ce découpage, la branche `creator is null` dans un `for all` laissait tout
-- compte connecté SUPPRIMER/réattribuer le carnet partagé de l'agence. (audit 2026-07-13)
create policy contacts_read  on public.contacts for select to authenticated
  using (public.is_agency() or creator is null or creator = public.my_creator());
create policy contacts_write on public.contacts for all to authenticated
  using (public.is_agency() or creator = public.my_creator())
  with check (public.is_agency() or creator = public.my_creator());
-- invoices : ÉCRITURE réservée à l'agence ; le créateur ne peut que LIRE les siennes.
-- (Comme documents : un `for all` incluant le créateur le laissait modifier/insérer/
--  supprimer ses propres factures — falsifier le CA, effacer une facture en retard.)
-- Finance : l'accès AGENCE aux factures est réservé aux FONDATEURS (is_founder()).
create policy invoices_agency       on public.invoices for all    to authenticated
  using (public.is_founder()) with check (public.is_founder());
create policy invoices_creator_read on public.invoices for select to authenticated
  using (public.is_founder() or creator = public.my_creator());
create policy prospects_agency   on public.prospects   for all to authenticated using (public.is_agency()) with check (public.is_agency());
-- module_rows : blob agence ; la ligne '__finance_state__' (argent) et la ligne du coffre
-- '__app_state__:credVault' aux seuls fondateurs (sql/2026-10-25-finance-fondateurs.sql,
-- sql/2026-12-13-blob-decoupe.sql).
create policy module_rows_agency on public.module_rows for all to authenticated
  using (public.is_agency() and (not public.app_module_fondateurs(module) or public.is_founder()))
  with check (public.is_agency() and (not public.app_module_fondateurs(module) or public.is_founder()));

-- DONNÉES PAR CRÉATEUR : agence = tout ; créateur = uniquement les siennes
create policy todos_scoped  on public.todos  for all to authenticated
  using (public.is_agency() or creator = public.my_creator()) with check (public.is_agency() or creator = public.my_creator());
create policy briefs_scoped on public.briefs for all to authenticated
  using (public.is_agency() or creator = public.my_creator()) with check (public.is_agency() or creator = public.my_creator());
create policy gifting_scoped on public.gifting for all to authenticated
  using (public.is_agency() or creator = public.my_creator()) with check (public.is_agency() or creator = public.my_creator());
create policy ideas_scoped  on public.ideas  for all to authenticated
  using (public.is_agency() or creator = public.my_creator()) with check (public.is_agency() or creator = public.my_creator());

-- COLLABS : agence = tout ; créatrice = ses collabs. `collab_steps` = historique
-- daté (lecture agence + créatrice liée ; écrit surtout par le trigger DEFINER).
create policy collabs_scoped on public.collabs for all to authenticated
  using (public.is_agency() or creator = public.my_creator())
  with check (public.is_agency() or creator = public.my_creator());
create policy collab_steps_read on public.collab_steps for select to authenticated
  using (public.is_agency() or exists (
    select 1 from public.collabs c where c.id = collab_steps.collab_id and c.creator = public.my_creator()));
create policy collab_steps_agency on public.collab_steps for all to authenticated
  using (public.is_agency()) with check (public.is_agency());
-- updated_at auto + journalisation datée de chaque changement d'étape.
create or replace function public.collabs_touch() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists collabs_touch_upd on public.collabs;
create trigger collabs_touch_upd before update on public.collabs
  for each row execute function public.collabs_touch();
create or replace function public.collabs_log_step() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (tg_op = 'INSERT') then
    insert into public.collab_steps(collab_id, step, reached_at)
      values (new.id, new.step, coalesce(new.created_at, now()));
  elsif (tg_op = 'UPDATE' and new.step is distinct from old.step) then
    insert into public.collab_steps(collab_id, step, reached_at) values (new.id, new.step, now());
  end if;
  return new;
end $$;
drop trigger if exists collabs_log_step_ins on public.collabs;
create trigger collabs_log_step_ins after insert on public.collabs
  for each row execute function public.collabs_log_step();
drop trigger if exists collabs_log_step_upd on public.collabs;
create trigger collabs_log_step_upd after update on public.collabs
  for each row execute function public.collabs_log_step();

-- Collab au centre (sql/2026-10-23-collab-id.sql) : collab_id sur factures, tâches,
-- rendez-vous, briefs, gifting ; un créateur ne relie qu'à SES collabs.
-- 1) Colonne collab_id + index
alter table public.invoices add column if not exists collab_id uuid references public.collabs(id) on delete set null;
alter table public.todos    add column if not exists collab_id uuid references public.collabs(id) on delete set null;
alter table public.events   add column if not exists collab_id uuid references public.collabs(id) on delete set null;
alter table public.briefs   add column if not exists collab_id uuid references public.collabs(id) on delete set null;
alter table public.gifting  add column if not exists collab_id uuid references public.collabs(id) on delete set null;
create index if not exists invoices_collab_idx on public.invoices (collab_id);
create index if not exists todos_collab_idx    on public.todos (collab_id);
create index if not exists events_collab_idx   on public.events (collab_id);
create index if not exists briefs_collab_idx   on public.briefs (collab_id);
create index if not exists gifting_collab_idx  on public.gifting (collab_id);
-- Dépôt d'un créateur relié à sa collab (sql/2026-11-27-reperes-depots-infos.sql).
alter table public.documents add column if not exists collab_id uuid references public.collabs(id) on delete set null;
create index if not exists documents_collab_id_idx on public.documents (collab_id);
-- Prospects : proposition venue de Tarifs + lien contact / collab (sql/2026-10-23-prospects-proposition.sql).
alter table public.prospects add column if not exists creator      text;
alter table public.prospects add column if not exists deliverables text;
alter table public.prospects add column if not exists proposal     jsonb;
alter table public.prospects add column if not exists contact_id   uuid references public.contacts(id) on delete set null;
alter table public.prospects add column if not exists collab_id    uuid references public.collabs(id) on delete set null;
create index if not exists prospects_contact_idx on public.prospects (contact_id);
create index if not exists prospects_collab_idx  on public.prospects (collab_id);
-- Date de la dernière modification d'un prospect (sql/2026-11-27-discussions-createur.sql). La
-- reprise ne se fait qu'une fois ; le déclencheur prospects_touch est posé plus bas, après
-- touch_updated_at_simple().
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'prospects' and column_name = 'updated_at') then
    alter table public.prospects add column updated_at timestamptz not null default now();
    -- Reprise, avant la pose du déclencheur : la date de création.
    update public.prospects set updated_at = coalesce(created_at, updated_at);
  end if;
end $$;

-- Espace créateur › Missions › « En discussion » (sql/2026-10-23-negociations-createur.sql) :
-- colonnes non sensibles de SES négociations, sans ouvrir la table prospects. Seulement à partir
-- du premier contact, et rien après 60 jours sans modification (sql/2026-11-27-discussions-createur.sql).
create or replace function public.creator_discussions(p_creator text default null)
returns table (id uuid, brand text, deliverables text, stage text, created_at timestamptz)
  language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.brand, p.deliverables, p.stage, p.created_at
    from public.prospects p
   where p.collab_id is null
     and lower(btrim(coalesce(p.creator, ''))) <> ''
     and lower(btrim(p.creator)) = lower(btrim(
           case when public.is_agency() then coalesce(p_creator, '') else coalesce(public.my_creator(), '') end))
     -- À partir du premier contact : jamais une marque seulement repérée, ni une piste perdue.
     and lower(btrim(coalesce(p.stage, ''))) in ('contact', 'contactée', 'négociation', 'en négociation', 'signé', 'signée')
     -- Rien de neuf depuis 60 jours : la discussion est éteinte.
     and coalesce(p.updated_at, p.created_at) >= now() - interval '60 days'
   order by p.created_at desc
   limit 50;
$$;
revoke all on function public.creator_discussions(text) from public, anon;
grant execute on function public.creator_discussions(text) to authenticated;

-- Espace créateur › Agenda (sql/2026-11-04-echeances-createur.sql) : les fins de contrat
-- (`contractDeadlines`) et les exclusivités CONFIRMÉES (`exclusivites`, pas celles « à
-- confirmer ») du créateur connecté, lues dans le blob agence (module_rows, qu'il ne peut
-- pas lire), et ses droits d'utilisation en cours (`usageRights`, sql/2026-12-01-echeances-createur-droits.sql).
-- Rien d'autre ne sort (ni montant, ni note interne). L'agence peut demander celles
-- d'un créateur précis (p_creator), comme creator_discussions. Appelée par
-- supabase.rpc('creator_echeances') dans src/views/CreatorSpace.tsx.
create or replace function public.creator_echeances(p_creator text default null)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  with me as (
    select lower(btrim(case when public.is_agency() then coalesce(p_creator, '') else coalesce(public.my_creator(), '') end)) as n
  ), blob as (
    select a::jsonb as j from public.module_rows where module = '__app_state__' limit 1
  ), dl as (
    select d from blob, me,
      jsonb_array_elements(case when jsonb_typeof(blob.j -> 'contractDeadlines') = 'array' then blob.j -> 'contractDeadlines' else '[]'::jsonb end) d
    where me.n <> '' and jsonb_typeof(d) = 'object' and lower(btrim(coalesce(d ->> 'creator', ''))) = me.n
  ), ex as (
    select x from blob, me,
      jsonb_array_elements(case when jsonb_typeof(blob.j -> 'exclusivites') = 'array' then blob.j -> 'exclusivites' else '[]'::jsonb end) x
    where me.n <> '' and jsonb_typeof(x) = 'object'
      and lower(btrim(coalesce(x ->> 'creator', ''))) = me.n
      and coalesce(x -> 'pending', 'false'::jsonb) <> 'true'::jsonb
  ), dr as (
    select u from blob, me,
      jsonb_array_elements(case when jsonb_typeof(blob.j -> 'usageRights') = 'array' then blob.j -> 'usageRights' else '[]'::jsonb end) u
    where me.n <> '' and jsonb_typeof(u) = 'object'
      and lower(btrim(coalesce(u ->> 'createur', ''))) = me.n
      and coalesce(u -> 'clos', 'false'::jsonb) <> 'true'::jsonb
  )
  select jsonb_build_object(
    'contrats', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d ->> 'id', 'creator', d ->> 'creator', 'type', d ->> 'type', 'start', d ->> 'start', 'months', d -> 'months')) from dl), '[]'::jsonb),
    'exclusivites', coalesce((select jsonb_agg(jsonb_build_object(
        'id', x ->> 'id', 'creator', x ->> 'creator', 'brand', x ->> 'brand', 'scope', x ->> 'scope',
        'competitors', coalesce(x -> 'competitors', '[]'::jsonb), 'start', x ->> 'start', 'end', x ->> 'end')) from ex), '[]'::jsonb),
    'droits', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u ->> 'id', 'brand', u ->> 'marque', 'type', u ->> 'type', 'start', u ->> 'debut', 'end', u ->> 'fin',
        'content', u ->> 'contenu')) from dr), '[]'::jsonb)
  );
$$;
revoke all on function public.creator_echeances(text) from public, anon;
grant execute on function public.creator_echeances(text) to authenticated;


-- 2) Garde : hors agence, collab_id doit être vide ou une collab du créateur connecté.
--    Sans compte connecté (serveur, SQL Editor) : rien n'est bloqué (sql/2026-10-25-audit).
create or replace function public.collab_link_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.collab_id is null or auth.uid() is null or public.is_agency() then return new; end if;
  if tg_op = 'UPDATE' and new.collab_id is not distinct from old.collab_id then return new; end if;
  if not exists (select 1 from public.collabs c where c.id = new.collab_id and c.creator = public.my_creator()) then
    raise exception 'collab_id interdit' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists todos_collab_link_guard on public.todos;
create trigger todos_collab_link_guard before insert or update of collab_id on public.todos
  for each row execute function public.collab_link_guard();
drop trigger if exists events_collab_link_guard on public.events;
create trigger events_collab_link_guard before insert or update of collab_id on public.events
  for each row execute function public.collab_link_guard();
drop trigger if exists gifting_collab_link_guard on public.gifting;
create trigger gifting_collab_link_guard before insert or update of collab_id on public.gifting
  for each row execute function public.collab_link_guard();
drop trigger if exists briefs_collab_link_guard on public.briefs;
create trigger briefs_collab_link_guard before insert or update of collab_id on public.briefs
  for each row execute function public.collab_link_guard();
drop trigger if exists invoices_collab_link_guard on public.invoices;
create trigger invoices_collab_link_guard before insert or update of collab_id on public.invoices
  for each row execute function public.collab_link_guard();
drop trigger if exists documents_collab_link_guard on public.documents;
create trigger documents_collab_link_guard before insert or update of collab_id on public.documents
  for each row execute function public.collab_link_guard();

-- Briefs ⇄ Collabs (sql/2026-11-04-briefs-collabs-synchro.sql) : toujours à jour, sans
-- saisie à la main.
-- 1) Une nouvelle collab (active ou gagnée) crée son brief (marque, créateur, livrables),
--    relié par briefs.collab_id et collabs.brief_id.
-- 2) L'étape de la collab fixe le statut du brief : 1 Signature → « attente »,
--    2 Brief transmis à 5 Validation → « cours », 6 Publication et après → « terminé ».
-- 3) Un brief passé « cours » ou « terminé » par l'agence fait AVANCER la collab (étape 2
--    ou 6 au moins), jamais reculer. Un créateur qui change le statut de son brief ne
--    touche pas à la collab.
-- La condition pg_trigger_depth() < 2 des déclencheurs de mise à jour évite la boucle
-- collab ⇄ brief. Le rattrapage des collabs existantes du script daté (données) n'est pas
-- repris ici.
create or replace function public.brief_status_for_step(p_step integer)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case when coalesce(p_step, 1) <= 1 then 'attente'
              when p_step <= 5 then 'cours'
              else 'terminé' end
$$;

-- Étape minimale qu'un statut de brief impose à sa collab (null = aucune).
create or replace function public.collab_step_for_brief(p_status text)
returns integer language sql immutable set search_path = public, pg_temp as $$
  select case lower(coalesce(p_status, ''))
              when 'cours' then 2
              when 'terminé' then 6
              when 'termine' then 6
              else null end
$$;

-- Collab créée → son brief ; étape changée (UPDATE) → statut du brief.
create or replace function public.collabs_sync_brief()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_brief uuid;
begin
  if tg_op = 'INSERT' then
    if new.status not in ('active', 'gagnee') then return new; end if;
    select id into v_brief from public.briefs where collab_id = new.id limit 1;
    if v_brief is null then
      insert into public.briefs (brand, creator, deliverables, due, status, collab_id)
      values (new.brand, new.creator, coalesce(new.deliverables, ''), '—',
              public.brief_status_for_step(new.step), new.id)
      returning id into v_brief;
    end if;
    update public.collabs set brief_id = v_brief where id = new.id and brief_id is distinct from v_brief;
    return new;
  end if;
  if new.step is distinct from old.step then
    update public.briefs
       set status = public.brief_status_for_step(new.step)
     where collab_id = new.id
       and status is distinct from public.brief_status_for_step(new.step);
  end if;
  return new;
end $$;
drop trigger if exists collabs_sync_brief_ins on public.collabs;
create trigger collabs_sync_brief_ins after insert on public.collabs
  for each row execute function public.collabs_sync_brief();
drop trigger if exists collabs_sync_brief_upd on public.collabs;
create trigger collabs_sync_brief_upd after update of step on public.collabs
  for each row when (pg_trigger_depth() < 2) execute function public.collabs_sync_brief();

-- Brief « cours » ou « terminé » (par l'agence, ou sans compte connecté) → la collab
-- avance, jamais ne recule.
create or replace function public.briefs_sync_collab()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_min integer := public.collab_step_for_brief(new.status);
begin
  if new.collab_id is null or v_min is null then return new; end if;
  if new.status is not distinct from old.status and new.collab_id is not distinct from old.collab_id then return new; end if;
  if auth.uid() is not null and not public.is_agency() then return new; end if;
  update public.collabs set step = v_min where id = new.collab_id and coalesce(step, 1) < v_min;
  return new;
end $$;
drop trigger if exists briefs_sync_collab_upd on public.briefs;
create trigger briefs_sync_collab_upd after update of status, collab_id on public.briefs
  for each row when (pg_trigger_depth() < 2) execute function public.briefs_sync_collab();
-- Droits comme en production (sql/2026-11-25-securite-fonctions-anon.sql, puis
-- sql/2026-11-27-securite-lot2.sql) : ces deux fonctions de déclencheur ne s'appellent pas
-- directement ; seuls le propriétaire et service_role gardent le droit d'exécution. Posé
-- ici, juste après leur création : les boucles de sécurité de la fin du fichier le font
-- aussi, mais ce retrait tient même si l'ordre des blocs change.
revoke execute on function public.briefs_sync_collab(), public.collabs_sync_brief() from public, anon, authenticated;

-- events : un événement peut concerner plusieurs créateurs (who = "Nom A, Nom B").
-- LECTURE : le créateur voit tout évènement où son nom figure (liste "Nom A, Nom B"),
-- sauf un rendez-vous INTERNE de l'agence (interne = true, par exemple les « Tâche : … »
-- recopiés des tâches internes) (sql/13, sql/2026-11-24-taches-internes-privees).
-- ÉCRITURE/SUPPRESSION : réservée aux évènements qui le concernent LUI SEUL (who = son
-- nom, strict) et qui ne sont pas internes. Sinon un créateur listé pouvait supprimer un
-- évènement multi-créateurs et propager la suppression à l'agenda Google via
-- events_guard_delete (audit 2026-07-13), ou modifier, supprimer ou créer un rendez-vous
-- interne (2026-11-24). Il ne peut pas non plus taguer d'autres créateurs à sa place.
-- La colonne interne est créée en section 1, avec les autres colonnes d'events.
drop policy if exists events_read  on public.events;
create policy events_read  on public.events for select to authenticated
  using (public.is_agency() or (
    public.my_creator() = any(string_to_array(coalesce(who, ''), ', ')) and not interne));
drop policy if exists events_write on public.events;
create policy events_write on public.events for all to authenticated
  using (public.is_agency() or (who = public.my_creator() and not interne))
  with check (public.is_agency() or (who = public.my_creator() and not interne));

-- MESSAGES : agence = tout ; créateur = les siens + annonces globales (creator NULL).
-- Même découpage que contacts : la branche `creator is null` reste en LECTURE mais
-- jamais en écriture (sinon tout compte supprime/détourne les annonces). (audit 2026-07-13)
create policy messages_read  on public.messages for select to authenticated
  using (public.is_agency() or creator = public.my_creator() or creator is null);
create policy messages_write on public.messages for all to authenticated
  using (public.is_agency() or creator = public.my_creator())
  with check (public.is_agency() or creator = public.my_creator());

-- PROFILES : chacun lit le sien ; l'agence gère tout
create policy profiles_self   on public.profiles for select to authenticated using (user_id = auth.uid());
create policy profiles_agency on public.profiles for all    to authenticated using (public.is_agency()) with check (public.is_agency());

-- DOCUMENTS (métadonnées) : l'agence gère TOUT ; le créateur peut seulement LIRE
-- les siens. Le créateur ne doit PAS pouvoir INSÉRER une ligne : sinon il forge
-- une ligne (creator=lui, path=celui d'un autre) et la policy Storage
-- documents_obj_creator_read lui signerait alors le fichier d'un autre créateur.
drop policy if exists documents_scoped on public.documents;
create policy documents_agency on public.documents for all to authenticated
  using (public.is_agency()) with check (public.is_agency());
create policy documents_creator_read on public.documents for select to authenticated
  using (public.is_agency() or creator = public.my_creator());
-- Dépôt de facture par le créateur (cf. sql/creator-depot-facture.sql) : INSERT autorisé
-- UNIQUEMENT pour lui-même ET dans SON dossier `creator-uploads/<auth.uid()>/…`. La
-- contrainte de chemin est ce qui empêche de forger une ligne pointant vers le fichier
-- d'un autre créateur (que documents_obj_creator_read lui signerait). Pas d'UPDATE/DELETE.
create policy documents_creator_insert on public.documents for insert to authenticated
  with check (
    creator = public.my_creator()
    and path like 'creator-uploads/' || auth.uid()::text || '/%'
  );

-- ----------------------------------------------------------------------------
-- 6) STORAGE : bucket privé `documents` (binaires des fichiers)
--    Accès réservé aux comptes connectés (anonyme = rien). Le cloisonnement
--    par créateur est assuré par la table `documents` ci-dessus + URLs signées.
-- ----------------------------------------------------------------------------
-- 25 Mo au plus par fichier (sql/2026-11-27-securite-lot2), types de fichiers en liste fermée :
-- ni SVG, ni XHTML, ni XML (sql/2026-11-28-stockage-types-dossiers).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('documents','documents', false, 26214400, array[
         'application/pdf',
         'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif',
         'video/*', 'audio/*',
         'text/plain', 'text/csv', 'text/html', 'text/markdown', 'text/rtf', 'text/calendar',
         'application/rtf', 'application/json',
         'application/msword', 'application/vnd.ms-excel', 'application/vnd.ms-powerpoint',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
         'application/vnd.openxmlformats-officedocument.presentationml.presentation',
         'application/vnd.oasis.opendocument.text', 'application/vnd.oasis.opendocument.spreadsheet',
         'application/vnd.oasis.opendocument.presentation',
         'application/vnd.apple.keynote', 'application/vnd.apple.pages', 'application/vnd.apple.numbers',
         'application/x-iwork-keynote-sffkey', 'application/x-iwork-pages-sffpages', 'application/x-iwork-numbers-sffnumbers',
         'application/zip', 'application/x-zip-compressed',
         'application/octet-stream'
       ])
  on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- Les fichiers lourds qu'Alfred partage par lien (plus de 25 Mo, jusqu'à 5 Go) : stockage privé,
-- sans règle d'accès, seul le serveur y écrit (sql/2026-12-01-transferts-lourds.sql).
insert into storage.buckets (id, name, public, file_size_limit)
  values ('transferts', 'transferts', false, 5368709120)
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
-- En attente du oui de Marc (pas reporté ici exprès, le fichier daté fait foi) : bucket privé
-- « contenus » à 500 Mo pour les seules vidéos des créateurs, et colonne documents.bucket
-- (sql/2026-11-30-contenus-500mo.sql). À reporter ici après application.

-- Bucket privé `documents` : l'AGENCE gère tout ; un CRÉATEUR ne peut que LIRE
-- (créer une URL signée) les fichiers rattachés à une de SES fiches documents.
-- (Avant : tout compte authentifié avait accès total au bucket entier.)
drop policy if exists documents_obj_auth on storage.objects;
drop policy if exists documents_obj_agency on storage.objects;
drop policy if exists documents_obj_creator_read on storage.objects;
create policy documents_obj_agency on storage.objects for all to authenticated
  using (bucket_id = 'documents' and public.is_agency())
  with check (bucket_id = 'documents' and public.is_agency());
-- (audit 2026-11-11) sans ce drop, relancer SETUP.sql s'arrêtait ici : « policy already exists ».
drop policy if exists documents_obj_creator_insert on storage.objects;
-- Dans son dossier, avec une extension de la liste (sql/2026-11-28-stockage-types-dossiers).
create policy documents_obj_creator_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'documents'
    and name like 'creator-uploads/' || auth.uid()::text || '/%'
    and storage.filename(name) like '%.%'
    and lower(coalesce(storage.extension(name), '')) = any (array[
      'pdf',
      'jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'avif', 'heic', 'heif',
      'mp4', 'mov', 'm4v', 'webm', 'mp3', 'm4a', 'wav', 'aac',
      'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'odp', 'key', 'pages', 'numbers',
      'csv', 'txt', 'rtf', 'zip'
    ])
  );
create policy documents_obj_creator_read on storage.objects for select to authenticated
  using (
    bucket_id = 'documents'
    and exists (
      select 1 from public.documents d
       where d.path = storage.objects.name and d.creator = public.my_creator()
    )
  );

-- Bucket PUBLIC pour les photos de profil (avatars) : lecture publique (URL
-- permanente), écriture réservée aux comptes connectés. Permet que la photo
-- posée par l'agence OU le créateur soit visible partout (cross-device).
-- Photos seulement, sans SVG, 25 Mo maximum (sql/2026-10-25-audit, sql/2026-11-27-securite-14).
insert into storage.buckets (id, name, public, allowed_mime_types, file_size_limit)
  values ('avatars','avatars', true, array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'], 26214400)
  on conflict (id) do update set allowed_mime_types = excluded.allowed_mime_types,
                                 file_size_limit    = excluded.file_size_limit;

-- Journal des réservations de visio, fonction rdv seulement (sql/2026-11-27-securite-14).
create table if not exists public.rdv_journal (
  id bigserial primary key,
  email text not null,
  cree_le timestamptz not null default now()
);
create index if not exists rdv_journal_cree_le on public.rdv_journal (cree_le);
alter table public.rdv_journal enable row level security;
revoke all on public.rdv_journal from anon, authenticated;
grant select, insert on public.rdv_journal to service_role;
grant usage, select on sequence public.rdv_journal_id_seq to service_role;


-- Lecture : publique (bucket public), pas de policy nécessaire.
-- Upload : une image seulement ; un compte qui n'est pas de l'agence ne dépose que dans
--   creators/<id du compte>/ (sql/2026-11-28-stockage-types-dossiers). Chemins horodatés :
--   jamais de collision, toujours un INSERT neuf.
-- Écrasement / suppression : réservés à l'AGENCE — sinon n'importe quel
--   créateur connecté pouvait supprimer ou remplacer l'avatar d'un autre.
drop policy if exists avatars_obj_rw on storage.objects;
drop policy if exists avatars_obj_insert on storage.objects;
drop policy if exists avatars_obj_update on storage.objects;
drop policy if exists avatars_obj_delete on storage.objects;
create policy avatars_obj_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and storage.filename(name) like '%.%'
    and lower(coalesce(storage.extension(name), '')) = any (array['jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'avif', 'heic', 'heif'])
    and (public.is_agency() or name like 'creators/' || auth.uid()::text || '/%')
  );
create policy avatars_obj_update on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and public.is_agency())
  with check (bucket_id = 'avatars' and public.is_agency());
create policy avatars_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and public.is_agency());

-- ============================================================================
-- 7) MODULES ADDITIONNELS (migrations repliées — idempotent, rejouable)
--    Tout ce qui a été ajouté après la 1re version du schéma. Les crons pg_cron
--    NE sont PAS inclus ici (opérationnels, nécessitent CRON_SECRET) — voir
--    sql/05, sql/06, sql/07, sql/11 et migrations/ pour les planifications.
-- ============================================================================

-- ─── 7.1 Outil email : séquences / inscriptions / journal (sql/03) ───────────
create table if not exists public.email_sequences (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  steps jsonb not null default '[]',        -- [{delay_days, subject, body}]
  active boolean default true,
  created_at timestamptz default now()
);
create table if not exists public.sequence_enrollments (
  id uuid primary key default gen_random_uuid(),
  sequence_id uuid references public.email_sequences(id) on delete cascade,
  contact_email text not null,
  contact_name text,
  step_index int default 0,
  status text default 'active',             -- active | replied | done | stopped
  thread_id text,
  last_sent_at timestamptz,
  next_due_at timestamptz,
  created_at timestamptz default now()
);
create table if not exists public.email_activity (
  id uuid primary key default gen_random_uuid(),
  contact_email text,
  contact_name text,
  direction text default 'out',             -- out | in
  subject text,
  snippet text,
  source text default 'manual',             -- sequence | mediakit | inbox | manual
  thread_id text,
  gmail_message_id text,
  sequence_id uuid,
  created_at timestamptz default now()
);
create index if not exists seq_enroll_due_idx         on public.sequence_enrollments (status, next_due_at);
create index if not exists email_activity_contact_idx on public.email_activity (contact_email, created_at);
create unique index if not exists email_activity_gmail_msg_uidx on public.email_activity (gmail_message_id) where gmail_message_id is not null;
create index if not exists email_activity_dir_created_idx on public.email_activity (direction, created_at desc);
-- Cloche des mails (sql/2026-11-18-cloche-mails-lus.sql) : gmail-poll note quand le mail a
-- été lu dans Gmail ou Spark (read_at) et de quelle boîte il vient (box).
alter table public.email_activity add column if not exists read_at timestamptz;
alter table public.email_activity add column if not exists box text;
-- « Envoyé par » (sql/2026-11-25-mails-envoye-par.sql) : qui de l'équipe a envoyé le mail.
alter table public.email_activity add column if not exists envoye_par uuid;
alter table public.email_activity add column if not exists envoye_par_nom text;
create index if not exists email_activity_thread_idx on public.email_activity (thread_id) where thread_id is not null;
alter table public.email_sequences      enable row level security;
alter table public.sequence_enrollments enable row level security;
alter table public.email_activity       enable row level security;
drop policy if exists email_sequences_agency      on public.email_sequences;
drop policy if exists sequence_enrollments_agency on public.sequence_enrollments;
drop policy if exists email_activity_agency       on public.email_activity;
create policy email_sequences_agency      on public.email_sequences      for all to authenticated using (public.is_agency()) with check (public.is_agency());
create policy sequence_enrollments_agency on public.sequence_enrollments for all to authenticated using (public.is_agency()) with check (public.is_agency());
create policy email_activity_agency       on public.email_activity       for all to authenticated using (public.is_agency()) with check (public.is_agency());

-- ─── 7.2 Journal des crashs de rendu (sql/08) ────────────────────────────────
-- Écriture : uniquement via l'Edge Function report-error (service role, bypass RLS).
-- Lecture  : réservée à l'agence.
create table if not exists public.error_log (
  id              uuid primary key default gen_random_uuid(),
  message         text,
  page            text,
  stack           text,
  component_stack text,
  url             text,
  user_agent      text,
  role            text,
  created_at      timestamptz default now()
);
alter table public.error_log enable row level security;
drop policy if exists error_log_agency_read on public.error_log;
create policy error_log_agency_read on public.error_log
  for select to authenticated using (public.is_agency());
-- « Marquer résolu » (2026-10-03)
alter table public.error_log add column if not exists resolved_at timestamptz;
create index if not exists error_log_created_idx on public.error_log (created_at desc);
drop policy if exists error_log_agency_update on public.error_log;
create policy error_log_agency_update on public.error_log
  for update to authenticated using (public.is_agency()) with check (public.is_agency());

-- ─── 7.3 Abonnements Web Push (push-subscriptions.sql) ───────────────────────
create table if not exists public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  endpoint   text not null unique,
  p256dh     text not null,
  auth       text not null,
  user_id    uuid references auth.users(id) on delete set null,
  ua         text,
  created_at timestamptz default now()
);
alter table public.push_subscriptions enable row level security;
drop policy if exists push_sub_ins on public.push_subscriptions;
drop policy if exists push_sub_upd on public.push_subscriptions;
drop policy if exists push_sub_del on public.push_subscriptions;
drop policy if exists push_sub_sel on public.push_subscriptions;
-- Chaque appareil ne gère QUE son propre abonnement ; l'agence peut lire/supprimer.
-- Les Edge Functions (service_role) bypassent la RLS → le push serveur marche.
create policy push_sub_sel on public.push_subscriptions for select to authenticated
  using (public.is_agency() or user_id = auth.uid());
create policy push_sub_ins on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid());
create policy push_sub_upd on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy push_sub_del on public.push_subscriptions for delete to authenticated
  using (public.is_agency() or user_id = auth.uid());

-- Journal des rappels du matin aux créateurs (sql/2026-11-30-rappels-createurs.sql) : un par
-- créateur et par jour (clé primaire), écrit par daily-digest (rôle service) seulement.
create table if not exists public.rappels_createurs (
  creator    text not null,
  jour       date not null,
  type       text not null check (length(type) between 1 and 40),
  ref        text check (ref is null or length(ref) <= 100),
  created_at timestamptz not null default now(),
  primary key (creator, jour)
);
alter table public.rappels_createurs enable row level security;
revoke all on public.rappels_createurs from anon;
revoke insert, update, delete on public.rappels_createurs from authenticated;
grant select on public.rappels_createurs to authenticated;
drop policy if exists rappels_createurs_lecture on public.rappels_createurs;
create policy rappels_createurs_lecture on public.rappels_createurs for select to authenticated
  using (public.is_agency() or creator = public.my_creator());

-- Mail du soir aux créateurs sans notifications (sql/2026-12-29-mail-du-soir.sql) : ce qu'aucune
-- notification n'a porté, et un mail par créateur et par jour (clé primaire). Serveur seulement
-- (rôle service) ; « sans_freelance » est posée avec toutes les autres, en fin de fichier.
create table if not exists public.nouvelles_createurs (
  id         uuid primary key default gen_random_uuid(),
  creator    text not null check (length(creator) between 1 and 200),
  genre      text not null check (length(genre) between 1 and 60),
  titre      text not null default '' check (length(titre) <= 300),
  texte      text not null default '' check (length(texte) <= 1000),
  url        text not null default '/' check (length(url) <= 2000),
  nombre     integer not null default 1 check (nombre >= 0),
  qui        text check (qui is null or length(qui) <= 200),
  created_at timestamptz not null default now(),
  vu_le      timestamptz,
  mail_le    timestamptz
);
create index if not exists nouvelles_createurs_a_dire
  on public.nouvelles_createurs (creator, created_at) where mail_le is null and vu_le is null;

create table if not exists public.mails_du_soir (
  creator    text not null,
  jour       date not null,
  nouvelles  integer not null default 0,
  created_at timestamptz not null default now(),
  primary key (creator, jour)
);

alter table public.nouvelles_createurs enable row level security;
alter table public.mails_du_soir enable row level security;
revoke all on public.nouvelles_createurs, public.mails_du_soir from anon, authenticated;
grant all on public.nouvelles_createurs, public.mails_du_soir to service_role;
-- L'espace du créateur s'ouvre : ce qu'il n'avait pas reçu est vu, aucun mail ne le redira.
create or replace function public.nouvelles_vues() returns void
  language sql security definer set search_path = public, pg_temp as $$
  update public.nouvelles_createurs set vu_le = now()
  where creator = (select public.my_creator()) and vu_le is null and mail_le is null;
$$;
revoke all on function public.nouvelles_vues() from public, anon;
grant execute on function public.nouvelles_vues() to authenticated;

-- ─── 7.4 Blob agence : écriture atomique + backup quotidien (sql/07) ──────────
-- app_state_set : écrit UNE clé du blob __app_state__ en une instruction (jsonb_set
-- sous verrou de ligne) → deux sauvegardes concurrentes ne s'écrasent plus.
-- Le coalesce de la mise à jour compte : jsonb_set(…, NULL) renverrait NULL et effacerait
-- TOUT le blob (2026-10-15). Les clés « argent » (app_finance_key) vont dans la ligne
-- '__finance_state__', réservée aux fondateurs ; app_state_merge et app_state_list font de
-- même (sql/2026-10-25-finance-fondateurs.sql).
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

-- app_state_set_si : écrit UNE clé seulement si elle vaut encore, en base, ce que le poste
-- avait lu (p_avant) ; sinon n'écrit rien et renvoie {"ok": false, "actuel": …}. L'app
-- réapplique sa modification sur cette version, ou recharge et prévient : plus d'écrasement
-- entre deux postes (sql/2026-12-13-ecriture-conditionnelle.sql, idée 4 du 13/12).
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

-- Réponses de mails préparées par Claude (sql/2026-10-21-reponses-claude.sql).
create table if not exists public.mail_reply_drafts (
  id         uuid primary key default gen_random_uuid(),
  thread_id  text not null,
  box        text not null,
  body       text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  used_at    timestamptz
);
create index if not exists mail_reply_drafts_thread_idx on public.mail_reply_drafts (thread_id, created_at desc);
alter table public.mail_reply_drafts enable row level security;
revoke all on public.mail_reply_drafts from anon;
drop policy if exists mail_reply_drafts_agency on public.mail_reply_drafts;
create policy mail_reply_drafts_agency on public.mail_reply_drafts for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- Écritures PARTIELLES (sql/2026-10-21-ecritures-partielles.sql) : seulement les entrées
-- touchées, ligne verrouillée → deux postes ne s'écrasent plus.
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

-- app_state_list : liste d'entrées {id, …} d'une clé du blob. Les entrées existantes sont
-- remplacées sur place, retirées (p_remove) ou gardées telles quelles ; les nouvelles vont
-- au début ou à la fin selon p_prepend.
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

-- Instantanés quotidiens du blob (30 j d'historique). Le cron ttp-app-state-backup
-- (sql/07) appelle backup_app_state() ; la planification n'est pas incluse ici.
create table if not exists public.app_state_backups (
  id         uuid primary key default gen_random_uuid(),
  snapshot   text not null,
  created_at timestamptz default now()
);
alter table public.app_state_backups enable row level security;
drop policy if exists app_state_backups_agency on public.app_state_backups;
create policy app_state_backups_agency on public.app_state_backups
  for select to authenticated using (public.is_agency());
-- (aucune policy d'écriture : seule backup_app_state, SECURITY DEFINER, écrit)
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

-- ─── 7.5 Synchronisation Google Agenda (migrations/20260702_google_calendar.sql)
-- Colonnes de sync sur events : déjà ajoutées plus haut (section events). Ici :
-- fonctions trigger, tables singleton, contrainte/index, triggers. Les crons
-- (google-watch-renew, events-purge-tombstones, google-sync-hourly) sont EXCLUS.

-- 7.5.a Fonctions trigger updated_at (+ garde de source d'écriture).
-- touch_updated_at : corps identique à la production, recopié de la migration
-- (migrations/20260702_google_calendar.sql). Le search_path est celui posé par
-- sql/2026-11-27-securite-lot2.sql (la boucle de ce script, en fin de fichier, le repose aussi).
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  -- Discrimine l'origine de l'écriture. Le rôle Postgres effectif est le plus
  -- fiable : les Edge Functions (sync serveur) se connectent en 'service_role',
  -- l'app front en 'authenticated'. On complète avec la claim JWT (défense en
  -- profondeur) au cas où current_user serait masqué.
  v_pg_role  text := current_user;
  v_jwt_role text := current_setting('request.jwt.claim.role', true);
begin
  -- Écriture serveur (sync) UNIQUEMENT si le rôle effectif est service_role.
  -- Toute autre origine (authenticated = UI/front) est traitée comme 'agence'.
  if v_pg_role <> 'service_role' and coalesce(v_jwt_role, '') <> 'service_role' then
    -- Mutation applicative (agence via l'app) : origine 'agence', horodatage now().
    new.sync_source := 'agence';
    new.updated_at := now();
  else
    -- Écriture serveur (sync). Si marquée 'google', on préserve updated_at posé
    -- explicitement par le code de sync (date Google). Sinon on rafraîchit.
    if new.sync_source is distinct from 'google' then
      new.updated_at := now();
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.touch_updated_at_simple()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
-- Prospects : date de la dernière modification (sql/2026-11-27-discussions-createur.sql).
drop trigger if exists prospects_touch on public.prospects;
create trigger prospects_touch before update on public.prospects
  for each row execute function public.touch_updated_at_simple();

-- 7.5.b Table google_tokens (singleton id=1) — SECRETS, RLS deny-all.
create table if not exists public.google_tokens (
  id             int         primary key default 1,
  google_sub     text,
  google_email   text,
  access_token   text,                                     -- SECRET
  refresh_token  text,                                     -- SECRET
  token_type     text        default 'Bearer',
  scope          text,
  expires_at     timestamptz,
  connected      boolean     not null default false,
  last_error     text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'google_tokens_singleton') then
    alter table public.google_tokens add constraint google_tokens_singleton check (id = 1);
  end if;
end $$;
alter table public.google_tokens enable row level security;
revoke all on table public.google_tokens from anon, authenticated;
drop trigger if exists google_tokens_touch on public.google_tokens;
create trigger google_tokens_touch
  before update on public.google_tokens
  for each row execute function public.touch_updated_at_simple();

-- 7.5.c Table sync_state (singleton id=1) — curseur + watch + lease, RLS deny-all.
create table if not exists public.sync_state (
  id                  int         primary key default 1,
  sync_token          text,
  channel_id          text,
  channel_resource_id text,
  channel_token       text,                                -- SECRET
  channel_expiration  timestamptz,
  last_sync_at        timestamptz,
  syncing             boolean     not null default false,
  syncing_at          timestamptz,
  updated_at          timestamptz not null default now()
);
alter table public.sync_state add column if not exists syncing_at timestamptz;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'sync_state_singleton') then
    alter table public.sync_state add constraint sync_state_singleton check (id = 1);
  end if;
end $$;
alter table public.sync_state enable row level security;
revoke all on table public.sync_state from anon, authenticated;
drop trigger if exists sync_state_touch on public.sync_state;
create trigger sync_state_touch
  before update on public.sync_state
  for each row execute function public.touch_updated_at_simple();

insert into public.google_tokens (id) values (1) on conflict (id) do nothing;
insert into public.sync_state    (id) values (1) on conflict (id) do nothing;

-- 7.5.d Backfill : les events préexistants sont "déjà à jour" (pas de push initial).
update public.events
   set updated_at     = coalesce(created_at, now()),
       last_synced_at = now(),
       sync_source    = 'agence'
 where google_event_id is null
   and last_synced_at is null;

-- 7.5.e Contrainte UNIQUE + index de sync sur events.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'events_google_event_id_key') then
    alter table public.events add constraint events_google_event_id_key unique (google_event_id);
  end if;
end $$;
create index if not exists events_updated_at_idx on public.events (updated_at);
create index if not exists events_pending_push_idx
  on public.events (updated_at)
  where sync_source = 'agence' and deleted = false;
create index if not exists events_deleted_idx on public.events (deleted);

-- 7.5.f Triggers events : updated_at + garde DELETE (tombstone si déjà synchronisé).
drop trigger if exists events_touch_updated_at on public.events;
create trigger events_touch_updated_at
  before insert or update on public.events
  for each row execute function public.touch_updated_at();

-- Une ligne déjà synchronisée devient une tombstone (deleted = true), propagée à Google ;
-- une ligne jamais synchronisée se supprime vraiment.
create or replace function public.events_guard_delete()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if old.google_event_id is not null and old.deleted = false then
    -- Transforme le DELETE en soft-delete (tombstone) et ANNULE le DELETE physique.
    update public.events
       set deleted     = true,
           deleted_at  = now(),
           sync_source = 'agence',
           updated_at  = now()
     where id = old.id;
    return null;  -- annule le DELETE physique
  end if;
  return old;     -- laisse supprimer les lignes non synchronisées
end;
$$;
drop trigger if exists events_guard_delete on public.events;
create trigger events_guard_delete
  before delete on public.events
  for each row execute function public.events_guard_delete();

-- ─── 7.6 Vue publique du roster pour le site vitrine (sql/10) ─────────────────
-- La table creators est privée (RLS to authenticated) ; cette vue (security
-- definer) n'expose QUE des colonnes publiques, lisible en anonyme par le site.
create or replace view public.public_roster
with (security_invoker = false) as
  select name, handle, niche, platform, photo_url, sort_order
  from public.creators
  where coalesce(status, 'actif') <> 'inactif';
grant select on public.public_roster to anon, authenticated;

-- ─── 7.7 Vue publique du media kit par créatrice (sql/14) ────────────────────
-- Expose les champs publics + le blob `mediakit` (contenu media kit non sensible)
-- lu en anonyme par le site (ttpcreators.pro/mediakit/<slug>). Ne JAMAIS mettre de
-- donnée sensible dans le blob mediakit (il devient public via cette vue).
create or replace view public.public_mediakit
with (security_invoker = false) as
  select name, handle, niche, platform, photo_url, sort_order, mediakit
  from public.creators
  where coalesce(status, 'actif') <> 'inactif';
grant select on public.public_mediakit to anon, authenticated;

-- ─── 7.8 Media kit AGENCE : contenu éditable du deck global (sql/media-kit-agence) ─
-- Table SINGLETON (id=1) avec un blob `data` jsonb : intro / piliers / KPIs / contact
-- du deck ttpcreators.pro/mediakit/agence/. Édité dans l'app (vue « Media kit agence »),
-- exposé au site par la vue anon public_agency_mediakit. Écriture réservée à l'agence.
create table if not exists public.agency_mediakit (
  id         int primary key default 1,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint agency_mediakit_singleton check (id = 1)
);
insert into public.agency_mediakit (id, data) values (1, '{}'::jsonb)
  on conflict (id) do nothing;
alter table public.agency_mediakit enable row level security;
drop policy if exists agency_mediakit_read  on public.agency_mediakit;
drop policy if exists agency_mediakit_write on public.agency_mediakit;
create policy agency_mediakit_read  on public.agency_mediakit for select to authenticated
  using (true);
create policy agency_mediakit_write on public.agency_mediakit for all to authenticated
  using (public.is_agency()) with check (public.is_agency());
create or replace view public.public_agency_mediakit
with (security_invoker = false) as
  select data from public.agency_mediakit where id = 1;
grant select on public.public_agency_mediakit to anon, authenticated;

-- ----------------------------------------------------------------------------
-- FEUILLE DE ROUTE PARTAGÉE (suivi créateurs) — cf. sql/creator-roadmap.sql
-- L'agence écrit `roadmap` (partageable), le créateur lit + reporte sa cadence
-- dans `self_cadence`. Le suivi complet (mensuel, journal, alertes) reste agence.
-- ----------------------------------------------------------------------------
create table if not exists public.creator_roadmap (
  creator text primary key,
  roadmap jsonb,
  self_cadence jsonb,
  updated_at timestamptz default now()
);
alter table public.creator_roadmap enable row level security;
drop policy if exists creator_roadmap_read on public.creator_roadmap;
create policy creator_roadmap_read on public.creator_roadmap for select to authenticated
  using (public.is_agency() or creator = public.my_creator());
-- Agence : tout. Créateur : créer / mettre à jour SA ligne (cadence), jamais la supprimer
-- (2026-10-15 ; avant, une seule policy FOR ALL lui permettait d'effacer la feuille de route).
drop policy if exists creator_roadmap_write on public.creator_roadmap;
drop policy if exists creator_roadmap_agency on public.creator_roadmap;
drop policy if exists creator_roadmap_creator_ins on public.creator_roadmap;
drop policy if exists creator_roadmap_creator_upd on public.creator_roadmap;
create policy creator_roadmap_agency on public.creator_roadmap for all to authenticated
  using (public.is_agency()) with check (public.is_agency());
create policy creator_roadmap_creator_ins on public.creator_roadmap for insert to authenticated
  with check (creator = public.my_creator());
create policy creator_roadmap_creator_upd on public.creator_roadmap for update to authenticated
  using (creator = public.my_creator()) with check (creator = public.my_creator());
create or replace function public.creator_roadmap_guard() returns trigger
  language plpgsql security definer as $$
begin
  if not public.is_agency() then
    if tg_op = 'INSERT' then new.roadmap := null; else new.roadmap := old.roadmap; end if;
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists creator_roadmap_guard_iu on public.creator_roadmap;
create trigger creator_roadmap_guard_iu before insert or update on public.creator_roadmap
  for each row execute function public.creator_roadmap_guard();

-- ----------------------------------------------------------------------------
-- TÂCHES : sous-tâches (checklist) + pièces jointes — cf. sql/todos-subtasks-attachments.sql
-- ----------------------------------------------------------------------------
alter table public.todos add column if not exists subtasks jsonb;
alter table public.todos add column if not exists attachments jsonb;

-- ----------------------------------------------------------------------------
-- IDÉES : sous-tâches (checklist) — cf. sql/ideas-subtasks.sql
-- ----------------------------------------------------------------------------
alter table public.ideas add column if not exists subtasks jsonb;

-- ----------------------------------------------------------------------------
-- CONTACTS : dernier contact (anti sur-contact) — cf. sql/contacts-last-contacted.sql
-- ----------------------------------------------------------------------------
alter table public.contacts add column if not exists last_contacted timestamptz;

-- ----------------------------------------------------------------------------
-- BRIEFS : PDF joint (jsonb {name,path,docId}) — cf. sql/briefs-pdf.sql
-- ----------------------------------------------------------------------------
alter table public.briefs add column if not exists pdf jsonb;
-- BRIEFS : résumé pour le créateur (jsonb) — cf. sql/2026-10-21-resume-brief.sql
alter table public.briefs add column if not exists resume jsonb;

-- ----------------------------------------------------------------------------
-- VIVIER CRÉATEURS : table creator_pool (agence-only) — cf. sql/creator-pool.sql
-- ----------------------------------------------------------------------------
create table if not exists public.creator_pool (
  id uuid primary key default gen_random_uuid(),
  name text not null, handle text, email text, tag text, note text,
  last_contacted timestamptz, sort_order int default 0, created_at timestamptz default now()
);
alter table public.creator_pool enable row level security;
drop policy if exists creator_pool_agency on public.creator_pool;
create policy creator_pool_agency on public.creator_pool for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- Scouting des SPORTIFS (2026-10-19, sql/2026-10-19-scouting-sportifs.sql) : à part du
-- scouting créateurs. tag = sport ; club, niveau. Agence seule.
create table if not exists public.athlete_pool (
  id uuid primary key default gen_random_uuid(),
  name text not null, handle text, email text,
  tag text,            -- sport
  club text, level text,
  note text,
  last_contacted timestamptz, sort_order int default 0, created_at timestamptz default now()
);
alter table public.athlete_pool enable row level security;
revoke all on public.athlete_pool from anon;
drop policy if exists athlete_pool_agency on public.athlete_pool;
create policy athlete_pool_agency on public.athlete_pool for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- ----------------------------------------------------------------------------
-- AGENT · schéma agent_lecture : vues en lecture seule pour l'agent IA
-- (cf. sql/2026-09-27-agent-lecture.sql — colonnes sensibles exclues, aucun
--  droit accordé ici : le rôle ttp_agent reçoit ses GRANT en Phase 5).
-- ----------------------------------------------------------------------------
create schema if not exists agent_lecture;
revoke all   on schema agent_lecture from public;
revoke usage on schema agent_lecture from anon, authenticated;

create or replace view agent_lecture.creatrices as
select id, name as nom, handle, platform as plateforme, instagram, tiktok,
       niche as univers, followers, reach, er, status as statut, ville,
       email_pro, stats, followers_history, stats_month as stats_maj,
       created_at as arrivee_le
  from public.creators;

create or replace view agent_lecture.collabs as
select id, brand as marque, creator as creatrice, contact, title as libelle,
       deliverables as livrables, cachet, step as etape, status as statut,
       note, created_at as creee_le, updated_at as maj_le
  from public.collabs;

create or replace view agent_lecture.collab_etapes as
select collab_id, step as etape, reached_at as franchie_le, note
  from public.collab_steps;

create or replace view agent_lecture.briefs as
select id, brand as marque, creator as creatrice, deliverables as livrables,
       due as echeance, status as statut, budget, objectif, created_at
  from public.briefs;

create or replace view agent_lecture.planning as
select id, date, time as heure, title as titre, type, who as qui, source, created_at
  from public.events where deleted = false;

create or replace view agent_lecture.echeances as
select d->>'id' as id, d->>'creator' as creatrice, d->>'type' as type,
       case when (d->>'start') ~ '^\d{4}-\d{2}-\d{2}'
            then left(d->>'start', 10)::date else null end as debut,
       case when (d->>'months') ~ '^\d+(\.\d+)?$'
            then (d->>'months')::numeric else null end as duree_mois,
       case when (d->>'start') ~ '^\d{4}-\d{2}-\d{2}' and (d->>'months') ~ '^\d+$'
            then (left(d->>'start', 10)::date
                  + make_interval(months => (d->>'months')::int))::date
            else null end as fin,
       d->>'note' as note
  from (select a from public.module_rows
         where module = '__app_state__' order by created_at desc limit 1) m,
       jsonb_array_elements(
         coalesce(nullif(m.a, '')::jsonb -> 'contractDeadlines', '[]'::jsonb)) as d;

create or replace view agent_lecture.factures as
select id, ref, party as marque, creator as creatrice, date, status as statut, created_at
  from public.invoices;

create or replace view agent_lecture.reversements as
select e.key as creatrice, p->>'id' as id,
       case when (p->>'date') ~ '^\d{4}-\d{2}-\d{2}'
            then left(p->>'date', 10)::date else null end as paye_le
  from (select a from public.module_rows
         where module = '__finance_state__' order by created_at desc limit 1) m,
       jsonb_each(coalesce(nullif(m.a, '')::jsonb -> 'creatorPayouts', '{}'::jsonb)) as e(key, value),
       jsonb_array_elements(
         case when jsonb_typeof(e.value) = 'array' then e.value else '[]'::jsonb end) as p;

create or replace view agent_lecture.contacts_marques as
select c.id, c.brand as marque,
       coalesce(nullif(trim(concat(coalesce(c.first_name, ''), ' ', coalesce(c.last_name, ''))), ''), c.person) as personne,
       c.role, c.tag, c.email, c.phone as telephone, c.instagram, c.city as ville,
       c.last_contacted as dernier_contact, c.created_at,
       t.derniere_touche, t.canal_touche, t.nb_relances, t.derniere_reponse
  from public.contacts c
  left join lateral (
    select max(x.d) as derniere_touche,
           (array_agg(x.canal order by x.d desc))[1] as canal_touche,
           count(*) filter (where x.kind = 'relance') as nb_relances,
           max(x.d) filter (where x.kind = 'reponse') as derniere_reponse
      from (
        select case when (e->>'date') ~ '^\d{4}-\d{2}-\d{2}'
                    then left(e->>'date', 10)::date end as d,
               e->>'canal' as canal, e->>'kind' as kind
          from jsonb_array_elements(
                 case when jsonb_typeof(c.touches) = 'array' then c.touches else '[]'::jsonb end) e
      ) x
     where x.d is not null
  ) t on true
 where c.creator is null;

create or replace view agent_lecture.prospection as
select id, brand as marque, contact, value as valeur, stage as etape, created_at
  from public.prospects;

create or replace view agent_lecture.scouting as
select id, name as nom, handle, email, tag, note,
       last_contacted as dernier_contact, created_at
  from public.creator_pool;

revoke all on all tables in schema agent_lecture from public, anon, authenticated;
alter default privileges in schema agent_lecture
  revoke all on tables from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- AGENT · schéma agent : les 7 tables où l'agent écrit (cf. sql/2026-09-27-
-- agent-schema.sql). App = RLS agence ; rôle ttp_agent = Phase 5. ⚠️ Nécessite
-- d'ajouter `agent` aux « Exposed schemas » du dashboard (jamais agent_lecture).
-- ----------------------------------------------------------------------------
create schema if not exists agent;
revoke all on schema agent from public, anon;
grant usage on schema agent to authenticated;

create table if not exists agent.cockpits (
  id uuid primary key default gen_random_uuid(),
  jour date not null unique, contenu text not null, cree_le timestamptz default now()
);
create table if not exists agent.actions (
  id uuid primary key default gen_random_uuid(),
  type text not null check (type in ('brouillon_mail','whatsapp','linkedin','instagram','alerte')),
  cible text, contexte text, contenu text, lien_spark text,
  statut text not null default 'a_valider'
    check (statut in ('a_valider','envoye','modifie_envoye','ecarte')),
  cree_le timestamptz default now(), traite_le timestamptz
);
create index if not exists agent_actions_statut_idx on agent.actions (statut);
-- Types de proposition (2026-11-23, sql/2026-11-23-a-valider-avancer-collab.sql) : + avancer_collab.
alter table agent.actions drop constraint if exists actions_type_check;
alter table agent.actions add constraint actions_type_check
  check (type = any (array['brouillon_mail', 'whatsapp', 'linkedin', 'instagram', 'alerte', 'avancer_collab']));
-- Statut « valide » (2026-11-18, sql/2026-11-18-alfred-relie-a-l-app.sql) : Marc a dit oui
-- dans la page Agents, Alfred n'a pas encore envoyé.
alter table agent.actions drop constraint if exists actions_statut_check;
alter table agent.actions add constraint actions_statut_check
  check (statut = any (array['a_valider', 'valide', 'envoye', 'modifie_envoye', 'ecarte']));
create table if not exists agent.prospects (
  id uuid primary key default gen_random_uuid(),
  marque text not null, signal text, signal_date date, contact text, contact_role text,
  canal text, creatrice text, angle text, premier_message text,
  statut text not null default 'propose'
    check (statut in ('propose','valide','ecarte','contacte','relance_1','relance_2','relance_3','repondu','converti','abandonne')),
  prochaine_relance date, notes text,
  cree_le timestamptz default now(), maj_le timestamptz default now()
);
create index if not exists agent_prospects_statut_idx  on agent.prospects (statut);
create index if not exists agent_prospects_relance_idx on agent.prospects (prochaine_relance);
create table if not exists agent.cercle (
  id uuid primary key default gen_random_uuid(),
  contact text not null, entreprise text,
  type text check (type in ('marque_cliente','agence_partenaire','prospect_chaud')),
  frequence text, dernier_contact date, prochain_pretexte text,
  statut text not null default 'propose' check (statut in ('propose','valide')),
  cree_le timestamptz default now(), maj_le timestamptz default now()
);
create table if not exists agent.memoire_createurs (
  id uuid primary key default gen_random_uuid(),
  creatrice text not null,
  categorie text not null check (categorie in
    ('anniversaire','projet','voyage','examen','objectif','preference_tournage','disponibilite','refus','envie')),
  info text not null, date date, source text, cree_le timestamptz default now()
);
create index if not exists agent_memoire_creatrice_idx on agent.memoire_createurs (creatrice);
-- Catégories « refus » et « envie » (2026-12-09, sql/2026-12-09-memoire-refus-envie.sql) :
-- remet la contrainte à jour sur une base créée avant.
do $do$
declare c text;
begin
  for c in
    select con.conname from pg_constraint con
      join pg_class t on t.oid = con.conrelid
      join pg_namespace n on n.oid = t.relnamespace
     where n.nspname = 'agent' and t.relname = 'memoire_createurs' and con.contype = 'c'
       and pg_get_constraintdef(con.oid) ilike '%categorie%'
  loop
    execute format('alter table agent.memoire_createurs drop constraint %I', c);
  end loop;
  alter table agent.memoire_createurs add constraint memoire_createurs_categorie_check check (categorie in
    ('anniversaire','projet','voyage','examen','objectif','preference_tournage','disponibilite','refus','envie'));
end $do$;
create table if not exists agent.lecons (
  id uuid primary key default gen_random_uuid(),
  module text, lecon text not null, cree_le timestamptz default now()
);
create table if not exists agent.journal (
  id uuid primary key default gen_random_uuid(),
  action text not null, detail text, cree_le timestamptz default now()
);
create index if not exists agent_journal_date_idx on agent.journal (cree_le);

create or replace function agent.touch_maj() returns trigger
  language plpgsql as $$ begin new.maj_le := now(); return new; end $$;
drop trigger if exists agent_prospects_touch on agent.prospects;
create trigger agent_prospects_touch before update on agent.prospects
  for each row execute function agent.touch_maj();
drop trigger if exists agent_cercle_touch on agent.cercle;
create trigger agent_cercle_touch before update on agent.cercle
  for each row execute function agent.touch_maj();

do $$
declare t text;
begin
  foreach t in array array['cockpits','actions','prospects','cercle','memoire_createurs','lecons','journal']
  loop
    execute format('alter table agent.%I enable row level security;', t);
    execute format('drop policy if exists %I_agence on agent.%I;', t, t);
    execute format(
      'create policy %I_agence on agent.%I for all to authenticated using (public.is_agency()) with check (public.is_agency());',
      t, t);
  end loop;
end $$;

grant select, insert, update, delete on all tables in schema agent to authenticated;
alter default privileges in schema agent
  grant select, insert, update, delete on tables to authenticated;
revoke all on all tables in schema agent from anon;

-- ----------------------------------------------------------------------------
-- AGENT · fiches des agents et liaison Alfred (2026-10-20, 2026-11-18, 2026-11-22).
-- agent.agents : un agent = une fiche (nom, emoji, rôle, consignes, routines, en pause ou
-- non), créée et réglée dans la page Agents ; moteur « claude » = joué par Claude via le
-- connecteur, « externe » = programme à part (sql/2026-10-20-agents.sql). Le pouls et les
-- réglages d'Alfred : vu_le, passage, passage_le, hors_ligne_alerte_le, reglages
-- (sql/2026-11-18-alfred-relie-a-l-app.sql). Les fiches de départ (Megan, Talent manager)
-- sont des données : elles ne sont pas reprises ici.
-- Placées AVANT le bloc ttp_agent ci-dessous, ces tables reçoivent aussi ses droits.
-- ----------------------------------------------------------------------------
create table if not exists agent.agents (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique,
  nom        text not null,
  emoji      text not null default '🤖',
  role       text,
  moteur     text not null default 'claude' check (moteur in ('claude', 'externe')),
  consignes  text not null default '',
  routines   jsonb not null default '[]'::jsonb,
  actif      boolean not null default true,
  sort_order int not null default 0,
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now(),
  vu_le      timestamptz,
  passage    text,
  passage_le timestamptz,
  hors_ligne_alerte_le timestamptz,
  reglages   jsonb not null default '{}'::jsonb
);
-- Base où la table existe déjà sans le pouls d'Alfred (sql/2026-11-18-alfred-relie-a-l-app.sql).
alter table agent.agents
  add column if not exists vu_le timestamptz,
  add column if not exists passage text,
  add column if not exists passage_le timestamptz,
  add column if not exists hors_ligne_alerte_le timestamptz,
  add column if not exists reglages jsonb not null default '{}'::jsonb;

-- Quel agent a proposé l'action, pour quel agent est la leçon, quel agent a écrit dans le
-- journal (sql/2026-10-20-agents.sql). Avant les colonnes de validation de agent.actions
-- (plus bas), pour garder l'ordre des colonnes de la production.
alter table agent.actions add column if not exists agent_id uuid references agent.agents(id) on delete set null;
alter table agent.lecons  add column if not exists agent_id uuid references agent.agents(id) on delete cascade;
alter table agent.journal add column if not exists agent_id uuid references agent.agents(id) on delete set null;

drop trigger if exists agents_touch on agent.agents;
create trigger agents_touch before update on agent.agents
  for each row execute function agent.touch_maj();

-- Fondateurs seulement, comme le reste du schéma agent.
alter table agent.agents enable row level security;
drop policy if exists agents_agence on agent.agents;
create policy agents_agence on agent.agents for all to authenticated
  using (public.is_founder()) with check (public.is_founder());
revoke all on agent.agents from anon;
grant select, insert, update, delete on agent.agents to authenticated;

-- Stratégie et règles de prix de l'agence, hors du dépôt public (sql/2026-12-16-strategie-privee.sql) :
-- fondateurs et serveur seulement. Le contenu n'est jamais dans ce fichier.
create table if not exists agent.strategie (
  id      text primary key check (id in ('strategie', 'regles')),
  texte   text not null check (length(btrim(texte)) > 0),
  version date not null,
  maj_le  timestamptz not null default now()
);

drop trigger if exists agent_strategie_touch on agent.strategie;
create trigger agent_strategie_touch before update on agent.strategie
  for each row execute function agent.touch_maj();

alter table agent.strategie enable row level security;
drop policy if exists strategie_fondateurs on agent.strategie;
create policy strategie_fondateurs on agent.strategie for all to authenticated
  using (public.is_founder()) with check (public.is_founder());

revoke all on agent.strategie from anon, public;
grant select, insert, update on agent.strategie to authenticated, service_role;

-- Les nouvelles de l'app pour Alfred (tâche cochée, pièce déposée, facture payée, mail
-- validé dans la page Agents, action de Gianni), relevées chaque minute par la fonction
-- alfred-pont (sql/2026-11-18-alfred-relie-a-l-app.sql). Les déclencheurs qui écrivent ici
-- sont plus bas, dans le bloc « Alfred relié à l'app ». Lecture : fondateurs ; aucune
-- règle d'écriture, donc rien n'y est écrit depuis l'app.
create table if not exists agent.evenements (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  cible text,
  detail text,
  lien text,
  auteur text,
  cree_le timestamptz not null default now(),
  livre_le timestamptz
);
create index if not exists evenements_a_livrer on agent.evenements (cree_le) where livre_le is null;
alter table agent.evenements enable row level security;
drop policy if exists evenements_fondateurs on agent.evenements;
create policy evenements_fondateurs on agent.evenements for select using (public.is_founder());
revoke all on agent.evenements from anon;
grant select, insert, update, delete on agent.evenements to authenticated;

-- « Demander à Alfred » depuis l'app (sql/2026-11-18-alfred-relie-a-l-app.sql) : un
-- fondateur lit les demandes et en dépose une ; la réponse vient d'Alfred, par le serveur.
-- L'auteur est posé par la base (déclencheur alfred_demande_auteur, plus bas).
create table if not exists agent.demandes (
  id uuid primary key default gen_random_uuid(),
  texte text not null check (length(texte) between 1 and 2000),
  contexte text,
  lien text,
  auteur text,
  auteur_id uuid default auth.uid(),
  statut text not null default 'nouvelle' check (statut in ('nouvelle', 'recue', 'repondue')),
  reponse text,
  cree_le timestamptz not null default now(),
  recue_le timestamptz,
  repondu_le timestamptz
);
alter table agent.demandes enable row level security;
drop policy if exists demandes_lire on agent.demandes;
create policy demandes_lire on agent.demandes for select using (public.is_founder());
drop policy if exists demandes_ecrire on agent.demandes;
create policy demandes_ecrire on agent.demandes for insert
  with check (public.is_founder() and statut = 'nouvelle' and reponse is null);
revoke all on agent.demandes from anon;
grant select, insert, update, delete on agent.demandes to authenticated;

-- Skills privées d'Alfred, hors du dépôt public (sql/2026-11-18-skills-privees-alfred.sql) :
-- lisibles du seul serveur (RLS sans aucune règle, aucun droit pour anon ni pour les comptes
-- connectés). Leur contenu est inséré directement dans la base, jamais dans ce fichier.
-- Ce retrait doit rester APRÈS le « grant … on all tables in schema agent to
-- authenticated » plus haut, sinon les comptes connectés récupèrent tous les droits.
create table if not exists agent.skills_privees (
  nom text primary key check (nom ~ '^[a-z0-9-]{2,40}$'),
  fichiers jsonb not null,
  maj_le timestamptz not null default now()
);
alter table agent.skills_privees enable row level security;
revoke all on agent.skills_privees from anon, authenticated;
-- Le rôle ttp_agent (bloc suivant) et le serveur (service_role, juste après ce bloc) y
-- reçoivent SELECT, INSERT et UPDATE, comme en production.

-- ----------------------------------------------------------------------------
-- AGENT · rôle ttp_agent et ses droits (sql/2026-09-27-agent-role.sql).
-- Le rôle de l'ancienne agente Megan, qui se connectait directement à la base. Cette
-- connexion directe est fermée depuis le 27/11 (rôle NOLOGIN, sans script daté) : le rôle
-- ne sert plus à se connecter, mais il existe en production avec ses droits et ses règles.
-- Ce fichier le crée s'il manque, SANS connexion ni mot de passe, et remet NOLOGIN à chaque
-- passage. ⚠️ Ne pas suivre sql/2026-09-27-agent-role.sql sur une nouvelle base : il crée
-- le rôle en LOGIN avec un mot de passe (s'il a déjà tourné, « nologin » ci-dessous referme
-- la connexion). Limite de 5 connexions et délais (30 s par requête, 60 s de transaction
-- inactive) : sql/2026-09-27-agent-role.sql. postgres en est membre, comme en production
-- (SET ROLE ttp_agent pour les tests, sql/2026-09-27-agent-role-tests.sql).
-- ----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ttp_agent') then
    create role ttp_agent nologin nosuperuser nocreatedb nocreaterole noreplication connection limit 5;
  end if;
end $$;
alter role ttp_agent nologin connection limit 5;
alter role ttp_agent set statement_timeout = '30s';
alter role ttp_agent set idle_in_transaction_session_timeout = '60s';
grant ttp_agent to postgres;

-- Droits et règles du rôle, (re)posés à chaque passage. Le rôle existe toujours ici (bloc
-- juste au-dessus) : le test n'est qu'un garde-fou.
do $$
declare t text;
begin
  if not exists (select 1 from pg_roles where rolname = 'ttp_agent') then
    raise notice 'ttp_agent absent : il aurait dû être créé juste au-dessus';
    return;
  end if;
  execute 'grant usage on schema agent_lecture to ttp_agent';
  execute 'grant select on all tables in schema agent_lecture to ttp_agent';
  execute 'alter default privileges in schema agent_lecture grant select on tables to ttp_agent';
  execute 'grant usage on schema agent to ttp_agent';
  execute 'grant select, insert, update on all tables in schema agent to ttp_agent';
  execute 'alter default privileges in schema agent grant select, insert, update on tables to ttp_agent';
  execute 'revoke all on all tables in schema public from ttp_agent';
  execute 'revoke create on schema public from ttp_agent';
  foreach t in array array['cockpits','actions','prospects','cercle','memoire_createurs','lecons','journal']
  loop
    execute format('drop policy if exists %I_ttp_agent_sel on agent.%I;', t, t);
    execute format('drop policy if exists %I_ttp_agent_ins on agent.%I;', t, t);
    execute format('drop policy if exists %I_ttp_agent_upd on agent.%I;', t, t);
    execute format('create policy %I_ttp_agent_sel on agent.%I for select to ttp_agent using (true);', t, t);
    execute format('create policy %I_ttp_agent_ins on agent.%I for insert to ttp_agent with check (true);', t, t);
    execute format('create policy %I_ttp_agent_upd on agent.%I for update to ttp_agent using (true) with check (true);', t, t);
  end loop;
  -- Megan (rôle ttp_agent) lit les fiches agents, sans les modifier (sql/2026-10-20-agents.sql).
  execute 'drop policy if exists agents_ttp_agent_sel on agent.agents';
  execute 'create policy agents_ttp_agent_sel on agent.agents for select to ttp_agent using (true)';
end $$;

-- Le serveur (clé service_role : ttp-mcp, alfred-pont, agent-watchdog) lit et écrit dans
-- les 11 tables du schéma agent (sql/2026-10-20-agents.sql, puis
-- sql/2026-11-22-alfred-droits-serveur.sql pour evenements, demandes et skills_privees).
-- Sans ces droits : « permission denied for schema agent » (le bug du 22/11). À garder après
-- la création des 11 tables ; placé après le bloc ttp_agent pour retrouver l'ordre des droits
-- de la production (rien d'autre n'en dépend).
grant usage on schema agent to service_role;
grant select, insert, update on all tables in schema agent to service_role;

-- ============================================================================
-- FIN. Vérif rapide (en étant DÉCONNECTÉ, ces requêtes doivent renvoyer 0 ligne) :
--   select * from public.creators;
--   select * from public.contacts;
-- ============================================================================

-- ─── Audit sécurité 2026-10-01 (contenu de sql/2026-10-01-securite-audit.sql) ───
-- ════════════════════════════════════════════════════════════════════════════
-- Audit sécurité du 2026-10-01 : resserrage des droits (AUCUNE donnée modifiée).
-- Idempotent : peut être relancé sans risque. À lancer dans le SQL Editor.
-- ════════════════════════════════════════════════════════════════════════════

-- 1) PROFILS (critique) : un compte « membre » pouvait se passer fondateur, ou
--    rattacher son compte à une créatrice, via l'API. Lecture = agence ;
--    écriture = fondateurs uniquement (l'app ne modifie jamais `profiles` ;
--    create-access passe par la clé serveur).
drop policy if exists profiles_agency on public.profiles;
drop policy if exists profiles_agency_read on public.profiles;
drop policy if exists profiles_founder_write on public.profiles;
create policy profiles_agency_read on public.profiles for select to authenticated
  using (public.is_agency());
create policy profiles_founder_write on public.profiles for all to authenticated
  using (public.is_founder()) with check (public.is_founder());
-- La fiche d'un AUTRE fondateur ne change pas de rôle et ne s'efface pas avec la session d'un
-- compte ; le serveur et le SQL Editor restent libres (sql/2026-11-28-comptes-fondateurs-proteges.sql).
create or replace function public.proteger_profils_fondateurs()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  appelant uuid := auth.uid();
begin
  if appelant is not null
     and coalesce(auth.role(), '') <> 'service_role'
     and old.role = 'agency'
     and old.agency_role = 'founder'
     and old.user_id <> appelant then
    if tg_op = 'DELETE' then
      raise exception 'profil_fondateur_protege' using errcode = '42501';
    end if;
    if new.role is distinct from old.role
       or new.agency_role is distinct from old.agency_role
       or new.user_id is distinct from old.user_id then
      raise exception 'profil_fondateur_protege' using errcode = '42501';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;
revoke execute on function public.proteger_profils_fondateurs() from public, anon, authenticated;
drop trigger if exists proteger_profils_fondateurs on public.profiles;
create trigger proteger_profils_fondateurs
  before update or delete on public.profiles
  for each row
  execute function public.proteger_profils_fondateurs();
-- Un TRUNCATE ignore les règles et les déclencheurs : jamais depuis un compte.
revoke truncate on public.profiles from anon, authenticated;

-- 2) SAUVEGARDES du blob (contient finance + anciens accès) : fondateurs seulement.
drop policy if exists app_state_backups_agency on public.app_state_backups;
create policy app_state_backups_agency on public.app_state_backups
  for select to authenticated using (public.is_founder());

-- 3) CONTACTS : une créatrice voyait (via l'API) tout le carnet partagé de l'agence.
--    Elle ne lit plus que les siens ; l'agence lit tout.
drop policy if exists contacts_read on public.contacts;
create policy contacts_read on public.contacts for select to authenticated
  using (public.is_agency() or creator = public.my_creator());

-- 4) COLLABS : la créatrice LIT ses collabs, seule l'agence écrit.
drop policy if exists collabs_scoped on public.collabs;
drop policy if exists collabs_read on public.collabs;
drop policy if exists collabs_agency_write on public.collabs;
create policy collabs_read on public.collabs for select to authenticated
  using (public.is_agency() or creator = public.my_creator());
create policy collabs_agency_write on public.collabs for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- 5) BRIEFS : la créatrice lit les siens et ne peut modifier QUE le statut et son
--    script (consignes). Création / suppression = agence.
drop policy if exists briefs_scoped on public.briefs;
drop policy if exists briefs_read on public.briefs;
drop policy if exists briefs_agency_write on public.briefs;
drop policy if exists briefs_creator_update on public.briefs;
create policy briefs_read on public.briefs for select to authenticated
  using (public.is_agency() or creator = public.my_creator());
create policy briefs_agency_write on public.briefs for all to authenticated
  using (public.is_agency()) with check (public.is_agency());
create policy briefs_creator_update on public.briefs for update to authenticated
  using (creator = public.my_creator()) with check (creator = public.my_creator());
-- La garde briefs_creator_guard (le créateur ne change que le statut et son script, puis
-- aussi « J'ai lu » et son concept) et son déclencheur sont définis une seule fois, plus
-- bas, dans la section « Espace créateur : brief lu, concept… »
-- (sql/2026-11-23-espace-createur-collab.sql), après les colonnes qu'elle lit.

-- Réglage des mails par créateur (alias, libellé facultatif, activation) : la vue juste après lit l'alias.
-- Ses règles d'accès sont plus bas, section « Mails » de l'Espace Créateur.
create table if not exists public.creator_mail_settings (
  creator     text primary key,                 -- = creators.name (même clé que my_creator())
  alias       text,                             -- ex. lea@ttpcreators.pro
  label_id    text,                             -- id du libellé Gmail du créateur (facultatif)
  label_name  text,
  enabled     boolean not null default false,   -- le créateur voit l'onglet « Mails »
  updated_at  timestamptz not null default now()
);
alter table public.creator_mail_settings enable row level security;

-- 6) MEDIA KIT PUBLIC : les tarifs ne sont JAMAIS lisibles par l'API publique, case
--    « Prix masqués » cochée ou non (décision de Marc, sql/2026-12-05-mediakit-sans-tarifs).
--    `aliasMail` = l'alias principal du créateur, seulement en @ttpcreators.pro, écrit en
--    bas de chaque page du kit (sql/2026-12-18-mediakit-adresse-createur). Jamais `aliases`.
--    `apercus` = aperçu public des comptes Instagram et TikTok (pseudo, abonnés, 6 derniers
--    posts : image du bucket `avatars`, lien), jamais de chiffre privé
--    (sql/2026-12-18-mediakit-apercus-comptes).
create or replace view public.public_mediakit
with (security_invoker = false) as
  select c.name, c.handle, c.niche, c.platform, c.photo_url, c.sort_order,
         (c.mediakit - 'rates' - 'ratesNote' - 'ratesNoteEn' - 'hideRates' - 'aliasMail' - 'apercus' - 'reseaux')
           || case when btrim(coalesce(s.alias, '')) ~* '^[^@[:space:]"<>]+@ttpcreators\.pro$'
                   then jsonb_build_object('aliasMail', lower(btrim(s.alias)))
                   else '{}'::jsonb end
           || jsonb_build_object('apercus', jsonb_strip_nulls(jsonb_build_object(
                'instagram', case when coalesce(c.ig->>'username', '') ~ '^[A-Za-z0-9._]{1,30}$' then jsonb_build_object(
                    'username', c.ig->>'username',
                    'followers', case when jsonb_typeof(c.ig->'followers') = 'number' then c.ig->'followers' end,
                    'posts', case when jsonb_typeof(c.ig->'posts') = 'number' then c.ig->'posts' end,
                    'items', (select coalesce(jsonb_agg(x.j order by x.n), '[]'::jsonb) from (
                        select e.n, jsonb_build_object('img', e.p->>'thumb', 'url', e.p->>'url', 'type', e.p->>'type') as j
                          from jsonb_array_elements(case when jsonb_typeof(c.ig->'feed') = 'array' then c.ig->'feed' else '[]'::jsonb end)
                               with ordinality as e(p, n)
                         where coalesce(e.p->>'thumb', '') ~ '^feed/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg$'
                           and coalesce(e.p->>'url', '') ~ '^https://(www\.)?instagram\.com/'
                         order by e.n limit 6) x)) end,
                'tiktok', case when coalesce(c.tt->>'username', '') ~ '^[A-Za-z0-9._]{1,30}$' then jsonb_build_object(
                    'username', c.tt->>'username',
                    'followers', case when jsonb_typeof(c.tt->'followers') = 'number' then c.tt->'followers' end,
                    'likes', case when jsonb_typeof(c.tt->'likes') = 'number' then c.tt->'likes' end,
                    'avatar', case when coalesce(c.tt->>'avatarThumb', '') ~ '^tt/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg$' then c.tt->>'avatarThumb' end,
                    'items', (select coalesce(jsonb_agg(x.j order by x.n), '[]'::jsonb) from (
                        select e.n, jsonb_build_object('img', e.v->>'thumb', 'url', e.v->>'url',
                                 'views', case when jsonb_typeof(e.v->'views') = 'number' then e.v->'views' end) as j
                          from jsonb_array_elements(case when jsonb_typeof(c.tt->'recent') = 'array' then c.tt->'recent' else '[]'::jsonb end)
                               with ordinality as e(v, n)
                         where coalesce(e.v->>'thumb', '') ~ '^tt/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg$'
                           and coalesce(e.v->>'url', '') ~ '^https://(www\.)?tiktok\.com/'
                         order by e.n limit 6) x)) end
              )))
           -- Pseudos publics de la fiche (colonnes instagram et tiktok), lus en pseudo ou en lien.
           || jsonb_build_object('reseaux', jsonb_strip_nulls(jsonb_build_object(
                'instagram', substring(btrim(coalesce(c.instagram, '')) from '^(?:https?://)?(?:www\.)?(?:instagram\.com/|@)?([A-Za-z0-9._]{2,30})/?(?:\?.*)?$'),
                'tiktok', substring(btrim(coalesce(c.tiktok, '')) from '^(?:https?://)?(?:www\.)?(?:tiktok\.com/@|@)?([A-Za-z0-9._]{2,30})/?(?:\?.*)?$')
              ))) as mediakit
  from public.creators c
  left join public.creator_mail_settings s on s.creator = c.name
  where coalesce(c.status, 'actif') <> 'inactif';

revoke insert, update, delete, truncate on public.public_mediakit from anon, authenticated, public;
grant select on public.public_mediakit to anon, authenticated;
-- Vues publiques du site en LECTURE SEULE (2026-10-15) : elles tournent avec les droits du
-- propriétaire, donc sans ce retrait la clé publique pourrait modifier ou supprimer des
-- créateurs à travers elles (droits par défaut de Supabase sur les nouveaux objets).
revoke insert, update, delete, truncate
  on public.public_roster, public.public_mediakit, public.public_agency_mediakit
  from anon, authenticated, public;

-- 7) PIÈCES JOINTES DES TÂCHES : une créatrice ne pouvait ni ouvrir ni supprimer
--    ses propres pièces jointes (ni celles que l'agence joint à SES tâches).
--    La lecture (règle documents_obj_creator_own_read) est définie une seule fois, plus
--    bas, avec les règles des tâches internes privées (version du 2026-11-24,
--    sql/2026-11-24-taches-internes-privees.sql) : l'ancienne version d'ici laissait la
--    créatrice ouvrir les pièces jointes des tâches internes de l'agence.
drop policy if exists documents_obj_creator_own_delete on storage.objects;
-- La suppression par un créateur est recréée plus bas, après la table collab_posts qu'elle lit
-- (sql/2026-11-28-stockage-types-dossiers).

-- 8) AGENT (Megan) : page réservée aux fondateurs dans l'app → idem en base.
--    (Le rôle technique ttp_agent garde ses propres droits, inchangés.)
do $$
declare t text;
begin
  foreach t in array array['cockpits','actions','prospects','cercle','memoire_createurs','lecons','journal'] loop
    if to_regclass('agent.' || t) is not null then
      execute format('drop policy if exists %I_agence on agent.%I;', t, t);
      execute format('create policy %I_agence on agent.%I for all to authenticated using (public.is_founder()) with check (public.is_founder());', t, t);
    end if;
  end loop;
end $$;

-- 9) Hygiène : fonctions SECURITY DEFINER avec search_path fixé.
alter function public.is_agency() set search_path = public;
alter function public.my_creator() set search_path = public;
alter function public.handle_new_user() set search_path = public;
alter function public.creator_roadmap_guard() set search_path = public;


-- ════════════════════════════════════════════════════════════════════════════
-- Section « Mails » de l'Espace Créateur (2026-10-02). AJOUT uniquement.
-- Idempotent : peut être relancé sans risque. À lancer dans le SQL Editor.
--
-- Principe : les mails restent dans Gmail (boîte talents@, lecture seule côté
-- serveur). La base ne stocke QUE : le réglage par créatrice (alias, libellé,
-- section activée), le statut de chaque fil (défini par l'agence) et les notes
-- « Écrire à mon manager ». Aucun contenu de mail n'est stocké.
-- ════════════════════════════════════════════════════════════════════════════

-- 1) Réglage par créateur : table créée plus haut, avant la vue public_mediakit qui la lit.
alter table public.creator_mail_settings enable row level security;
-- Un alias = un seul créateur, jamais une boîte partagée (sql/2026-10-14-mails-fiabilite).
create unique index if not exists creator_mail_settings_alias_uidx
  on public.creator_mail_settings (lower(alias)) where alias is not null and alias <> '';
alter table public.creator_mail_settings drop constraint if exists creator_mail_settings_alias_partagee;
alter table public.creator_mail_settings add constraint creator_mail_settings_alias_partagee check (
  alias is null or alias = ''
  or not (lower(split_part(alias, '@', 1)) in ('partnerships', 'talent', 'contact', 'hello', 'booking', 'info', 'admin', 'noreply', 'no-reply')
          and lower(alias) like '%@ttpcreators.pro'));
-- Plusieurs adresses par créateur (sql/2026-10-21-adresses-createurs) : `aliases` = ses
-- adresses EN PLUS de l'alias principal (ex. son adresse perso), en minuscules. Le trigger
-- les normalise, refuse les boîtes communes et une adresse déjà utilisée par un autre créateur.
alter table public.creator_mail_settings add column if not exists aliases text[] not null default '{}';

-- Adresses en plus : minuscules, sans vide ni doublon, sans l'adresse principale (ordre
-- gardé). Un verrou fait passer une écriture à la fois sur ces adresses : deux
-- enregistrements simultanés ne peuvent pas donner la même adresse à deux créateurs.
create or replace function public.creator_mail_settings_addresses()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_main  text := nullif(lower(btrim(coalesce(new.alias, ''))), '');
  v_all   text[];
  v_addr  text;
  v_other text;
begin
  new.aliases := coalesce((
    select array_agg(d.a order by d.pos)
      from (select lower(btrim(x)) as a, min(u.pos) as pos
              from unnest(coalesce(new.aliases, '{}'::text[])) with ordinality as u(x, pos)
             where btrim(coalesce(x, '')) <> ''
             group by lower(btrim(x))) d
     where d.a is distinct from v_main
  ), '{}'::text[]);

  foreach v_addr in array new.aliases loop
    if v_addr !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      raise exception 'Adresse invalide : % (il faut une adresse e-mail complète)', v_addr;
    end if;
    if split_part(v_addr, '@', 1) in ('partnerships', 'talent', 'contact', 'hello', 'booking', 'info', 'admin', 'noreply', 'no-reply')
       and v_addr like '%@ttpcreators.pro' then
      raise exception 'C''est une boîte commune : % ne peut pas être l''adresse d''un créateur', v_addr;
    end if;
  end loop;

  v_all := new.aliases || case when v_main is null then '{}'::text[] else array[v_main] end;
  if cardinality(v_all) = 0 then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('creator_mail_settings_addresses'));

  select x.a, o.creator into v_addr, v_other
    from unnest(v_all) as x(a)
    join public.creator_mail_settings o
      on o.creator <> new.creator
     and (lower(btrim(coalesce(o.alias, ''))) = x.a
          or exists (select 1 from unnest(o.aliases) y where lower(btrim(y)) = x.a))
   limit 1;
  if v_other is not null then
    raise exception 'L''adresse % est déjà utilisée par un autre créateur (%)', v_addr, v_other;
  end if;
  return new;
end $$;

revoke all on function public.creator_mail_settings_addresses() from public, anon, authenticated;

drop trigger if exists creator_mail_settings_addresses on public.creator_mail_settings;
create trigger creator_mail_settings_addresses
  before insert or update of creator, alias, aliases on public.creator_mail_settings
  for each row execute function public.creator_mail_settings_addresses();
drop policy if exists creator_mail_settings_agency on public.creator_mail_settings;
create policy creator_mail_settings_agency on public.creator_mail_settings for all to authenticated
  using (public.is_agency()) with check (public.is_agency());
drop policy if exists creator_mail_settings_own on public.creator_mail_settings;
create policy creator_mail_settings_own on public.creator_mail_settings for select to authenticated
  using (creator = public.my_creator());

-- 2) Statut d'un fil pour une créatrice (défini par l'agence). Pas de ligne = « Nouvelle demande ».
create table if not exists public.creator_mail_threads (
  creator     text not null,
  thread_id   text not null,
  status      text not null default 'nouvelle'
              check (status in ('nouvelle', 'negociation', 'valide', 'refuse')),
  brand       text,                             -- nom de marque corrigé à la main (facultatif)
  updated_at  timestamptz not null default now(),
  primary key (creator, thread_id)
);
alter table public.creator_mail_threads enable row level security;
drop policy if exists creator_mail_threads_agency on public.creator_mail_threads;
create policy creator_mail_threads_agency on public.creator_mail_threads for all to authenticated
  using (public.is_agency()) with check (public.is_agency());
drop policy if exists creator_mail_threads_own on public.creator_mail_threads;
create policy creator_mail_threads_own on public.creator_mail_threads for select to authenticated
  using (creator = public.my_creator());

-- 2b) Décision « J'accepte / Je refuse » (2026-10-03) : seule la décision est stockée.
alter table public.creator_mail_threads add column if not exists decided_by text;
alter table public.creator_mail_threads add column if not exists decided_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'creator_mail_threads_decided_by_check') then
    alter table public.creator_mail_threads
      add constraint creator_mail_threads_decided_by_check check (decided_by is null or decided_by in ('creator', 'agency'));
  end if;
end $$;

-- 3) Notes « Écrire à mon manager » (jamais envoyées à la marque).
--    AUCUNE écriture directe pour une créatrice : l'insertion passe par la fonction
--    serveur creator-mail, qui vérifie d'abord que le fil lui appartient.
create table if not exists public.creator_mail_notes (
  id              uuid primary key default gen_random_uuid(),
  creator         text not null,
  thread_id       text not null,
  author_user_id  uuid,
  body            text not null check (char_length(body) between 1 and 4000),
  created_at      timestamptz not null default now(),
  agency_read_at  timestamptz
);
create index if not exists creator_mail_notes_thread_idx on public.creator_mail_notes (creator, thread_id, created_at);
alter table public.creator_mail_notes enable row level security;
drop policy if exists creator_mail_notes_agency_read on public.creator_mail_notes;
create policy creator_mail_notes_agency_read on public.creator_mail_notes for select to authenticated
  using (public.is_agency());
drop policy if exists creator_mail_notes_agency_update on public.creator_mail_notes;
create policy creator_mail_notes_agency_update on public.creator_mail_notes for update to authenticated
  using (public.is_agency()) with check (public.is_agency());
drop policy if exists creator_mail_notes_own on public.creator_mail_notes;
create policy creator_mail_notes_own on public.creator_mail_notes for select to authenticated
  using (creator = public.my_creator());

-- 4) Historique des statuts (2026-10-03) : « En cours » / « Validé » / « Refusé »,
--    qui, quand et son mot. Créatrice : ajout par la fonction creator-mail seulement
--    (fil vérifié). Agence : ajout direct en son propre nom. Ni modification ni suppression.
create table if not exists public.creator_mail_status_log (
  id              uuid primary key default gen_random_uuid(),
  creator         text not null,
  thread_id       text not null,
  status          text not null check (status in ('encours', 'valide', 'refuse')),
  by_role         text not null check (by_role in ('creator', 'agency')),
  author_user_id  uuid,
  comment         text check (comment is null or char_length(comment) between 1 and 1000),
  created_at      timestamptz not null default now()
);
create index if not exists creator_mail_status_log_thread_idx
  on public.creator_mail_status_log (creator, thread_id, created_at);
alter table public.creator_mail_status_log enable row level security;
drop policy if exists creator_mail_status_log_read on public.creator_mail_status_log;
create policy creator_mail_status_log_read on public.creator_mail_status_log for select to authenticated
  using (public.is_agency() or creator = public.my_creator());
drop policy if exists creator_mail_status_log_agency_insert on public.creator_mail_status_log;
create policy creator_mail_status_log_agency_insert on public.creator_mail_status_log for insert to authenticated
  with check (public.is_agency() and by_role = 'agency' and author_user_id = auth.uid());

-- 5) Remarques de l'agence + statuts « À vérifier » / « À valider » (2026-10-03).
alter table public.creator_mail_notes add column if not exists by_role text not null default 'creator';
alter table public.creator_mail_notes add column if not exists author_name text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'creator_mail_notes_by_role_check') then
    alter table public.creator_mail_notes
      add constraint creator_mail_notes_by_role_check check (by_role in ('creator', 'agency'));
  end if;
end $$;
-- Remarque de l'agence : écrite directement, en son propre nom uniquement.
drop policy if exists creator_mail_notes_agency_insert on public.creator_mail_notes;
create policy creator_mail_notes_agency_insert on public.creator_mail_notes for insert to authenticated
  with check (public.is_agency() and by_role = 'agency' and author_user_id = auth.uid());

alter table public.creator_mail_threads drop constraint if exists creator_mail_threads_status_check;
alter table public.creator_mail_threads add constraint creator_mail_threads_status_check
  check (status in ('nouvelle', 'negociation', 'a_verifier', 'a_valider', 'valide', 'refuse'));
alter table public.creator_mail_status_log drop constraint if exists creator_mail_status_log_status_check;
alter table public.creator_mail_status_log add constraint creator_mail_status_log_status_check
  check (status in ('encours', 'a_verifier', 'a_valider', 'valide', 'refuse'));


-- ════════════════════════════════════════════════════════════════════════════
-- Équipe agence (2026-10-03) : traçabilité du « Fait », to-do « Chaque semaine »,
-- prénom affiché, journal « qui fait quoi » (déclencheur). Les PROPRIÉTAIRES
-- (données) sont posés par sql/2026-10-03-equipe-activite-routines.sql (partie 5).
-- ════════════════════════════════════════════════════════════════════════════
-- 1) To-do : traçabilité du « Fait ».
alter table public.todos add column if not exists done_at timestamptz;
alter table public.todos add column if not exists done_by text;
-- Date « faite le » posée par la base (2026-11-29, sql/2026-11-29-taches-faites-masquees.sql) :
-- maintenant si la tâche passe à faite sans date, vidée quand elle redevient « à faire ».
create or replace function public.todos_fait_le() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if new.done is true then
    if tg_op = 'INSERT' then
      new.done_at := coalesce(new.done_at, now());
    elsif old.done is not true then
      if new.done_at is null or new.done_at is not distinct from old.done_at then
        new.done_at := now();
      end if;
    elsif new.done_at is null then
      new.done_at := coalesce(old.done_at, now());
    end if;
  elsif tg_op = 'UPDATE' and old.done is true and new.done_at is not distinct from old.done_at then
    new.done_at := null;
  end if;
  return new;
end $$;
revoke execute on function public.todos_fait_le() from public, anon, authenticated;
drop trigger if exists todos_d_fait_le on public.todos;
create trigger todos_d_fait_le before insert or update on public.todos
  for each row execute function public.todos_fait_le();

-- 2) To-do « Chaque semaine » (agence uniquement).
create table if not exists public.todo_routines (
  id          uuid primary key default gen_random_uuid(),
  text        text not null check (char_length(text) between 1 and 300),
  weekday     smallint check (weekday between 1 and 7),          -- 1 = lundi … 7 = dimanche ; vide = n'importe quel jour
  priority    text not null default 'moyenne' check (priority in ('haute', 'moyenne', 'basse')),
  done_log    jsonb not null default '[]'::jsonb,                 -- [{ "at": date ISO, "by": "Marc" }], le plus récent en dernier
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
alter table public.todo_routines enable row level security;
drop policy if exists todo_routines_agency on public.todo_routines;
create policy todo_routines_agency on public.todo_routines for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- 3) Prénom affiché (« Marc », « Gianni »…) et liste réelle des comptes agence.
alter table public.profiles add column if not exists display_name text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_display_name_len') then
    alter table public.profiles add constraint profiles_display_name_len
      check (display_name is null or char_length(display_name) between 1 and 40);
  end if;
end $$;

-- Chacun ne peut changer QUE son propre prénom (rien d'autre dans son profil).
create or replace function public.set_my_display_name(name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_agency() then
    raise exception 'non_autorise';
  end if;
  update public.profiles set display_name = nullif(left(trim(name), 40), '') where user_id = auth.uid();
end $$;
revoke all on function public.set_my_display_name(text) from public, anon;
grant execute on function public.set_my_display_name(text) to authenticated;

-- Comptes agence réels (adresse, niveau, prénom, dernière connexion) : fondateurs seulement.
create or replace function public.agency_accounts()
returns table (user_id uuid, email text, agency_role text, display_name text, last_sign_in_at timestamptz)
language sql stable security definer set search_path = public as $$
  select p.user_id, u.email::text, coalesce(p.agency_role, 'member'), p.display_name, u.last_sign_in_at
    from public.profiles p join auth.users u on u.id = p.user_id
   where p.role = 'agency' and public.is_founder()
   order by (coalesce(p.agency_role, 'member') = 'founder') desc, u.email;
$$;
revoke all on function public.agency_accounts() from public, anon;
grant execute on function public.agency_accounts() to authenticated;

-- 4) Journal de l'équipe. Lecture : agence (les lignes « factures » : fondateurs
--    seulement, comme la Finance). Aucune écriture directe : seul le déclencheur
--    ci-dessous ajoute des lignes, au nom du compte connecté.
create table if not exists public.agency_activity (
  id          uuid primary key default gen_random_uuid(),
  actor_id    uuid,
  actor_name  text,
  verb        text not null,     -- add | done | reopen | delete | status | step
  entity      text not null,     -- table concernée (todos, contacts, collabs…)
  label       text not null,     -- ce qui a été touché (« Relancer Nike »…)
  detail      text,              -- nouveau statut / nouvelle étape
  creator     text,              -- créatrice concernée, s'il y en a une
  pushed_at   timestamptz,       -- notification envoyée à l'équipe
  created_at  timestamptz not null default now()
);
create index if not exists agency_activity_created_idx on public.agency_activity (created_at desc);
create index if not exists agency_activity_actor_idx on public.agency_activity (actor_id, created_at desc);
alter table public.agency_activity enable row level security;
drop policy if exists agency_activity_read on public.agency_activity;
create policy agency_activity_read on public.agency_activity for select to authenticated
  using (public.is_agency() and (entity <> 'invoices' or public.is_founder()));

-- (Remplacée en fin de fichier par la version du lot 3, qui note aussi le connecteur Claude.)
-- Seules les actions d'un compte agence connecté sont notées (pas les crons, ni la synchro
-- Google, ni les créatrices). La trace ne doit JAMAIS empêcher l'action elle-même
-- (exception when others).
create or replace function public.log_agency_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n jsonb;
  o jsonb;
  r jsonb;
  v text;
  d text;
  who text;
  lbl text;
begin
  if uid is null or not public.is_agency() then
    return null;
  end if;
  n := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  r := coalesce(n, o);
  if tg_op = 'INSERT' then
    v := 'add';
  elsif tg_op = 'DELETE' then
    v := 'delete';
  elsif tg_table_name = 'todos' then
    if coalesce(n->>'status', '') = 'Fait' and coalesce(o->>'status', '') <> 'Fait' then v := 'done';
    elsif coalesce(o->>'status', '') = 'Fait' and coalesce(n->>'status', '') <> 'Fait' then v := 'reopen';
    end if;
  elsif tg_table_name = 'todo_routines' then
    if jsonb_array_length(coalesce(n->'done_log', '[]'::jsonb)) > jsonb_array_length(coalesce(o->'done_log', '[]'::jsonb)) then
      v := 'done';
    end if;
  elsif tg_table_name = 'collabs' then
    if (n->>'status') is distinct from (o->>'status') then v := 'status'; d := n->>'status';
    elsif coalesce((n->>'step')::int, 0) > coalesce((o->>'step')::int, 0) then v := 'step'; d := n->>'step';
    end if;
  elsif tg_table_name = 'events' then
    if coalesce((n->>'deleted')::boolean, false) and not coalesce((o->>'deleted')::boolean, false) then v := 'delete'; end if;
  elsif n ? 'status' and (n->>'status') is distinct from (o->>'status') then
    v := 'status'; d := n->>'status';
  end if;
  if v is null then
    return null;
  end if;
  select coalesce(nullif(trim(p.display_name), ''), split_part(u.email::text, '@', 1))
    into who
    from auth.users u left join public.profiles p on p.user_id = u.id
   where u.id = uid;
  lbl := case tg_table_name
    when 'invoices' then concat_ws(' · ', nullif(r->>'ref', ''), nullif(r->>'party', ''))
    else coalesce(nullif(r->>'text', ''), nullif(r->>'brand', ''), nullif(r->>'name', ''),
                  nullif(r->>'title', ''), nullif(r->>'person', ''), nullif(r->>'email', ''))
  end;
  insert into public.agency_activity (actor_id, actor_name, verb, entity, label, detail, creator)
  values (uid, left(coalesce(who, 'Quelqu''un'), 40), v, tg_table_name,
          left(coalesce(nullif(lbl, ''), '(sans titre)'), 200), d, r->>'creator');
  return null;
exception when others then
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['todos', 'todo_routines', 'ideas', 'events', 'contacts', 'creators', 'collabs',
                           'briefs', 'invoices', 'documents', 'gifting', 'creator_pool', 'prospects'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists agency_activity_log on public.%I', t);
      execute format('create trigger agency_activity_log after insert or update or delete on public.%I
                      for each row execute function public.log_agency_activity()', t);
    end if;
  end loop;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
-- Équipe agence (2026-10-03) : un FONDATEUR peut changer le nom affiché de
-- n'importe quel compte agence (Accès → Comptes de l'agence → Modifier).
-- Idempotent : peut être relancé sans risque. À lancer dans le SQL Editor.
-- (Chacun garde aussi set_my_display_name() pour son propre prénom.)
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.set_agency_display_name(target uuid, name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.is_founder() then
    raise exception 'non_autorise';
  end if;
  update public.profiles set display_name = nullif(left(trim(name), 40), '')
   where user_id = target and role = 'agency';
  if not found then
    raise exception 'compte_introuvable';
  end if;
end $$;
revoke all on function public.set_agency_display_name(uuid, text) from public, anon;
grant execute on function public.set_agency_display_name(uuid, text) to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- Pastilles « pas encore vu » (2026-10-06) : dernière visite de chaque page du
-- menu, par compte (sql/2026-10-06-nav-seen.sql). RLS : ses propres lignes seulement.
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.nav_seen (
  user_id  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page     text not null check (char_length(page) between 1 and 40),
  seen_at  timestamptz not null default now(),
  primary key (user_id, page)
);
alter table public.nav_seen enable row level security;
drop policy if exists nav_seen_own on public.nav_seen;
create policy nav_seen_own on public.nav_seen for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.nav_seen from anon;
grant select, insert, update on public.nav_seen to authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- To-do · plusieurs créateurs (2026-10-21, sql/2026-10-21-taches-plusieurs-createurs.sql).
-- todos.creators (text[]) = tous les créateurs ; todos.creator = le premier.
-- Remplace la policy todos_scoped (section 5) par lecture / création / modification /
-- suppression séparées : un créateur lit et modifie les tâches partagées avec lui,
-- ne crée que pour lui-même, ne supprime que celles dont il est le premier créateur,
-- et ne peut pas changer la liste (trigger todos_a_creators_guard).
-- ════════════════════════════════════════════════════════════════════════════
alter table public.todos add column if not exists creators text[] not null default '{}';
create index if not exists todos_creators_gin on public.todos using gin (creators);

-- « Pour toi » (sql/2026-11-27-taches-pour-createur.sql) : l'agence demande cette tâche au
-- créateur, c'est à lui de la faire ; toujours visible par lui. Les autres tâches visibles sont
-- « suivies par ton agence » : il les lit, sans les terminer ni les changer (garde plus bas).
-- La reprise ne se fait qu'une fois, quand la colonne est créée.
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'todos' and column_name = 'pour_createur') then
    alter table public.todos add column pour_createur boolean not null default false;
    -- Tâches écrites à la main pour un créateur et visibles par lui (pas les rappels des collabs).
    update public.todos set pour_createur = true
     where source = 'agency' and visible_createur and tag in ('CRÉATEUR', 'PERSO')
       and (cardinality(creators) > 0 or nullif(btrim(creator), '') is not null)
       and text !~* '^(Résumer le brief pour|Relancer .+ pour (le contenu|le paiement)|Envoyer le contenu à .+ pour validation|Relever les stats à 7 jours|Créer la facture|Reverser |Préparer le bilan pour)';
  end if;
end $$;

-- Mise en ordre de la liste des créateurs, corps identique à la production (commentaires
-- sortis du corps) :
--   * ancien client : seul `creator` a changé → la liste devient ce seul nom ;
--   * noms rognés, vides retirés, doublons (casse ignorée) retirés, ordre gardé ;
--   * creator = le premier de la liste, null si la liste est vide (tâche agence).
create or replace function public.todos_creators_sync() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
declare
  clean text[];
begin
  if tg_op = 'UPDATE'
     and new.creator is distinct from old.creator
     and new.creators is not distinct from old.creators then
    new.creators := case when nullif(btrim(new.creator), '') is null then '{}'::text[]
                         else array[btrim(new.creator)] end;
  end if;
  select coalesce(array_agg(x.n order by x.pos), '{}'::text[]) into clean
    from (
      select distinct on (lower(btrim(u.n))) btrim(u.n) as n, u.pos
        from unnest(coalesce(new.creators, '{}'::text[])) with ordinality as u(n, pos)
       where nullif(btrim(u.n), '') is not null
       order by lower(btrim(u.n)), u.pos
    ) x;
  if cardinality(clean) = 0 and nullif(btrim(new.creator), '') is not null then
    clean := array[btrim(new.creator)];
  end if;
  new.creators := clean;
  new.creator := clean[1];
  return new;
end $$;

-- Triggers BEFORE par ordre alphabétique : la garde (a_) avant la mise en ordre (b_).
-- Garde (sql/2026-11-27-taches-pour-createur.sql puis sql/2026-11-28-gardes-origine-createur.sql) :
-- un compte créateur ne crée que pour lui-même, ne change ni la liste ni l'origine (source)
-- d'une tâche, ne réécrit pas une tâche de l'agence, et le « Fait par » est le nom du compte
-- connecté, jamais un texte choisi par l'appelant.
create or replace function public.todos_creators_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  -- Blancs du début et de la fin : les mêmes que String.trim() de l'app (espace insécable
  -- comprise). Sinon un point ajouté par l'app ne « commencerait » plus par l'ancien texte.
  rogne constant text := '^[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+|[\u0009-\u000d\u0020\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]+$';
  ancien text;
  nouveau text;
  lignes_a text[];
  lignes_n text[];
  ajout text[] := '{}';
  ligne text;
  k int := 0;
  i int;
begin
  -- Tâche de l'étape d'une collab, créée par la base (collabs_step_task) : elle reste à
  -- l'agence telle quelle, même si l'étape a changé dans la session d'un créateur.
  if pg_trigger_depth() > 1 and coalesce(current_setting('ttp.auto_step', true), '') = '1' then
    return new;
  end if;
  if auth.uid() is not null and not public.is_agency() then
    -- Un freelance n'écrit que par les fonctions fl_*, qui vérifient ses créateurs et posent
    -- l'origine : ce qu'il ajoute reste à l'agence (sql/2026-12-29-taches-freelance).
    if public.is_freelance() then return new; end if;
    if tg_op = 'INSERT' then
      new.creators := case when nullif(btrim(new.creator), '') is null then '{}'::text[]
                           else array[btrim(new.creator)] end;
      -- Une tâche écrite par un créateur est toujours la sienne (ni « agence », ni « Alfred »).
      new.source := 'creator';
    else
      -- Tâche de l'agence : le créateur lit tout, mais ne change ni ce qu'elle dit ni pour
      -- qui elle est ; si elle est seulement suivie par l'agence, il ne la termine pas non
      -- plus. Un refus plutôt qu'un retour silencieux : sinon l'app afficherait « Fait ✓ »
      -- pour rien. L'app ne propose pas ces actions : ce refus est un filet.
      if old.source is not distinct from 'agency' then
        if new.text is distinct from old.text
           or new.descr is distinct from old.descr
           or new.due is distinct from old.due
           or new.priority is distinct from old.priority
           or new.tag is distinct from old.tag
           or new.visible_createur is distinct from old.visible_createur
           or new.pour_createur is distinct from old.pour_createur
           or new.collab_id is distinct from old.collab_id
           or new.id is distinct from old.id
           or new.created_at is distinct from old.created_at
           or (not coalesce(old.pour_createur, false) and (
                 new.status is distinct from old.status
                 or new.done is distinct from old.done
                 or new.done_at is distinct from old.done_at
                 or new.done_by is distinct from old.done_by
                 or new.subtasks is distinct from old.subtasks
                 or new.attachments is distinct from old.attachments)) then
          raise exception 'Tâche suivie par ton agence' using errcode = '42501';
        end if;
        -- « Où j'en suis » : un point s'ajoute à la suite, rien ne s'efface.
        ancien  := regexp_replace(coalesce(old.progress, ''), rogne, '', 'g');
        nouveau := regexp_replace(coalesce(new.progress, ''), rogne, '', 'g');
        if left(nouveau, length(ancien)) is distinct from ancien then
          -- La page du créateur partait d'une copie ancienne (un point de l'agence ou
          -- d'Alfred est arrivé depuis son chargement) : les lignes qu'elle ajoute vont à la
          -- suite du texte enregistré. Rien de neuf, ou une ligne enregistrée qui revient
          -- plus loin (il efface ou réécrit un point) : refus.
          lignes_a := string_to_array(ancien, E'\n');
          lignes_n := string_to_array(nouveau, E'\n');
          while k < least(cardinality(lignes_a), cardinality(lignes_n))
                and regexp_replace(lignes_a[k + 1], rogne, '', 'g') = regexp_replace(lignes_n[k + 1], rogne, '', 'g') loop
            k := k + 1;
          end loop;
          for i in k + 1 .. cardinality(lignes_n) loop
            ligne := regexp_replace(lignes_n[i], rogne, '', 'g');
            continue when ligne = '';
            if exists (select 1 from unnest(lignes_a[k + 1:]) x where regexp_replace(x, rogne, '', 'g') = ligne) then
              raise exception 'Tâche suivie par ton agence' using errcode = '42501';
            end if;
            ajout := ajout || ligne;
          end loop;
          if cardinality(ajout) = 0 then
            raise exception 'Tâche suivie par ton agence' using errcode = '42501';
          end if;
          new.progress := ancien || E'\n' || array_to_string(ajout, E'\n');
        end if;
        -- L'ordre de la To-do de l'agence reste le sien.
        new.sort_order := old.sort_order;
      end if;
      new.creator  := old.creator;
      new.creators := old.creators;
      new.source   := old.source;
    end if;
    -- « Fait par » : le nom du compte connecté, jamais un texte choisi par l'appelant.
    if new.done_by is not null
       and (tg_op = 'INSERT' or new.done_by is distinct from old.done_by) then
      new.done_by := coalesce(
        (select coalesce(nullif(btrim(p.display_name), ''), nullif(btrim(p.creator_name), ''))
           from public.profiles p where p.user_id = auth.uid()),
        'Créateur');
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.todos_creators_guard() from public, anon, authenticated;

drop trigger if exists todos_creators_sync on public.todos;
drop trigger if exists todos_b_creators_sync on public.todos;
create trigger todos_b_creators_sync before insert or update on public.todos
  for each row execute function public.todos_creators_sync();
drop trigger if exists todos_creators_guard on public.todos;
drop trigger if exists todos_a_creators_guard on public.todos;
create trigger todos_a_creators_guard before insert or update on public.todos
  for each row execute function public.todos_creators_guard();

-- Une tâche demandée au créateur est toujours visible par lui. Si seule la case « Visible »
-- est décochée (« À faire par le créateur » pas touchée), le masquage l'emporte : la tâche
-- n'est plus demandée, comme la case de la fiche.
create or replace function public.todos_pour_createur_visible() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' and old.visible_createur and not new.visible_createur
     and new.pour_createur is not distinct from old.pour_createur then
    new.pour_createur := false;
  elsif new.pour_createur then
    new.visible_createur := true;
  end if;
  return new;
end $$;
drop trigger if exists todos_c_pour_createur on public.todos;
create trigger todos_c_pour_createur before insert or update on public.todos
  for each row execute function public.todos_pour_createur_visible();

-- Origine des idées, cadeaux et rendez-vous, champs de synchro Google d'un rendez-vous : un
-- compte créateur ne les choisit pas (sql/2026-11-28-gardes-origine-createur.sql).
create or replace function public.source_createur_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_agency() then
    -- Un freelance n'écrit que par les fonctions fl_*, qui vérifient ses créateurs et posent
    -- l'origine : ce qu'il ajoute reste à l'agence (sql/2026-12-29-taches-freelance).
    if public.is_freelance() then return new; end if;
    if tg_op = 'INSERT' then
      new.source := 'creator';
    else
      new.source := old.source;
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.source_createur_guard() from public, anon, authenticated;

drop trigger if exists ideas_source_guard on public.ideas;
create trigger ideas_source_guard before insert or update on public.ideas
  for each row execute function public.source_createur_guard();
drop trigger if exists gifting_source_guard on public.gifting;
create trigger gifting_source_guard before insert or update on public.gifting
  for each row execute function public.source_createur_guard();
drop trigger if exists events_source_guard on public.events;
create trigger events_source_guard before insert or update on public.events
  for each row execute function public.source_createur_guard();
create or replace function public.events_creator_sync_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null or public.is_agency() then return new; end if;
  if tg_op = 'INSERT' then
    new.google_event_id := null;
    new.google_etag     := null;
    new.last_synced_at  := null;
  else
    new.google_event_id := old.google_event_id;
    new.google_etag     := old.google_etag;
    new.last_synced_at  := old.last_synced_at;
  end if;
  return new;
end $$;
revoke execute on function public.events_creator_sync_guard() from public, anon, authenticated;
drop trigger if exists events_creator_sync_guard on public.events;
create trigger events_creator_sync_guard before insert or update on public.events
  for each row execute function public.events_creator_sync_guard();

-- Tâches internes privées (2026-11-24, sql/2026-11-24-taches-internes-privees.sql) : une
-- tâche de l'agence (source = 'agency', y compris celles d'Alfred et du connecteur) n'est
-- lue ou modifiée par le créateur que si elle est cochée « Visible par le créateur »
-- (todos.visible_createur, colonne créée en section 1), et il ne supprime que ses propres
-- tâches (sql/2026-11-27-taches-pour-createur.sql). La création reste limitée à ses tâches,
-- et la garde todos_a_creators_guard remet source à 'creator' quand un créateur crée.
drop policy if exists todos_scoped on public.todos;
drop policy if exists todos_read   on public.todos;
drop policy if exists todos_insert on public.todos;
drop policy if exists todos_update on public.todos;
drop policy if exists todos_delete on public.todos;
-- Tâches faites masquées (2026-11-29, sql/2026-11-29-taches-faites-masquees.sql) : une tâche
-- de l'agence faite depuis plus de 7 jours (ou faite sans date) n'est plus lue par le créateur.
create policy todos_read on public.todos for select to authenticated
  using (public.is_agency() or (
    (creator = public.my_creator() or public.my_creator() = any(creators))
    and (source is distinct from 'agency'
         or (visible_createur and (done is not true or done_at > now() - interval '7 days')))));
create policy todos_insert on public.todos for insert to authenticated
  with check (public.is_agency() or creator = public.my_creator());
create policy todos_update on public.todos for update to authenticated
  using (public.is_agency() or (
    (creator = public.my_creator() or public.my_creator() = any(creators))
    and (source is distinct from 'agency' or visible_createur)))
  with check (public.is_agency() or (
    (creator = public.my_creator() or public.my_creator() = any(creators))
    and (source is distinct from 'agency' or visible_createur)));
create policy todos_delete on public.todos for delete to authenticated
  using (public.is_agency() or (creator = public.my_creator() and source is distinct from 'agency'));

-- Pièces jointes des tâches (seule définition de cette règle, version en production) : le
-- créateur ouvre (lien signé) ses propres dépôts et les pièces jointes des tâches qu'il lit,
-- y compris les tâches partagées (creators), mais pas celles d'une tâche INTERNE de
-- l'agence non cochée « Visible par le créateur » (2026-11-24,
-- sql/2026-11-24-taches-internes-privees.sql, partie 3), même condition que todos_read
-- ci-dessus. Seulement un fichier rangé sous CETTE tâche (pas un chemin recopié, 2026-10-15).
-- La colonne todos.visible_createur est créée en section 1.
drop policy if exists documents_obj_creator_own_read on storage.objects;
create policy documents_obj_creator_own_read on storage.objects for select to authenticated
  using (
    bucket_id = 'documents' and (
      name like 'creator-uploads/' || auth.uid()::text || '/%'
      or exists (
        select 1 from public.todos t, jsonb_array_elements(coalesce(t.attachments, '[]'::jsonb)) a
         where a->>'path' = storage.objects.name
           and (t.creator = public.my_creator() or public.my_creator() = any(t.creators))
           and (t.source is distinct from 'agency' or t.visible_createur)
           and storage.objects.name like 'todo-attachments/' || t.id::text || '/%'
      )
    )
  );

update public.todos
   set creators = array[btrim(creator)]
 where cardinality(creators) = 0
   and nullif(btrim(creator), '') is not null;

-- Points d'avancement d'une tâche, visibles du créateur (2026-10-22,
-- sql/2026-10-22-taches-points-avancement.sql : reprise des anciens points du blob
-- `itemNotes`). Un point par ligne : « 22/10/2026 · Agence : texte ».
alter table public.todos add column if not exists progress text;

-- ════════════════════════════════════════════════════════════════════════════
-- Sauvegarde mensuelle (2026-10-21, sql/2026-10-21-sauvegarde-mensuelle.sql) : bucket
-- privé « backups » (aucune politique, serveur seulement). Le cron est dans le fichier daté.
-- ════════════════════════════════════════════════════════════════════════════
insert into storage.buckets (id, name, public)
values ('backups', 'backups', false)
on conflict (id) do update set public = false;

-- ════════════════════════════════════════════════════════════════════════════
-- Nouveautés agence ↔ créateur (2026-10-23, sql/2026-10-23-notifications-nouveautes.sql)
create table if not exists public.activity_events (
  id           uuid primary key default gen_random_uuid(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  target       text not null check (target in ('creator', 'agency')),
  creator      text not null,                 -- créateur concerné (destinataire si target = creator)
  object_type  text not null check (object_type in ('todo', 'idea', 'brief', 'mail', 'document', 'creator', 'event', 'gift', 'contact', 'post', 'roadmap')),
  object_id    text not null,
  object_title text,
  what         text not null,                 -- new | text | description | subtask | progress | update | note | status
  actor        text,                          -- nom affiché de l'auteur
  excerpt      text,
  count        int  not null default 1,
  read_at      timestamptz
);
create index if not exists activity_events_unread_idx on public.activity_events (target, creator, read_at, updated_at desc);
create index if not exists activity_events_object_idx on public.activity_events (object_type, object_id);
-- Dépôts et infos du créateur en plus (sql/2026-11-27-reperes-depots-infos.sql), aussi sur une base créée avant.
alter table public.activity_events drop constraint if exists activity_events_object_type_check;
alter table public.activity_events add constraint activity_events_object_type_check
  check (object_type in ('todo', 'idea', 'brief', 'mail', 'document', 'creator', 'event', 'gift', 'contact', 'post', 'roadmap'));

alter table public.activity_events enable row level security;
-- Lecture : des deux côtés, un repère n'est lu que si son objet existe encore (tâche, idée,
-- brief, document, fiche ; sql/2026-11-27-reperes-depots-infos.sql). Les sous-requêtes passent
-- par les règles de ces tables : une tâche interne ou supprimée ne s'affiche pas chez le créateur.
drop policy if exists activity_events_read on public.activity_events;
create policy activity_events_read on public.activity_events for select to authenticated
  using (
    ((target = 'agency' and public.is_agency()) or (target = 'creator' and creator = public.my_creator()))
    and case object_type
      when 'todo'     then exists (select 1 from public.todos t     where t.id::text = activity_events.object_id)
      when 'idea'     then exists (select 1 from public.ideas i     where i.id::text = activity_events.object_id)
      when 'brief'    then exists (select 1 from public.briefs b    where b.id::text = activity_events.object_id)
      when 'document' then exists (select 1 from public.documents d where d.id::text = activity_events.object_id)
      when 'creator'  then exists (select 1 from public.creators c  where c.id::text = activity_events.object_id)
      else true end
  );
drop policy if exists activity_events_mark_read on public.activity_events;
create policy activity_events_mark_read on public.activity_events for update to authenticated
  using ((target = 'creator' and creator = public.my_creator()) or (target = 'agency' and public.is_agency()))
  with check ((target = 'creator' and creator = public.my_creator()) or (target = 'agency' and public.is_agency()));
revoke all on public.activity_events from anon, authenticated;
grant select on public.activity_events to authenticated;
grant update (read_at) on public.activity_events to authenticated;

-- Écrit (ou regroupe) un repère. Appelée seulement par les déclencheurs ci-dessous.
create or replace function public.log_activity_event(
  p_target text, p_creator text, p_type text, p_id text, p_title text, p_what text, p_actor text, p_excerpt text
) returns void
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hit uuid;
begin
  if coalesce(btrim(p_creator), '') = '' or coalesce(p_id, '') = '' then return; end if;
  select id into hit from public.activity_events
   where target = p_target and creator = p_creator and object_type = p_type and object_id = p_id
     and what = p_what and read_at is null and updated_at > now() - interval '10 minutes'
   order by updated_at desc limit 1;
  if hit is not null then
    update public.activity_events
       set updated_at = now(), count = count + 1,
           excerpt = left(coalesce(p_excerpt, excerpt), 200),
           object_title = left(coalesce(p_title, object_title), 120),
           actor = coalesce(p_actor, actor)
     where id = hit;
  else
    insert into public.activity_events (target, creator, object_type, object_id, object_title, what, actor, excerpt)
    values (p_target, btrim(p_creator), p_type, p_id, left(p_title, 120), p_what, left(p_actor, 60), left(p_excerpt, 200));
  end if;
end $$;
revoke all on function public.log_activity_event(text, text, text, text, text, text, text, text) from public, anon, authenticated;

-- L'en-tête du connecteur Claude (sql/2026-11-27-acteur-connecteur.sql) : « alfred:<id> » ou
-- « claude:<id> », lu seulement pour la clé serveur sans compte connecté.
create or replace function public.acteur_connecteur() returns text
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v text;
begin
  -- Seulement la clé service_role, sans compte connecté.
  if auth.uid() is not null or coalesce(auth.role(), '') <> 'service_role' then
    return null;
  end if;
  v := lower(btrim(nullif(current_setting('request.headers', true), '')::json ->> 'x-ttp-acteur'));
  if v ~ '^(alfred|claude)(:[0-9a-f-]{36})?$' then
    return v;
  end if;
  return null;
exception when others then
  return null; -- valeur illisible : comme absente
end $$;
revoke all on function public.acteur_connecteur() from public, anon, authenticated;

-- Qui écrit : 'agency' (compte agence, ou connecteur), 'creator' (compte créateur), null
-- (pas de compte et pas d'en-tête du connecteur : on ne note rien).
create or replace function public.activity_actor() returns text
  language sql stable security definer set search_path = public, pg_temp as $$
  select case
    when auth.uid() is null then (case when public.acteur_connecteur() is not null then 'agency' end)
    when public.is_agency() then 'agency'
    when public.my_creator() is not null then 'creator'
    else null end;
$$;
revoke all on function public.activity_actor() from public, anon;

-- Le nom d'un second agent (Muse), dans l'en-tête x-ttp-agent du connecteur ; null sinon
-- (sql/2026-12-30-second-agent.sql). Lu seulement après acteur_connecteur(), donc par la clé
-- service_role : un compte connecté ne peut pas s'en servir.
create or replace function public.agent_du_connecteur() returns text
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v text;
begin
  if public.acteur_connecteur() is null then
    return null;
  end if;
  v := btrim(nullif(current_setting('request.headers', true), '')::json ->> 'x-ttp-agent');
  return case when v ~ '^[A-Za-z][A-Za-z0-9 .-]{1,23}$' then v end;
exception when others then
  return null;
end $$;
revoke all on function public.agent_du_connecteur() from public, anon, authenticated;

-- Nom affiché de l'auteur dans un repère.
create or replace function public.activity_actor_name() returns text
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v text;
  v_nom text;
begin
  if auth.uid() is null then
    v := public.acteur_connecteur();
    if v is null then return null; end if;
    if v like 'alfred%' then return 'Alfred'; end if;
    begin
      select nullif(btrim(p.display_name), '') into v_nom
        from public.profiles p
       where p.role = 'agency' and p.user_id = nullif(substr(v, 8), '')::uuid;
    exception when others then
      v_nom := null; -- id illisible
    end;
    -- Un second agent (Muse) signe de son nom, donné par le connecteur (sql/2026-12-30-second-agent.sql).
    v := coalesce(public.agent_du_connecteur(), 'Claude');
    return left(case when v_nom is null then v else v || ' · ' || v_nom end, 60);
  end if;
  return (select coalesce(nullif(btrim(p.display_name), ''), case when p.role = 'agency' then 'Agence' else p.creator_name end)
            from public.profiles p where p.user_id = auth.uid());
end $$;
revoke all on function public.activity_actor_name() from public, anon;

-- Dernière ligne non vide d'un texte (le dernier point d'avancement ajouté).
create or replace function public.activity_last_line(t text) returns text
  language sql immutable as $$
  select btrim(x) from unnest(string_to_array(coalesce(t, ''), E'\n')) with ordinality as l(x, n)
   where btrim(x) <> '' order by n desc limit 1;
$$;

-- Sous-tâches ajoutées entre deux listes jsonb [{id, text, done}] : texte de la première.
create or replace function public.activity_new_subtask(o jsonb, n jsonb) returns text
  language sql immutable as $$
  select e->>'text' from jsonb_array_elements(case when jsonb_typeof(n) = 'array' then n else '[]'::jsonb end) e
   where not exists (
     select 1 from jsonb_array_elements(case when jsonb_typeof(o) = 'array' then o else '[]'::jsonb end) f
      where f->>'id' = e->>'id')
   limit 1;
$$;

-- ── Tâches ───────────────────────────────────────────────────────────────────
-- Version du 27/11 (sql/2026-11-27-taches-pour-createur.sql) :
--   * créateurs de la tâche : la liste `creators`, sinon `creator` ;
--   * tâche interne, ou seulement suivie par l'agence : aucun repère pour le créateur ;
--   * « Pour toi » : repère « nouveau » à la création, quand la tâche devient demandée, et pour
--     un créateur ajouté après coup (lui seul) ;
--   * le créateur termine une tâche de l'agence : « Terminée » côté agence ;
--   * jamais bloquant : une erreur ici n'empêche pas l'écriture de la tâche.
create or replace function public.todos_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor text; who text; j jsonb; o jsonb; names text[]; nm text; sub text; title text;
  changes text[][] := '{}';
  i int;
  agence boolean; pour_toi boolean; devient_demandee boolean;
  anciens text[]; ajoutes text[] := '{}';
begin
  begin
    -- Tâche de l'étape d'une collab, créée par la base : rien à signaler.
    if pg_trigger_depth() > 1 and coalesce(current_setting('ttp.auto_step', true), '') = '1' then
      return new;
    end if;
    actor := public.activity_actor();
    if actor is null then return new; end if;
    who := public.activity_actor_name();
    j := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    agence := (j->>'source') is not distinct from 'agency';
    -- « Pour toi » : sa propre tâche, ou une tâche que l'agence lui demande (toujours visible).
    pour_toi := not agence or coalesce((j->>'pour_createur')::boolean, false);
    -- Tâche interne, ou seulement suivie par l'agence : rien pour le créateur.
    if actor = 'agency' and not pour_toi then return new; end if;
    devient_demandee := tg_op = 'UPDATE' and agence
      and coalesce((j->>'visible_createur')::boolean, false) and coalesce((j->>'pour_createur')::boolean, false)
      and not (coalesce((o->>'visible_createur')::boolean, false) and coalesce((o->>'pour_createur')::boolean, false));
    title := left(coalesce(j->>'text', ''), 120);
    select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}') into names
      from jsonb_array_elements_text(case when jsonb_typeof(j->'creators') = 'array' and jsonb_array_length(j->'creators') > 0
                                          then j->'creators' else jsonb_build_array(coalesce(j->>'creator', '')) end) x;
    if coalesce(array_length(names, 1), 0) = 0 then return new; end if;

    -- Créateur ajouté par l'agence à une tâche « Pour toi » qui existait déjà : « nouveau »
    -- pour lui seul (elle arrive dans sa liste) ; les autres gardent les repères habituels.
    if tg_op = 'UPDATE' and actor = 'agency' and not devient_demandee then
      select coalesce(array_agg(lower(btrim(x))), '{}') into anciens
        from jsonb_array_elements_text(case when jsonb_typeof(o->'creators') = 'array' and jsonb_array_length(o->'creators') > 0
                                            then o->'creators' else jsonb_build_array(coalesce(o->>'creator', '')) end) x;
      foreach nm in array names loop
        if not (lower(nm) = any (anciens)) then
          perform public.log_activity_event('creator', nm, 'todo', new.id::text, title, 'new', who, title);
          ajoutes := ajoutes || nm;
        end if;
      end loop;
      names := array(select n from unnest(names) n where not (n = any (ajoutes)));
    end if;

    if tg_op = 'INSERT' or devient_demandee then
      changes := array[array['new', title]];
    else
      if (j->>'text') is distinct from (o->>'text') and coalesce(j->>'text', '') <> '' then
        changes := changes || array[array['text', j->>'text']];
      end if;
      if (j->>'descr') is distinct from (o->>'descr') and coalesce(btrim(j->>'descr'), '') <> '' then
        changes := changes || array[array['description', j->>'descr']];
      end if;
      sub := public.activity_new_subtask(o->'subtasks', j->'subtasks');
      if sub is not null then changes := changes || array[array['subtask', sub]]; end if;
      if (j->>'progress') is distinct from (o->>'progress') and length(coalesce(j->>'progress', '')) > length(coalesce(o->>'progress', '')) then
        changes := changes || array[array['progress', public.activity_last_line(j->>'progress')]];
      end if;
      -- Le créateur termine une tâche de l'agence : l'agence le voit (« Terminée »).
      if actor = 'creator' and agence
         and coalesce((j->>'done')::boolean, false) and not coalesce((o->>'done')::boolean, false) then
        changes := changes || array[array['done', title]];
      end if;
      -- Le créateur dépose un fichier sur une tâche.
      if actor = 'creator'
         and (case when jsonb_typeof(j->'attachments') = 'array' then jsonb_array_length(j->'attachments') else 0 end)
           > (case when jsonb_typeof(o->'attachments') = 'array' then jsonb_array_length(o->'attachments') else 0 end) then
        changes := changes || array[array['file', title]];
      end if;
    end if;
    if coalesce(array_length(changes, 1), 0) = 0 then return new; end if;

    for i in 1 .. array_length(changes, 1) loop
      if actor = 'agency' then
        foreach nm in array names loop
          perform public.log_activity_event('creator', nm, 'todo', new.id::text, title, changes[i][1], who, changes[i][2]);
        end loop;
      else
        perform public.log_activity_event('agency', public.my_creator(), 'todo', new.id::text, title, changes[i][1], who, changes[i][2]);
      end if;
    end loop;
  exception when others then
    null; -- jamais bloquant
  end;
  return new;
end $$;
drop trigger if exists todos_activity on public.todos;
create trigger todos_activity after insert or update on public.todos
  for each row execute function public.todos_activity();

-- ── Idées ────────────────────────────────────────────────────────────────────
-- Une idée générale de l'agence (sans créateur) ne prévient personne.
create or replace function public.ideas_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor text; who text; j jsonb; o jsonb; nm text; sub text; title text;
begin
  begin
    actor := public.activity_actor();
    if actor is null then return new; end if;
    who := public.activity_actor_name();
    j := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    nm := btrim(coalesce(j->>'creator', ''));
    if nm = '' then return new; end if;
    if actor = 'creator' then nm := public.my_creator(); end if;
    title := left(coalesce(j->>'text', ''), 120);
    if tg_op = 'INSERT' then
      perform public.log_activity_event(case when actor = 'agency' then 'creator' else 'agency' end, nm, 'idea', new.id::text, title, 'new', who, title);
    else
      if (j->>'text') is distinct from (o->>'text') and title <> '' then
        perform public.log_activity_event(case when actor = 'agency' then 'creator' else 'agency' end, nm, 'idea', new.id::text, title, 'text', who, title);
      end if;
      sub := public.activity_new_subtask(o->'subtasks', j->'subtasks');
      if sub is not null then
        perform public.log_activity_event(case when actor = 'agency' then 'creator' else 'agency' end, nm, 'idea', new.id::text, title, 'subtask', who, sub);
      end if;
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;
drop trigger if exists ideas_activity on public.ideas;
create trigger ideas_activity after insert or update on public.ideas
  for each row execute function public.ideas_activity();

-- ── Briefs ───────────────────────────────────────────────────────────────────
-- Côté agence, seul ce que le créateur lit compte : consignes, livrables, échéance,
-- résumé, PDF.
create or replace function public.briefs_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor text; who text; j jsonb; o jsonb; nm text; title text; changed boolean;
begin
  begin
    actor := public.activity_actor();
    if actor is null then return new; end if;
    who := public.activity_actor_name();
    j := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    nm := btrim(coalesce(j->>'creator', ''));
    if nm = '' then return new; end if;
    if actor = 'creator' then nm := public.my_creator(); end if;
    title := left(coalesce(nullif(j->>'brand', ''), 'Brief'), 120);
    if tg_op = 'INSERT' then
      if actor = 'agency' then
        perform public.log_activity_event('creator', nm, 'brief', new.id::text, title, 'new', who, j->>'deliverables');
      end if;
      return new;
    end if;
    if actor = 'agency' then
      changed := (j->'consignes') is distinct from (o->'consignes') or (j->'deliverables') is distinct from (o->'deliverables')
              or (j->'due') is distinct from (o->'due') or (j->'resume') is distinct from (o->'resume') or (j->'pdf') is distinct from (o->'pdf');
      if changed then
        perform public.log_activity_event('creator', nm, 'brief', new.id::text, title, 'update', who, j->>'deliverables');
      end if;
    elsif pg_trigger_depth() = 1 and (j - 'updated_at') is distinct from (o - 'updated_at') then
      perform public.log_activity_event('agency', nm, 'brief', new.id::text, title, 'update', who, j->>'status');
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;
drop trigger if exists briefs_activity on public.briefs;
create trigger briefs_activity after insert or update on public.briefs
  for each row execute function public.briefs_activity();

-- ── Dépôts du créateur (sql/2026-11-27-reperes-depots-infos.sql) : l'agence voit « nouveau » ──
create or replace function public.documents_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if public.activity_actor() = 'creator' then
      perform public.log_activity_event('agency', coalesce(nullif(btrim(new.creator), ''), public.my_creator()),
        'document', new.id::text, coalesce(nullif(btrim(new.name), ''), 'Document'), 'new',
        public.activity_actor_name(), new.type);
    end if;
  exception when others then
    null; -- jamais bloquant : le dépôt passe toujours
  end;
  return new;
end $$;
revoke execute on function public.documents_activity() from public, anon, authenticated;
drop trigger if exists documents_activity on public.documents;
create trigger documents_activity after insert on public.documents
  for each row execute function public.documents_activity();

-- ── Infos changées par le créateur : l'agence voit les noms des champs, jamais les valeurs ──
-- (sql/2026-11-27-reperes-depots-infos.sql, puis abonnés, engagement et portée :
-- sql/2026-11-28-creators-guard-kit.sql)
create or replace function public.creators_infos_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  -- Colonne suivie, puis son nom affiché. Jamais la valeur.
  champs constant text[][] := array[
    array['address', 'adresse'], array['ville', 'ville'], array['siren', 'SIREN'],
    array['email', 'email'], array['email_pro', 'email pro'], array['phone', 'téléphone'],
    array['birth', 'date de naissance'], array['instagram', 'Instagram'], array['tiktok', 'TikTok'],
    array['followers', 'abonnés'], array['er', 'engagement'], array['reach', 'portée']];
  n jsonb; o jsonb; deja text[]; liste text[] := '{}'; change boolean := false; i int;
begin
  begin
    if public.activity_actor() is distinct from 'creator' then return new; end if;
    n := to_jsonb(new);
    o := to_jsonb(old);
    -- Champs déjà signalés et pas encore lus : on les garde dans le détail.
    select coalesce(array_agg(btrim(x)), '{}') into deja
      from public.activity_events e, unnest(string_to_array(coalesce(e.excerpt, ''), ',')) x
     where e.target = 'agency' and e.object_type = 'creator' and e.object_id = new.id::text and e.read_at is null;
    for i in 1 .. array_length(champs, 1) loop
      if nullif(btrim(n->>champs[i][1]), '') is distinct from nullif(btrim(o->>champs[i][1]), '') then
        change := true;
        liste := liste || champs[i][2];
      elsif champs[i][2] = any (deja) then
        liste := liste || champs[i][2];
      end if;
    end loop;
    if not change then return new; end if;
    perform public.log_activity_event('agency', coalesce(public.my_creator(), new.name), 'creator', new.id::text,
      new.name, 'update', public.activity_actor_name(), array_to_string(liste, ', '));
  exception when others then
    null; -- jamais bloquant : la fiche s'enregistre toujours
  end;
  return new;
end $$;
revoke execute on function public.creators_infos_activity() from public, anon, authenticated;
drop trigger if exists creators_infos_activity on public.creators;
create trigger creators_infos_activity after update on public.creators
  for each row execute function public.creators_infos_activity();

-- ── Mails : remarques (agence ↔ créateur) et statut d'un échange (agence → créateur) ──
create or replace function public.mail_notes_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor text; title text;
begin
  begin
    actor := public.activity_actor();
    if actor is null then return new; end if;
    select coalesce(nullif(btrim(t.brand), ''), 'Un échange') into title
      from public.creator_mail_threads t where t.creator = new.creator and t.thread_id = new.thread_id;
    perform public.log_activity_event(case when actor = 'agency' then 'creator' else 'agency' end, new.creator, 'mail',
      new.thread_id, coalesce(title, 'Un échange'), 'note', public.activity_actor_name(), new.body);
  exception when others then
    null;
  end;
  return new;
end $$;
drop trigger if exists creator_mail_notes_activity on public.creator_mail_notes;
create trigger creator_mail_notes_activity after insert on public.creator_mail_notes
  for each row execute function public.mail_notes_activity();

-- Statut d'un mail posé par l'agence (création de la ligne par upsert, ou changement) :
-- repère pour le créateur. Corps identique à la production (commentaire sorti du corps).
create or replace function public.mail_threads_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  begin
    if public.activity_actor() = 'agency'
       and ((tg_op = 'INSERT' and new.status <> 'nouvelle') or (tg_op = 'UPDATE' and new.status is distinct from old.status)) then
      perform public.log_activity_event('creator', new.creator, 'mail', new.thread_id,
        coalesce(nullif(btrim(new.brand), ''), 'Un échange'), 'status', public.activity_actor_name(), new.status);
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;
drop trigger if exists creator_mail_threads_activity on public.creator_mail_threads;
create trigger creator_mail_threads_activity after insert or update on public.creator_mail_threads
  for each row execute function public.mail_threads_activity();

-- Ménage : les repères lus de plus de 60 jours ne servent plus.
delete from public.activity_events where read_at is not null and read_at < now() - interval '60 days';

-- ─── Base de créateurs façon Kolsquare (sql/2026-11-16-base-createurs.sql) ─────────

-- 1) Niche, ville, note et retrait ------------------------------------------------
create table if not exists public.creator_base_meta (
  username   text primary key check (username ~ '^[a-z0-9._]{1,30}$'),
  niche      text,
  ville      text,
  note       text,
  excluded   boolean not null default false,  -- retiré à sa demande : caché partout
  updated_at timestamptz not null default now()
);
alter table public.creator_base_meta enable row level security;
revoke all on public.creator_base_meta from anon;
drop policy if exists creator_base_meta_agency on public.creator_base_meta;
create policy creator_base_meta_agency on public.creator_base_meta for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- 2) Historique des chiffres -------------------------------------------------------
create table if not exists public.ig_profile_history (
  username  text not null,
  d         date not null default current_date,
  followers int,
  er        numeric,
  primary key (username, d)
);
alter table public.ig_profile_history enable row level security;
revoke all on public.ig_profile_history from anon;
drop policy if exists ig_profile_history_agency_read on public.ig_profile_history;
create policy ig_profile_history_agency_read on public.ig_profile_history for select to authenticated
  using (public.is_agency());
drop policy if exists ig_profile_history_agency_delete on public.ig_profile_history;
create policy ig_profile_history_agency_delete on public.ig_profile_history for delete to authenticated
  using (public.is_agency());

-- L'historique ne doit jamais bloquer la lecture d'un profil (exception when others).
-- Vues des reels (2026-12-17, sql/2026-12-17-memoire-claude.sql) : vues_max30, copié seulement le
-- jour où il a été lu.
alter table public.ig_profile_history add column if not exists vues_max30 int;
create or replace function public.ig_profiles_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  vues int;
begin
  if new.data is not null and new.data ? 'followers'
     and coalesce((new.data->>'isBrand')::boolean, false) = false
     and not exists (select 1 from public.creator_base_meta m where m.username = new.username and m.excluded) then
    vues := case
      when left(coalesce(new.data->>'reelVuesLu', ''), 10) = to_char(now() at time zone 'Europe/Paris', 'YYYY-MM-DD')
       and coalesce(new.data->>'reelVuesMax30', '') ~ '^[0-9]+(\.[0-9]+)?$'
      then (new.data->>'reelVuesMax30')::numeric::int
    end;
    insert into public.ig_profile_history (username, d, followers, er, vues_max30)
    values (new.username, current_date,
            nullif(new.data->>'followers', '')::numeric::int,
            nullif(new.data->>'er', '')::numeric,
            vues)
    on conflict (username, d) do update set followers = excluded.followers, er = excluded.er,
      vues_max30 = coalesce(excluded.vues_max30, public.ig_profile_history.vues_max30);
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists ig_profiles_history on public.ig_profiles;
create trigger ig_profiles_history after insert or update of data on public.ig_profiles
  for each row execute function public.ig_profiles_history();

-- Premier point : aujourd'hui, pour tous les profils déjà lus.
insert into public.ig_profile_history (username, d, followers, er)
select username, current_date, nullif(data->>'followers', '')::numeric::int, nullif(data->>'er', '')::numeric
from public.ig_profiles
where data ? 'followers' and coalesce((data->>'isBrand')::boolean, false) = false
on conflict (username, d) do nothing;

-- 3) Listes pour les marques -------------------------------------------------------
create table if not exists public.creator_lists (
  id         uuid primary key default gen_random_uuid(),
  slug       text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  title      text not null,
  brand      text,
  intro      text,
  usernames  text[] not null default '{}',
  public     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Dispos du mois pour les agences (2026-11-22) : la sélection calculée, lue par la page publique.
alter table public.creator_lists add column if not exists dispos jsonb;
alter table public.creator_lists enable row level security;
revoke all on public.creator_lists from anon;
drop policy if exists creator_lists_agency on public.creator_lists;
create policy creator_lists_agency on public.creator_lists for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- 4) Vue publique des listes (site) ---------------------------------------------------
create or replace view public.public_creator_lists
with (security_invoker = false) as
  select l.slug, l.title, l.brand, l.intro, l.updated_at,
         coalesce((
           select jsonb_agg(jsonb_build_object(
                    'username',  p.username,
                    'name',      p.data->>'name',
                    'followers', nullif(p.data->>'followers', '')::numeric,
                    'er',        nullif(p.data->>'er', '')::numeric,
                    'perWeek',   nullif(p.data->>'perWeek', '')::numeric,
                    'picture',   p.data->>'picture',
                    'niche',     m.niche,
                    'ville',     m.ville)
                  order by array_position(l.usernames, p.username))
           from public.ig_profiles p
           left join public.creator_base_meta m on m.username = p.username
           where p.username = any(l.usernames) and coalesce(m.excluded, false) = false
         ), '[]'::jsonb) as creators,
         l.dispos
  from public.creator_lists l
  where l.public;
-- Une liste ne s'ouvre qu'avec son lien : la page du site passe par liste_publique(), personne ne
-- lit la vue en direct (sql/2026-11-28-listes-par-lien.sql).
create or replace function public.liste_publique(p_slug text)
  returns setof public.public_creator_lists
  language sql stable security definer set search_path = public, pg_temp
  rows 1
as $$
  select v.*
    from public.public_creator_lists v
   where p_slug ~ '^[a-z0-9-]{3,60}$'
     and v.slug = p_slug
   limit 1
$$;
revoke all on function public.liste_publique(text) from public;
grant execute on function public.liste_publique(text) to anon, authenticated;
revoke all on public.public_creator_lists from anon, authenticated, public;

-- ════════════════════════════════════════════════════════════════════════════
-- Boîtes Gmail des créateurs reliées à TTP Suite (2026-11-16, sql/2026-11-16-boites-createurs.sql).
-- Jetons lus seulement par le serveur : RLS activée, aucune règle.
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.creator_mail_boxes (
  email         text primary key check (email = lower(email)),
  creator       text not null,
  refresh_token text,
  access_token  text,
  expires_at    timestamptz,
  scope         text,
  connected     boolean not null default false,
  connected_at  timestamptz,
  last_error    text,
  created_at    timestamptz not null default now()
);
alter table public.creator_mail_boxes enable row level security;
revoke all on public.creator_mail_boxes from anon, authenticated;

-- ════════════════════════════════════════════════════════════════════════════
-- Espace créateur : brief lu, concept, lien du post et stats à 7 jours
-- (2026-11-23, sql/2026-11-23-espace-createur-collab.sql). Seule définition de
-- briefs_creator_guard (le créateur écrit aussi read_at, concept, concept_link).
-- ════════════════════════════════════════════════════════════════════════════
-- 1) Brief lu et concept ------------------------------------------------------
alter table public.briefs add column if not exists read_at              timestamptz;
alter table public.briefs add column if not exists concept              text;
alter table public.briefs add column if not exists concept_link         text;
alter table public.briefs add column if not exists concept_at           timestamptz;
alter table public.briefs add column if not exists concept_status       text;
alter table public.briefs add column if not exists concept_validated_at timestamptz;

-- Garde du créateur. Sans compte connecté (serveur : résumé déposé par Claude) ou pour
-- l'agence, tout passe (sql/2026-10-25-audit). Le créateur ne change que son statut et son
-- script (consignes), « J'ai lu » (read_at : date du serveur, posée une seule fois) et son
-- concept (toujours « proposé », jamais validé par lui-même).
create or replace function public.briefs_creator_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  j jsonb;
  v_concept text;
  v_link text;
begin
  if auth.uid() is null or public.is_agency() then return new; end if;
  j := jsonb_build_object('status', new.status, 'consignes', new.consignes);
  j := j || jsonb_build_object('read_at', coalesce(old.read_at, case when new.read_at is not null then now() end));
  if new.concept is distinct from old.concept or new.concept_link is distinct from old.concept_link then
    v_concept := nullif(btrim(left(coalesce(new.concept, ''), 2000)), '');
    v_link := nullif(btrim(left(coalesce(new.concept_link, ''), 500)), '');
    if v_link is not null and v_link !~* '^https?://' then v_link := null; end if;
    j := j || jsonb_build_object(
      'concept', v_concept,
      'concept_link', case when v_concept is null then null else v_link end,
      'concept_at', case when v_concept is null then null else now() end,
      'concept_status', case when v_concept is null then null else 'propose' end,
      'concept_validated_at', null);
  end if;
  return jsonb_populate_record(old, j);
end $$;
drop trigger if exists briefs_creator_guard on public.briefs;
create trigger briefs_creator_guard before update on public.briefs
  for each row execute function public.briefs_creator_guard();

-- Mails reliés aux collabs (sql/2026-11-29-collab-mails.sql) -------------------
create table if not exists public.collab_mails (
  id         uuid primary key default gen_random_uuid(),
  collab_id  uuid not null references public.collabs(id) on delete cascade,
  boite      text not null check (length(boite) between 1 and 200),
  fil        text not null check (fil ~ '^[A-Za-z0-9]{6,64}$'),
  objet      text check (objet is null or length(objet) <= 300),
  ajoute_par text,
  cree_le    timestamptz not null default now()
);
create unique index if not exists collab_mails_collab_fil_idx on public.collab_mails (collab_id, fil);
create index if not exists collab_mails_fil_idx on public.collab_mails (fil);
alter table public.collab_mails enable row level security;
revoke all on public.collab_mails from anon;
grant select, insert, update, delete on public.collab_mails to authenticated;
drop policy if exists collab_mails_agence on public.collab_mails;
create policy collab_mails_agence on public.collab_mails for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

-- 2) Posts publiés et stats à 7 jours -----------------------------------------
create table if not exists public.collab_posts (
  id           uuid primary key default gen_random_uuid(),
  collab_id    uuid not null references public.collabs(id) on delete cascade,
  creator      text not null,
  url          text not null check (url ~* '^https?://' and length(url) <= 500),
  platform     text,
  views        bigint check (views is null or views >= 0),
  likes        bigint check (likes is null or likes >= 0),
  comments     bigint check (comments is null or comments >= 0),
  shares       bigint check (shares is null or shares >= 0),
  saves        bigint check (saves is null or saves >= 0),
  capture_path text,
  stats_at     timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create unique index if not exists collab_posts_collab_url_idx on public.collab_posts (collab_id, url);
create index if not exists collab_posts_creator_idx on public.collab_posts (creator);
alter table public.collab_posts enable row level security;
revoke all on public.collab_posts from anon;
grant select, insert, update, delete on public.collab_posts to authenticated;
drop policy if exists collab_posts_read on public.collab_posts;
create policy collab_posts_read on public.collab_posts for select to authenticated
  using (public.is_agency() or creator = public.my_creator());
drop policy if exists collab_posts_write on public.collab_posts;
create policy collab_posts_write on public.collab_posts for all to authenticated
  using (public.is_agency() or creator = public.my_creator())
  with check (public.is_agency() or creator = public.my_creator());

-- Garde : créateur = celui de la collab ; un créateur n'écrit que sur SES collabs et
-- seulement une capture de SON dossier ; date des stats posée par le serveur.
create or replace function public.collab_posts_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_creator text;
begin
  if tg_op = 'UPDATE' then
    new.collab_id := old.collab_id;
    new.created_at := old.created_at;
  end if;
  select c.creator into v_creator from public.collabs c where c.id = new.collab_id;
  if not found then raise exception 'collab introuvable' using errcode = '23503'; end if;
  new.creator := coalesce(nullif(btrim(v_creator), ''), new.creator);
  new.updated_at := now();
  if coalesce(new.views, new.likes, new.comments, new.shares, new.saves) is null then
    new.stats_at := null;
  elsif tg_op = 'INSERT'
     or (new.views, new.likes, new.comments, new.shares, new.saves) is distinct from (old.views, old.likes, old.comments, old.shares, old.saves) then
    new.stats_at := now();
  else
    new.stats_at := old.stats_at;
  end if;
  if auth.uid() is null or public.is_agency() then return new; end if;
  if v_creator is null or v_creator is distinct from public.my_creator() then
    raise exception 'collab interdite' using errcode = '42501';
  end if;
  if new.capture_path is not null
     and not (tg_op = 'UPDATE' and new.capture_path is not distinct from old.capture_path)
     and new.capture_path not like 'creator-uploads/' || auth.uid()::text || '/%' then
    raise exception 'capture interdite' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists collab_posts_guard on public.collab_posts;
create trigger collab_posts_guard before insert or update on public.collab_posts
  for each row execute function public.collab_posts_guard();

-- Lien → étape 6 ; stats → étape 7, seulement pour une collab déjà au tournage (étape 4)
-- ou plus loin : en dessous, le post est enregistré mais l'étape ne bouge pas. Jamais de
-- recul (le trigger collabs_log_step date l'étape). Miroir : postStepTarget (src/lib/collabPosts.ts).
create or replace function public.collab_posts_advance() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_target integer := case when new.stats_at is not null then 7 else 6 end;
begin
  update public.collabs set step = v_target
   where id = new.collab_id and coalesce(step, 1) >= 4 and coalesce(step, 1) < v_target
     and coalesce(status, 'active') not in ('perdue', 'archivee');
  return new;
end $$;
drop trigger if exists collab_posts_advance on public.collab_posts;
create trigger collab_posts_advance after insert or update on public.collab_posts
  for each row execute function public.collab_posts_advance();

-- Un créateur ne supprime plus un fichier rattaché à une fiche documents ni la capture d'un
-- post (sql/2026-11-28-stockage-types-dossiers.sql).
drop policy if exists documents_obj_creator_own_delete on storage.objects;
create policy documents_obj_creator_own_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'documents'
    and name like 'creator-uploads/' || auth.uid()::text || '/%'
    and not exists (select 1 from public.documents d where d.path = storage.objects.name)
    and not exists (select 1 from public.collab_posts p where p.capture_path = storage.objects.name)
  );

-- L'étape atteinte, d'où que vienne l'avance (sql/2026-11-27-etape-collab-auto.sql) : « gagnée »
-- à la dernière étape, et la tâche de l'étape. Étape 9 sans facture payée : vérifier le paiement
-- avant de reverser (sql/2026-11-28-etape9-paiement.sql). Textes et échéances : copie exacte de
-- AUTO_TASKS et VERIF_PAIEMENT (src/lib/collabLinks.ts).
create or replace function public.collabs_step_gagnee() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if new.step >= 11 and new.step > old.step and new.status = 'active' then
    new.status := 'gagnee';
  end if;
  return new;
end $$;
drop trigger if exists collabs_step_gagnee on public.collabs;
create trigger collabs_step_gagnee before update of step on public.collabs
  for each row execute function public.collabs_step_gagnee();
create or replace function public.collabs_step_task() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_modele text; v_jours int; v_blob text; v_finance text; v_paye boolean; v_createur text; v_prenom text; v_marque text; v_texte text;
begin
  if new.step is null or old.step is null or new.step <= old.step then return new; end if;
  if coalesce(new.status, '') in ('perdue', 'archivee') then return new; end if;
  -- Copie exacte de AUTO_TASKS (src/lib/collabLinks.ts).
  select m.texte, m.jours into v_modele, v_jours
    from (values
      (2,  'Résumer le brief pour {prenom}', 1),
      (4,  'Relancer {prenom} pour le contenu', 3),
      (5,  'Envoyer le contenu à {marque} pour validation', 1),
      (6,  'Relever les stats à 7 jours', 7),
      (7,  'Créer la facture {marque}', 1),
      (8,  'Relancer {marque} pour le paiement', 30),
      (9,  'Reverser {prenom}', 3),
      (10, 'Préparer le bilan pour {marque}', 3)
    ) as m(etape, texte, jours)
   where m.etape = new.step;
  if v_modele is null then return new; end if;
  -- Étape 9 « Paiement marque reçu » : « Reverser » seulement si une facture de la collab est
  -- payée, ou si la marque paie le créateur (collabCashMode « createur », lu dans la ligne
  -- argent puis dans la ligne commune, comme l'app). Sinon : vérifier le paiement de la marque.
  -- Texte et échéance : copie exacte de VERIF_PAIEMENT (src/lib/collabLinks.ts).
  if new.step = 9 then
    begin
      v_paye := exists (select 1 from public.invoices i where i.collab_id = new.id and i.status = 'payee');
      if not v_paye then
        select r.a into v_finance from public.module_rows r
         where r.module = '__finance_state__' order by r.created_at desc limit 1;
        select r.a into v_blob from public.module_rows r
         where r.module = '__app_state__' order by r.created_at desc limit 1;
        v_paye := coalesce(nullif(v_finance, '')::jsonb -> 'collabCashMode' ->> new.id::text,
                           nullif(v_blob, '')::jsonb -> 'collabCashMode' ->> new.id::text) = 'createur';
      end if;
    exception when others then
      v_paye := false; -- lecture impossible : on fait vérifier, jamais reverser à l'aveugle
    end;
    if not coalesce(v_paye, false) then
      v_modele := 'Vérifier le paiement de {marque}';
      v_jours := 3;
    end if;
    v_blob := null;
  end if;
  -- Réglage d'équipe collabAutoTasks : seul false l'arrête.
  begin
    select r.a into v_blob from public.module_rows r
     where r.module = '__app_state__' order by r.created_at desc limit 1;
    if position('"collabAutoTasks"' in coalesce(v_blob, '')) > 0
       and (v_blob::jsonb -> 'collabAutoTasks') = 'false'::jsonb then
      return new;
    end if;
  exception when others then
    null; -- blob illisible : réglage absent, donc oui
  end;
  begin
    v_createur := nullif(btrim(new.creator), '');
    -- Premier mot du créateur, comme firstNameOf (« CRÉATRICE A » → « Créatrice »).
    v_prenom := substring(coalesce(new.creator, '') from '\S+');
    v_prenom := case when coalesce(v_prenom, '') = '' then 'le créateur'
                     else upper(left(v_prenom, 1)) || lower(substr(v_prenom, 2)) end;
    v_marque := coalesce(nullif(btrim(new.brand), ''), 'la marque');
    v_texte := replace(replace(v_modele, '{prenom}', v_prenom), '{marque}', v_marque);
    -- Même anti-doublon que l'app.
    if exists (select 1 from public.todos t
                where lower(t.text) = lower(v_texte)
                  and (t.collab_id = new.id or (t.collab_id is null and not coalesce(t.done, false)))) then
      return new;
    end if;
    perform set_config('ttp.auto_step', '1', true);
    insert into public.todos (text, descr, due, creator, creators, tag, priority, source, status, done,
                              sort_order, collab_id, visible_createur, pour_createur)
    values (v_texte, null,
            to_char((now() at time zone 'Europe/Paris')::date + v_jours, 'YYYY-MM-DD'),
            v_createur,
            case when v_createur is null then '{}'::text[] else array[v_createur] end,
            case when v_createur is null then 'AGENCE' else 'CRÉATEUR' end,
            'moyenne', 'agency', 'À faire', false,
            floor(extract(epoch from now()))::int, new.id, false, false);
    perform set_config('ttp.auto_step', '', true);
  exception when others then
    perform set_config('ttp.auto_step', '', true);
    -- Pas de tâche, l'étape passe quand même ; la raison reste dans le journal de Postgres.
    raise warning 'collabs_step_task : tâche de l''étape % non créée pour la collab % (%)', new.step, new.id, sqlerrm;
  end;
  return new;
end $$;
revoke execute on function public.collabs_step_task() from public, anon, authenticated;
drop trigger if exists collabs_step_task on public.collabs;
create trigger collabs_step_task after update of step on public.collabs
  for each row execute function public.collabs_step_task();

-- Exclusivité : rattrapage de creators.exclu depuis la clé de blob creatorExclusive
-- (2026-11-23, sql/2026-11-23-exclu-rattrapage.sql). N'ajoute que des exclusivités.
-- ════════════════════════════════════════════════════════════════════════════
with blob as (
  select coalesce(nullif(a, ''), '{}')::jsonb -> 'creatorExclusive' as x
    from public.module_rows
   where module = '__app_state__'
), noms as (
  select distinct lower(trim(e.nom)) as nom
    from blob,
         jsonb_each_text(case when jsonb_typeof(blob.x) = 'object' then blob.x else '{}'::jsonb end) as e(nom, valeur)
   where e.valeur = 'true'
)
update public.creators c
   set exclu = true
  from noms
 where lower(trim(c.name)) = noms.nom
   and coalesce(c.exclu, false) = false;

-- File d'envoi des mails de prospection et liste « ne plus contacter » (2026-11-25,
-- sql/2026-11-25-file-envoi.sql). La tâche planifiée envoi-file-minute est dans le fichier daté.
-- ═════════════════════════════════════════════════
create table if not exists public.envoi_file (
  id uuid primary key default gen_random_uuid(),
  boite text not null,
  brouillon text not null,
  destinataires text not null default '',
  objet text not null default '',
  reponse boolean not null default false,
  createur text,
  demarrer_sequence boolean not null default false,
  lot text,
  statut text not null default 'en_attente' check (statut in ('en_attente', 'en_cours', 'envoye', 'annule', 'echec')),
  prevu_a timestamptz not null,
  essais integer not null default 0,
  essai_at timestamptz,
  envoye_at timestamptz,
  erreur text,
  cree_par uuid,
  created_at timestamptz not null default now()
);
comment on table public.envoi_file is 'File d''envoi des mails de prospection (connecteur Claude, programmer_envoi), envoyés un par un par ttp-mcp/file-envoi';
create unique index if not exists envoi_file_brouillon_actif_idx on public.envoi_file (boite, brouillon) where statut in ('en_attente', 'en_cours');
create index if not exists envoi_file_dus_idx on public.envoi_file (prevu_a) where statut = 'en_attente';
create index if not exists envoi_file_envoyes_idx on public.envoi_file (boite, envoye_at) where statut = 'envoye';
alter table public.envoi_file enable row level security;
drop policy if exists envoi_file_fondateurs on public.envoi_file;
create policy envoi_file_fondateurs on public.envoi_file for all using (public.is_founder()) with check (public.is_founder());
revoke all on public.envoi_file from anon;

create table if not exists public.ne_plus_contacter (
  id uuid primary key default gen_random_uuid(),
  email text,
  domaine text,
  raison text not null default 'autre' check (raison in ('refus', 'arret', 'rebond', 'autre')),
  note text,
  source text,
  cree_par uuid,
  created_at timestamptz not null default now(),
  constraint ne_plus_contacter_email_ou_domaine check ((email is null) <> (domaine is null))
);
comment on table public.ne_plus_contacter is 'Adresses et sociétés à qui l''agence n''écrit plus (refus, demande d''arrêt, rebond). Liste interne, jamais mentionnée dans les mails.';
create unique index if not exists ne_plus_contacter_email_idx on public.ne_plus_contacter (lower(email)) where email is not null;
create unique index if not exists ne_plus_contacter_domaine_idx on public.ne_plus_contacter (lower(domaine)) where domaine is not null;
alter table public.ne_plus_contacter enable row level security;
drop policy if exists ne_plus_contacter_agence on public.ne_plus_contacter;
create policy ne_plus_contacter_agence on public.ne_plus_contacter for all using (public.is_agency()) with check (public.is_agency());
revoke all on public.ne_plus_contacter from anon;

create index if not exists email_activity_sortants_idx on public.email_activity (created_at desc) where direction = 'out';

-- Connecteur Claude (2026-10-19, sql/2026-10-19-connecteur-claude.sql) : TTP Suite branché
-- sur le compte Claude (ordinateur et téléphone). Connexion OAuth 2.1 (PKCE) avec le compte
-- TTP Suite, jetons courts et révocables, journal de chaque outil utilisé. Fonction : ttp-mcp.
--   mcp_clients : applications enregistrées (Claude s'enregistre tout seul)
--   mcp_grants  : une connexion = un accès accordé par un compte (révocable dans Paramètres)
--   mcp_codes   : codes d'autorisation (10 min, usage unique)
--   mcp_tokens  : jetons d'accès (1 h) et de renouvellement (60 j), stockés hachés
--   mcp_log     : ce que Claude a consulté ou fait, par qui, quand
-- Seule la fonction (clé serveur) lit et écrit les clients, les codes et les jetons. Chaque
-- compte voit ses connexions et son journal, et peut couper une connexion (revoked_at).
-- Tables dans l'ordre des clés étrangères. Doit rester avant la section securite-alfred
-- plus bas, qui lit mcp_grants.
-- ═════════════════════════════════════════════════
create table if not exists public.mcp_clients (
  client_id     text primary key,
  client_name   text,
  redirect_uris text[] not null,
  secret_hash   text,            -- null = client public (PKCE seul)
  created_at    timestamptz not null default now()
);
-- Empreinte salée de l'adresse IP, jamais l'adresse : 20 enregistrements par heure et par adresse
-- (sql/2026-11-28-comptes-connexions-claude.sql).
alter table public.mcp_clients add column if not exists ip_hash text;
create index if not exists mcp_clients_ip_hash_idx on public.mcp_clients (ip_hash, created_at);
alter table public.mcp_clients enable row level security;
revoke all on public.mcp_clients from anon, authenticated;

create table if not exists public.mcp_grants (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users(id) on delete cascade,
  client_id    text references public.mcp_clients(client_id) on delete set null,
  client_name  text,
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at   timestamptz,
  agent        boolean not null default false
);
-- agent : connexion d'un agent autonome, Alfred (sql/2026-11-27-securite-alfred.sql) ;
-- son commentaire est posé dans la section de ce script, plus bas.
alter table public.mcp_grants add column if not exists agent boolean not null default false;
-- valideur : le seul compte dont la validation compte pour cette connexion (sql/2026-11-27-verrou-connexions.sql).
alter table public.mcp_grants add column if not exists valideur uuid;
comment on column public.mcp_grants.valideur is 'Seul compte dont la validation (page Agents) compte pour cette connexion d''agent ; null = tout fondateur (ttp-mcp/verrou.ts)';
create index if not exists mcp_grants_user_idx on public.mcp_grants (user_id, created_at desc);
alter table public.mcp_grants enable row level security;
revoke all on public.mcp_grants from anon;
-- Un compte lit ses connexions et ne peut écrire que revoked_at (couper une connexion).
-- La reprise du droit update sur la table doit précéder le droit sur la colonne.
revoke insert, update, delete on public.mcp_grants from authenticated;
grant select on public.mcp_grants to authenticated;
grant update (revoked_at) on public.mcp_grants to authenticated;
drop policy if exists mcp_grants_own_read on public.mcp_grants;
create policy mcp_grants_own_read on public.mcp_grants for select to authenticated
  using (user_id = auth.uid());
drop policy if exists mcp_grants_own_revoke on public.mcp_grants;
-- Une connexion coupée le reste (sql/2026-11-27-verrou-connexions.sql).
create policy mcp_grants_own_revoke on public.mcp_grants for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and revoked_at is not null);

create table if not exists public.mcp_codes (
  code_hash      text primary key,
  grant_id       uuid not null references public.mcp_grants(id) on delete cascade,
  client_id      text not null references public.mcp_clients(client_id) on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null,
  expires_at     timestamptz not null,
  used_at        timestamptz
);
alter table public.mcp_codes enable row level security;
revoke all on public.mcp_codes from anon, authenticated;

create table if not exists public.mcp_tokens (
  token_hash text primary key,
  kind       text not null check (kind in ('access', 'refresh')),
  grant_id   uuid not null references public.mcp_grants(id) on delete cascade,
  client_id  text not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists mcp_tokens_grant_idx on public.mcp_tokens (grant_id);
alter table public.mcp_tokens enable row level security;
revoke all on public.mcp_tokens from anon, authenticated;

create table if not exists public.mcp_log (
  id       bigserial primary key,
  user_id  uuid references auth.users(id) on delete cascade,
  grant_id uuid references public.mcp_grants(id) on delete set null,
  tool     text not null,
  summary  text,
  ok       boolean not null default true,
  at       timestamptz not null default now(),
  error    text
);
-- error : raison d'un appel raté, et index des échecs récents (sql/2026-11-24-mcp-log-erreur.sql).
alter table public.mcp_log add column if not exists error text;
comment on column public.mcp_log.error is 'Raison d''un appel raté (message renvoyé à Claude), null si réussi';
create index if not exists mcp_log_user_idx on public.mcp_log (user_id, at desc);
create index if not exists mcp_log_echecs_idx on public.mcp_log (at desc) where not ok;
-- Recherches par outil et par connexion (sql/2027-01-02-journal-appels-rapide.sql).
create index if not exists mcp_log_outil_idx on public.mcp_log (tool, at desc);
create index if not exists mcp_log_connexion_idx on public.mcp_log (grant_id, at desc);
alter table public.mcp_log enable row level security;
revoke all on public.mcp_log from anon;
-- Un compte lit son propre journal ; seule la fonction écrit.
revoke insert, update, delete on public.mcp_log from authenticated;
grant select on public.mcp_log to authenticated;
drop policy if exists mcp_log_own_read on public.mcp_log;
create policy mcp_log_own_read on public.mcp_log for select to authenticated
  using (user_id = auth.uid());

-- Droits en trop retirés sur le journal et les connexions (sql/2026-11-27-verrou-connexions.sql).
do $$
declare t text;
begin
  foreach t in array array['public.mcp_log', 'public.mcp_grants'] loop
    if to_regclass(t) is not null then
      execute format('revoke truncate, trigger, references on %s from authenticated, anon, public', t);
      -- Postgres 17 et plus : MAINTAIN (VACUUM, REINDEX, LOCK…) n'a rien à faire là non plus.
      if current_setting('server_version_num')::int >= 170000 then
        execute format('revoke maintain on %s from authenticated, anon, public', t);
      end if;
    end if;
  end loop;
end $$;

-- Paramètres › Connexions Claude (fondateurs, sql/2026-11-27-verrou-connexions.sql) : toutes les
-- connexions de l'agence, avec leur compte et les appels des 7 derniers jours. Jamais les jetons.
create or replace function public.connexions_claude()
returns table (
  id uuid, nom text, compte uuid, compte_nom text, cree_le timestamptz, dernier_usage timestamptz,
  coupee_le timestamptz, agent boolean, valideur uuid, appels_7j bigint
)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_founder() then
    raise exception 'Réservé aux fondateurs' using errcode = '42501';
  end if;
  return query
    select g.id, coalesce(nullif(btrim(g.client_name), ''), 'Claude'), g.user_id, p.display_name, g.created_at, g.last_used_at,
           g.revoked_at, g.agent, g.valideur, coalesce(c.n, 0)::bigint
      from public.mcp_grants g
      left join public.profiles p on p.user_id = g.user_id
      left join (
        select l.grant_id, count(*) as n
          from public.mcp_log l
         where l.at > now() - interval '7 days'
         group by l.grant_id
      ) c on c.grant_id = g.id
     order by g.revoked_at is not null, g.last_used_at desc nulls last, g.created_at desc;
end $$;

-- Un réglage d'un fondateur sur une connexion : {"agent": true|false}, {"valideur": "<uuid>"|null}
-- ou {"couper": true}. Le valideur doit être un compte fondateur. Noté dans le journal des agents.
create or replace function public.connexion_claude_regler(p_id uuid, p_reglage jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = public, pg_temp as $$
declare
  g public.mcp_grants%rowtype;
  v_valideur uuid;
  v_fait text[] := '{}';
  v_qui text;
  v_compte text;
begin
  if not public.is_founder() then
    raise exception 'Réservé aux fondateurs' using errcode = '42501';
  end if;
  if p_reglage is null or jsonb_typeof(p_reglage) <> 'object' then
    raise exception 'Réglage illisible' using errcode = '22023';
  end if;
  select * into g from public.mcp_grants where id = p_id for update;
  if not found then
    raise exception 'Connexion introuvable' using errcode = 'P0002';
  end if;
  if g.revoked_at is not null then
    raise exception 'Connexion déjà coupée' using errcode = '22023';
  end if;

  if p_reglage ? 'agent' then
    if jsonb_typeof(p_reglage -> 'agent') <> 'boolean' then
      raise exception 'Case agent illisible' using errcode = '22023';
    end if;
    if (p_reglage ->> 'agent')::boolean is distinct from g.agent then
      update public.mcp_grants set agent = (p_reglage ->> 'agent')::boolean where id = p_id;
      v_fait := v_fait || case when (p_reglage ->> 'agent')::boolean then 'agent autonome coché' else 'agent autonome décoché' end;
    end if;
  end if;

  if p_reglage ? 'valideur' then
    if jsonb_typeof(p_reglage -> 'valideur') = 'null' then
      v_valideur := null;
    elsif jsonb_typeof(p_reglage -> 'valideur') = 'string'
      and (p_reglage ->> 'valideur') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      v_valideur := (p_reglage ->> 'valideur')::uuid;
      if not exists (select 1 from public.profiles p
                      where p.user_id = v_valideur and p.role = 'agency' and coalesce(p.agency_role, 'member') = 'founder') then
        raise exception 'Le valideur doit être un compte fondateur' using errcode = '22023';
      end if;
    else
      raise exception 'Valideur illisible' using errcode = '22023';
    end if;
    if v_valideur is distinct from g.valideur then
      update public.mcp_grants set valideur = v_valideur where id = p_id;
      v_fait := v_fait || ('validation : ' || coalesce(
        (select coalesce(nullif(btrim(p.display_name), ''), 'compte sans nom') from public.profiles p where p.user_id = v_valideur),
        'tout fondateur'));
    end if;
  end if;

  if p_reglage ? 'couper' then
    if jsonb_typeof(p_reglage -> 'couper') <> 'boolean' then
      raise exception 'Coupure illisible' using errcode = '22023';
    end if;
    if (p_reglage ->> 'couper')::boolean then
      update public.mcp_grants set revoked_at = now() where id = p_id and revoked_at is null;
      -- Ses jetons aussi (une écriture seule : les jetons ne sont jamais lus ici).
      update public.mcp_tokens set revoked_at = now() where grant_id = p_id and revoked_at is null;
      v_fait := v_fait || 'connexion coupée'::text;
    end if;
  end if;

  if cardinality(v_fait) > 0 then
    select coalesce(nullif(btrim(p.display_name), ''), 'Un fondateur') into v_qui from public.profiles p where p.user_id = auth.uid();
    select coalesce(nullif(btrim(p.display_name), ''), 'compte sans nom') into v_compte from public.profiles p where p.user_id = g.user_id;
    begin
      insert into agent.journal (action, detail)
      values ('connexion_reglee', left(format('%s : connexion « %s » de %s, %s',
        coalesce(v_qui, 'Un fondateur'), coalesce(nullif(btrim(g.client_name), ''), 'Claude'), coalesce(v_compte, 'compte inconnu'),
        array_to_string(v_fait, ', ')), 300));
    exception when others then
      null; -- le journal ne bloque jamais le réglage
    end;
  end if;

  select * into g from public.mcp_grants where id = p_id;
  return jsonb_build_object('id', g.id, 'agent', g.agent, 'valideur', g.valideur, 'coupee_le', g.revoked_at, 'fait', to_jsonb(v_fait));
end $$;
revoke all on function public.connexions_claude() from public, anon;
revoke all on function public.connexion_claude_regler(uuid, jsonb) from public, anon;
grant execute on function public.connexions_claude() to authenticated;
grant execute on function public.connexion_claude_regler(uuid, jsonb) to authenticated;

-- Tout réglage d'une connexion Claude est noté dans agent.journal, d'où qu'il vienne
-- (sql/2026-11-28-verrou-agents.sql).
create or replace function public.mcp_grants_journal() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_qui text;
begin
  if new.agent is distinct from old.agent or new.valideur is distinct from old.valideur
     or new.revoked_at is distinct from old.revoked_at then
    begin
      select coalesce(nullif(btrim(p.display_name), ''), 'compte sans nom') into v_qui
        from public.profiles p where p.user_id = auth.uid();
      insert into agent.journal (action, detail)
      values ('connexion_modifiee', left(format('connexion %s (%s) : agent %s → %s, valideur %s → %s%s, par %s',
        left(old.id::text, 8), coalesce(nullif(btrim(old.client_name), ''), 'Claude'),
        old.agent, new.agent,
        coalesce(left(old.valideur::text, 8), 'aucun'), coalesce(left(new.valideur::text, 8), 'aucun'),
        case when new.revoked_at is distinct from old.revoked_at
             then case when new.revoked_at is null then ', rallumée' else ', coupée' end else '' end,
        coalesce(v_qui, case when auth.uid() is null then coalesce(nullif(auth.role(), ''), session_user::text) else 'compte inconnu' end)), 300));
    exception when others then
      null; -- le journal ne bloque jamais le réglage
    end;
  end if;
  return new;
end $$;
drop trigger if exists mcp_grants_journal on public.mcp_grants;
create trigger mcp_grants_journal after update on public.mcp_grants
  for each row execute function public.mcp_grants_journal();
revoke execute on function public.mcp_grants_journal() from public, anon, authenticated;

-- Un nouveau mot de passe, ou un lien de récupération utilisé, coupe les connexions Claude du
-- compte (sql/2026-11-28-comptes-connexions-claude.sql).
create or replace function public.couper_connexions_claude()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password
     or (coalesce(old.recovery_token, '') <> '' and coalesce(new.recovery_token, '') = '') then
    update public.mcp_grants
       set revoked_at = now()
     where user_id = new.id
       and revoked_at is null;
  end if;
  return new;
end;
$$;

revoke execute on function public.couper_connexions_claude() from public, anon, authenticated;

drop trigger if exists couper_connexions_claude on auth.users;
create trigger couper_connexions_claude
  after update of encrypted_password, recovery_token on auth.users
  for each row
  execute function public.couper_connexions_claude();

-- Factures : garde-fous en base (audit du 1er novembre, sql/2026-11-01-factures-garde-fous.sql).
-- 1) Une facture émise (tout sauf « brouillon ») ne se supprime pas, même hors de l'app :
--    elle s'annule (statut « annulee ») et garde son numéro, sans trou dans la numérotation.
-- 2) Date de paiement paid_at (colonne créée en section 1, avec le numéro unique
--    invoices_ref_unique) : remplie toute seule au passage en « payee », vidée quand la
--    facture quitte « payee ». Sert à « Encaissé ce mois », au rapprochement bancaire (Qonto)
--    et à « Ce qu'on te doit » dans l'espace créateur.
create or replace function public.invoices_no_delete()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(old.status, '') <> 'brouillon' then
    raise exception 'Facture % émise : elle ne se supprime pas, elle s''annule (statut Annulée).', old.ref
      using errcode = '42501';
  end if;
  return old;
end $$;
drop trigger if exists invoices_no_delete on public.invoices;
create trigger invoices_no_delete before delete on public.invoices
  for each row execute function public.invoices_no_delete();

create or replace function public.invoices_paid_at()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status = 'payee' and (tg_op = 'INSERT' or old.status is distinct from 'payee') then
    new.paid_at := coalesce(new.paid_at, now());
  elsif new.status <> 'payee' then
    new.paid_at := null;
  end if;
  return new;
end $$;
drop trigger if exists invoices_paid_at on public.invoices;
create trigger invoices_paid_at before insert or update of status, paid_at on public.invoices
  for each row execute function public.invoices_paid_at();

-- Factures : numéro donné à l'ÉMISSION, suite sans trou (sql/2026-12-01-factures-numero-a-lemission.sql).
-- Un brouillon n'a pas de numéro ; au passage en attente / payée / en retard, la base donne le
-- numéro suivant de l'année (heure de Paris, « AAAA-NNN », AAAA-001 au 1er janvier), sous
-- verrou ; une facture émise garde son numéro et ne redevient jamais un brouillon ; une
-- facture insérée déjà numérotée et pas en brouillon (restauration) garde le sien. Règles
-- partagées avec l'app et Alfred : supabase/functions/_shared/factureNumero.ts. Le rattrapage
-- du script daté (numéros libérés par les anciens brouillons) n'est pas repris ici.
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

-- Avoirs (sql/2026-12-16-factures-avoirs.sql) : une facture émise et pas payée s'annule par un
-- avoir numéroté « AV-AAAA-NNN », suite à part sans trou. Fondateurs seulement.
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
-- La règle « jamais pour un freelance » est posée plus bas, avec celle des autres tables.
drop policy if exists avoirs_fondateurs on public.avoirs;
create policy avoirs_fondateurs on public.avoirs for select to authenticated using (public.is_founder());

alter table public.avoirs add column if not exists pdf_path text; -- son PDF (sql/2026-12-30-factures-figees.sql)

-- Un avoir émis ne se modifie pas et ne se supprime pas.
create or replace function public.avoirs_fige()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  -- Seule écriture permise : le chemin du PDF, une fois.
  if tg_op = 'UPDATE' and old.pdf_path is null and (to_jsonb(new) - 'pdf_path') = (to_jsonb(old) - 'pdf_path') then
    return new;
  end if;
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

-- Une facture émise ne change plus, et son PDF est gardé (sql/2026-12-30-factures-figees.sql). À
-- l'émission, la base garde une copie de tout ce que la facture imprime ; la corriger, c'est un avoir
-- puis une nouvelle facture. Le statut, la date de paiement et la collab restent libres, et un numéro
-- faux se change (facture_changer_numero). Le rattrapage du script daté n'est pas repris ici.

-- 1) La copie ------------------------------------------------------------------
create table if not exists public.factures_figees (
  invoice_id uuid primary key references public.invoices(id) on delete restrict,
  ref text not null,
  contenu jsonb not null,          -- { issuer, bank, details, brand, creator, creatorLegal } (src/lib/factureHtml.ts)
  figee_at timestamptz not null default now(),
  pdf_path text,                   -- bucket documents, dossier factures/
  pdf_at timestamptz,
  anciens jsonb not null default '[]'::jsonb   -- numéros corrigés : [{ ref, pdf_path, le, par }]
);
alter table public.factures_figees enable row level security;
revoke all on public.factures_figees from anon, authenticated;
grant select on public.factures_figees to authenticated;
grant all on public.factures_figees to service_role;
-- La règle « jamais pour un freelance » est posée plus bas, avec celle des autres tables.
drop policy if exists factures_figees_fondateurs on public.factures_figees;
create policy factures_figees_fondateurs on public.factures_figees for select to authenticated using (public.is_founder());

create or replace function public.factures_figees_garde()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  -- Deux écritures permises : le chemin du PDF, une fois ; le numéro, par facture_changer_numero.
  if tg_op = 'UPDATE' and old.pdf_path is null
     and (new.invoice_id, new.ref, new.contenu, new.figee_at, new.anciens) is not distinct from (old.invoice_id, old.ref, old.contenu, old.figee_at, old.anciens) then
    return new;
  end if;
  if tg_op = 'UPDATE' and coalesce(current_setting('ttp.facture_numero', true), '') = old.invoice_id::text
     and (new.invoice_id, new.contenu, new.figee_at) is not distinct from (old.invoice_id, old.contenu, old.figee_at) then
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
  -- Le numéro seul, par facture_changer_numero.
  if coalesce(current_setting('ttp.facture_numero', true), '') = old.id::text
     and (new.party, new.creator, new.date, new.amount) is not distinct from (old.party, old.creator, old.date, old.amount) then
    return new;
  end if;
  raise exception 'Facture % émise : son contenu ne change plus. Pour la corriger, fais un avoir et une nouvelle facture.', old.ref using errcode = '42501';
end $$;
revoke execute on function public.invoices_figee() from public, anon, authenticated;
drop trigger if exists invoices_figee on public.invoices;
create trigger invoices_figee before update of party, creator, date, ref, amount on public.invoices
  for each row execute function public.invoices_figee();

-- 4) Le PDF gardé ----------------------------------------------------------------

-- p_id : une facture figée ou un avoir. Le fichier doit déjà être dans le stockage. Rend le chemin
-- retenu : le premier déposé, jamais remplacé. Le chemin d'une facture porte son numéro : un PDF
-- fabriqué juste avant une correction de numéro n'est pas retenu.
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
  update public.factures_figees set pdf_path = p_path, pdf_at = now()
   where invoice_id = p_id and pdf_path is null and position('-' || regexp_replace(lower(ref), '[^a-z0-9]+', '-', 'g') || '-' in p_path) > 0;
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

-- 6) Corriger un numéro --------------------------------------------------------------
-- « Changer le numéro » de Facturation : le numéro seul, jamais le contenu. Refusé s'il est déjà pris,
-- ou si un avoir cite la facture. L'ancien numéro et son PDF restent notés (anciens) ; le nouveau PDF
-- est refait par l'app. Même verrou que l'émission : deux postes ne prennent jamais le même.
create or replace function public.facture_changer_numero(p_invoice uuid, p_ref text)
returns text language plpgsql security definer set search_path = public, pg_temp as $$
declare
  f public.invoices;
  nouveau text := btrim(coalesce(p_ref, ''));
  prise text;
begin
  if not public.is_founder() then
    raise exception 'Réservé aux fondateurs.' using errcode = '42501';
  end if;
  if nouveau !~ '^20\d{2}-\d{3,6}$' or nouveau ~ '-0+$' then
    raise exception 'Le numéro s''écrit comme 2026-014.' using errcode = '22023';
  end if;
  select * into f from public.invoices where id = p_invoice for update;
  if not found then raise exception 'Facture introuvable.' using errcode = 'P0002'; end if;
  if coalesce(btrim(f.ref), '') = '' or coalesce(f.status, 'brouillon') = 'brouillon' then
    raise exception 'Facture pas encore émise.' using errcode = '22023';
  end if;
  if btrim(f.ref) = nouveau then return nouveau; end if;
  if exists (select 1 from public.avoirs a where a.invoice_id = p_invoice) then
    raise exception 'La facture % a un avoir qui la cite : son numéro ne change plus.', f.ref using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtext('public.invoices.ref'));
  select coalesce(nullif(btrim(i.party), ''), 'une autre facture') into prise
    from public.invoices i where btrim(i.ref) = nouveau and i.id <> p_invoice limit 1;
  if found then
    raise exception 'Le % est déjà pris : %.', nouveau, prise using errcode = '23505';
  end if;
  -- Pas encore copiée : elle l'est d'abord avec l'ancien numéro, pour qu'il reste noté.
  if public.facture_contenu(p_invoice) is not null then perform public.facture_figer(p_invoice); end if;
  perform set_config('ttp.facture_numero', p_invoice::text, true);
  update public.invoices set ref = nouveau where id = p_invoice;
  update public.factures_figees g
     set ref = nouveau, pdf_path = null, pdf_at = null,
         anciens = g.anciens || jsonb_build_array(jsonb_build_object('ref', g.ref, 'pdf_path', g.pdf_path, 'le', now(), 'par', auth.uid()))
   where g.invoice_id = p_invoice;
  perform set_config('ttp.facture_numero', '', true);
  return nouveau;
end $$;
revoke execute on function public.facture_changer_numero(uuid, text) from public, anon;
grant execute on function public.facture_changer_numero(uuid, text) to authenticated;

-- Tâches internes privées (24/11) : un rendez-vous recopié d'une tâche (« Tâche : … ») est
-- TOUJOURS interne, d'où qu'il vienne : Planning de l'app, Google Agenda ou connecteur
-- (sql/2026-11-24-rdv-taches-internes-auto.sql). La colonne events.interne est créée en
-- section 1 ; les règles events_read et events_write (section 5), todos_read et
-- activity_events_read complètent la protection. Le rattrapage des rendez-vous existants
-- du script daté (données) n'est pas repris ici.
create or replace function public.events_interne_auto() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(new.title, '') ~* '^\s*t[âa]che\s*:' then new.interne := true; end if;
  return new;
end $$;
drop trigger if exists events_interne_auto on public.events;
create trigger events_interne_auto before insert or update of title, interne on public.events
  for each row execute function public.events_interne_auto();

-- ════════════════════════════════════════════════════════════════════════════
-- Alfred relié à l'app (2026-11-18, sql/2026-11-18-alfred-relie-a-l-app.sql) : les
-- nouvelles de l'app pour Alfred. Une tâche cochée par un créateur ou par Gianni, une pièce
-- déposée sur une tâche, une facture payée, un mail validé dans la page Agents ou une action
-- de Gianni ajoute une ligne dans agent.evenements, qu'Alfred reçoit dans la minute
-- (fonction alfred-pont). Marc, Claude et les automatismes ne réveillent pas Alfred
-- (agent.est_marc). Une erreur chez Alfred ne bloque JAMAIS la modification faite dans l'app.
-- Les tables agent.evenements (avec sa règle evenements_fondateurs et ses droits) et
-- agent.demandes, les colonnes de agent.agents et le statut « valide » de agent.actions sont
-- posés plus haut, dans le module « AGENT · fiches des agents et liaison Alfred ». Les
-- fonctions et déclencheurs viennent ici, après ce qu'ils lisent (public.profiles.display_name,
-- public.agency_activity). La tâche planifiée agent-watchdog du script daté n'est jamais
-- reprise (pas de cron dans ce fichier).
-- Droits : les fonctions de déclencheur ci-dessous sont fermées à anon, aux comptes connectés
-- et à public, comme en production, par un retrait explicite juste après le dernier
-- déclencheur et par les boucles de sécurité qui suivent
-- (sql/2026-11-25-securite-fonctions-anon.sql et sql/2026-11-27-securite-lot2.sql).
-- agent.qui_agit() reste appelable par tous, comme en production.
-- ════════════════════════════════════════════════════════════════════════════

-- Qui agit (prénom affiché), d'après la session ; null pour le serveur.
create or replace function agent.qui_agit() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim(p.display_name), ''), nullif(trim(p.creator_name), ''), p.role)
    from public.profiles p where p.user_id = auth.uid() limit 1;
$$;

-- Marc, Claude et les automatismes ne réveillent pas Alfred (il le sait déjà).
-- search_path : celui posé par sql/2026-11-27-securite-lot2.sql. « Muse · Marc » : ce que fait un
-- second agent, Alfred le lit à son passage suivant, sans être réveillé (sql/2026-12-30-second-agent.sql).
create or replace function agent.est_marc(nom text) returns boolean
language sql immutable set search_path = public, pg_temp as $$
  select coalesce(nom, '') ~* '^(marc|claude|automatique|alfred)|^[a-z0-9 .-]+ · ' ;
$$;

-- Nombre de pièces d'une tâche (0 si le champ n'est pas une liste).
-- search_path : celui posé par sql/2026-11-27-securite-lot2.sql.
create or replace function agent.nb_pieces(j jsonb) returns integer
language sql immutable set search_path = public, pg_temp as $$
  select case when jsonb_typeof(j) = 'array' then jsonb_array_length(j) else 0 end;
$$;

-- Corps identique à la production (commentaires sortis du corps) : d'abord une tâche cochée
-- par un créateur ou par Gianni (« Fait par », sinon le compte connecté), puis une pièce
-- déposée sur une tâche (preview, capture, facture du créateur). En cas d'erreur, la tâche
-- s'enregistre quand même (« exception when others then return new »).
create or replace function agent.nouvelle_tache() returns trigger
language plpgsql security definer set search_path = public, agent as $$
declare v_qui text := coalesce(new.done_by, agent.qui_agit());
begin
  if new.done and not coalesce(old.done, false) and not agent.est_marc(v_qui) then
    insert into agent.evenements (type, cible, detail, lien, auteur)
    values ('tache_cochee', coalesce(new.creator, new.creators::text), new.text, '/?open=view&view=todo&item=' || new.id, v_qui);
  end if;
  if agent.nb_pieces(new.attachments) > agent.nb_pieces(old.attachments)
     and not agent.est_marc(agent.qui_agit()) then
    insert into agent.evenements (type, cible, detail, lien, auteur)
    values ('piece_deposee', coalesce(new.creator, new.creators::text), new.text, '/?open=view&view=todo&item=' || new.id, agent.qui_agit());
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alfred_nouvelle_tache on public.todos;
create trigger alfred_nouvelle_tache after update on public.todos
  for each row execute function agent.nouvelle_tache();

-- Une facture passée « payee » (alfred_nouvelle_facture). En cas d'erreur, la facture
-- s'enregistre quand même.
create or replace function agent.nouvelle_facture() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.status = 'payee' and coalesce(old.status, '') <> 'payee' then
    insert into agent.evenements (type, cible, detail, lien, auteur)
    values ('facture_payee', new.creator, new.ref || ' · ' || new.party || ' · ' || new.amount, '/?open=view&view=facturation', agent.qui_agit());
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alfred_nouvelle_facture on public.invoices;
create trigger alfred_nouvelle_facture after update on public.invoices
  for each row execute function agent.nouvelle_facture();

-- Un mail ou un message validé dans la page Agents (bouton « Valider », statut « valide ») :
-- Alfred est prévenu dans la minute qu'il doit l'envoyer (alfred_action_validee).
create or replace function agent.action_validee() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.statut = 'valide' and coalesce(old.statut, '') <> 'valide' then
    insert into agent.evenements (type, cible, detail, lien, auteur)
    values ('valide_dans_app', new.cible, coalesce(new.contexte, '') || ' [action ' || new.id || ']', '/?open=view&view=agent', agent.qui_agit());
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alfred_action_validee on agent.actions;
create trigger alfred_action_validee after update on agent.actions
  for each row execute function agent.action_validee();

-- (Remplacée en fin de fichier par la version du lot 3 : les gestes de Marc entrent aussi, discrets.)
-- Ce que fait Gianni (ou un autre membre de l'équipe, hors Marc) dans l'app, noté dans
-- agency_activity (alfred_action_equipe).
create or replace function agent.action_equipe() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if not agent.est_marc(new.actor_name) then
    insert into agent.evenements (type, cible, detail, auteur)
    values ('action_equipe', new.entity, coalesce(new.verb, '') || ' · ' || coalesce(new.label, ''), new.actor_name);
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alfred_action_equipe on public.agency_activity;
create trigger alfred_action_equipe after insert on public.agency_activity
  for each row execute function agent.action_equipe();

-- L'auteur d'une demande à Alfred vient de la session, jamais de ce que le navigateur envoie
-- (alfred_demande_auteur). Sans « exception when others » : une erreur ici refuse la demande
-- au lieu de laisser le navigateur choisir l'auteur.
create or replace function agent.demande_auteur() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  -- Une demande déposée par le serveur (raccourci Siri de Marc, fonction alfred-raccourci) garde
  -- l'auteur qu'il a écrit (sql/2026-12-02-alfred-siri.sql).
  if coalesce(auth.role(), '') = 'service_role' and nullif(trim(new.auteur), '') is not null then
    new.auteur_id := null;
    return new;
  end if;
  new.auteur := agent.qui_agit();
  new.auteur_id := auth.uid();
  return new;
end $$;
drop trigger if exists alfred_demande_auteur on agent.demandes;
create trigger alfred_demande_auteur before insert on agent.demandes
  for each row execute function agent.demande_auteur();

-- Droits comme en production (sql/2026-11-25-securite-fonctions-anon.sql et
-- sql/2026-11-27-securite-lot2.sql) : les cinq fonctions de déclencheur d'Alfred ne sont
-- exécutables que par leur propriétaire. Les boucles qui suivent le font aussi ; ce retrait
-- explicite tient même si l'ordre des blocs change.
revoke execute on function agent.nouvelle_tache(), agent.nouvelle_facture(), agent.action_validee(),
  agent.action_equipe(), agent.demande_auteur() from public, anon, authenticated;

-- Sécurité (sql/2026-11-25-securite-fonctions-anon.sql) : les fonctions de déclencheur
-- SECURITY DEFINER ne sont pas appelables par anon (un déclencheur ne vérifie pas ce droit).
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prosecdef and n.nspname in ('public', 'agent')
      and pg_get_function_result(p.oid) = 'trigger'
      and has_function_privilege('anon', p.oid, 'execute')
  loop
    execute format('revoke execute on function %s from anon, public', f.sig);
  end loop;
end $$;

-- Sécurité (sql/2026-11-27-securite-lot2.sql) : search_path fixé pour les fonctions
-- signalées par le contrôle de Supabase, et fonctions de déclencheur SECURITY DEFINER
-- fermées aux comptes connectés aussi (un déclencheur ne vérifie pas ce droit).
do $$
declare f text;
begin
  foreach f in array array[
    'public.invoices_no_delete()',
    'public.invoices_paid_at()',
    'public.brief_status_for_step(integer)',
    'public.collab_step_for_brief(text)',
    'public.touch_updated_at()',
    'public.touch_updated_at_simple()',
    'public.events_guard_delete()',
    'public.collabs_touch()',
    'public.activity_last_line(text)',
    'public.activity_new_subtask(jsonb, jsonb)',
    'agent.touch_maj()',
    'agent.est_marc(text)',
    'agent.nb_pieces(jsonb)'
  ] loop
    -- Certaines viennent d'autres scripts de sql/ : seulement celles qui existent.
    if to_regprocedure(f) is not null then
      execute format('alter function %s set search_path = public, pg_temp', f);
    end if;
  end loop;
end $$;
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where p.prosecdef and n.nspname in ('public', 'agent')
      and pg_get_function_result(p.oid) = 'trigger'
      and (has_function_privilege('authenticated', p.oid, 'execute')
           or has_function_privilege('anon', p.oid, 'execute'))
  loop
    execute format('revoke execute on function %s from anon, authenticated, public', f.sig);
  end loop;
end $$;

-- Sécurité (sql/2026-11-27-securite-alfred.sql) : validation dans l'app pour les agents
-- autonomes du connecteur Claude (mcp_grants.agent, agent.actions.valide_par / valide_le /
-- outil posés par la base, envoi_file.valide_le). Voir ttp-mcp/verrou.ts.
-- 1. Connexion d'agent --------------------------------------------------------
do $$
begin
  if to_regclass('public.mcp_grants') is not null then
    alter table public.mcp_grants add column if not exists agent boolean not null default false;
    comment on column public.mcp_grants.agent is 'Connexion d''un agent autonome (Alfred) : envois et actions irréversibles validés dans l''app (ttp-mcp/verrou.ts)';
  end if;
end $$;

-- 2. Validations des propositions ---------------------------------------------
alter table agent.actions
  add column if not exists valide_par uuid,
  add column if not exists valide_le timestamptz,
  add column if not exists outil jsonb;
-- Qui a proposé : le compte et la connexion Claude, posés puis figés par la base
-- (sql/2026-11-27-verrou-connexions.sql ; version finale du déclencheur plus bas, validation Telegram).
alter table agent.actions
  add column if not exists cree_par uuid,
  add column if not exists grant_id uuid;
comment on column agent.actions.cree_par is 'Compte qui a déposé la proposition (connecteur : le compte du jeton ; app : la session)';
comment on column agent.actions.grant_id is 'Connexion du connecteur (mcp_grants.id) qui a déposé la proposition ; null si écrite depuis l''app';

create or replace function agent.action_validation() returns trigger
  language plpgsql set search_path = public, agent, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    -- Une proposition déposée « validée » d'office ne compte jamais comme validée.
    new.valide_par := null;
    new.valide_le := null;
    return new;
  end if;
  new.outil := old.outil;
  if new.statut = 'valide' and old.statut is distinct from 'valide' then
    new.valide_par := auth.uid();
    new.valide_le := now();
  else
    new.valide_par := old.valide_par;
    new.valide_le := old.valide_le;
  end if;
  return new;
end $$;
drop trigger if exists alfred_action_validation on agent.actions;
create trigger alfred_action_validation before insert or update on agent.actions
  for each row execute function agent.action_validation();

-- 3. File d'envoi ---------------------------------------------------------------
do $$
begin
  if to_regclass('public.envoi_file') is not null then
    alter table public.envoi_file add column if not exists valide_le timestamptz;
    -- La proposition validée et la connexion qui a programmé l'envoi, relues juste avant l'envoi
    -- (sql/2026-11-27-verrou-connexions.sql).
    alter table public.envoi_file add column if not exists proposition uuid;
    alter table public.envoi_file add column if not exists grant_id uuid;
    comment on column public.envoi_file.proposition is 'Proposition agent.actions validée d''un brouillon programmé par un agent, relue juste avant l''envoi';
    comment on column public.envoi_file.grant_id is 'Connexion du connecteur (mcp_grants.id) qui a programmé l''envoi, relue juste avant l''envoi : cochée « agent autonome » depuis, une ligne sans validation ne part pas ; valideur choisi depuis, seule sa validation compte';
  end if;
end $$;

-- 4. Leçons, journal et mémoire : qui écrit (sql/2026-11-28-verrou-agents.sql). Une leçon écrite
-- par le connecteur attend sa confirmation dans la page Agents, sauf si l'appel exact vient d'y
-- être validé (sql/2026-12-06-lecon-validee-dans-l-app.sql).
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'agent' and table_name = 'lecons' and column_name = 'confirmee') then
    -- Les leçons déjà là restent suivies (confirmées) ; les suivantes attendent leur confirmation.
    alter table agent.lecons add column confirmee boolean not null default true;
    alter table agent.lecons alter column confirmee set default false;
  end if;
end $$;
alter table agent.lecons
  add column if not exists cree_par uuid,
  add column if not exists grant_id uuid;
comment on column agent.lecons.confirmee is 'Leçon confirmée par un fondateur dans la page Agents (ou écrite par lui dans l''app) : seule une leçon confirmée est présentée « à respecter » aux agents (ttp-mcp, lire_agent)';
comment on column agent.lecons.grant_id is 'Connexion du connecteur (mcp_grants.id) qui a écrit la leçon ; null si écrite depuis l''app';
create or replace function agent.lecon_origine() returns trigger
language plpgsql set search_path = public, agent, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      -- Écrite dans l'app (la RLS la réserve aux fondateurs) : confirmée d'office.
      new.cree_par := auth.uid();
      new.grant_id := null;
      new.confirmee := true;
    else
      -- Écrite par le serveur (connecteur) : à confirmer dans la page Agents, sauf si l'appel
      -- exact vient d'être validé dans la page Agents (proposition consommée par le verrou).
      new.confirmee := coalesce(new.confirmee, false) and new.grant_id is not null and exists (
        select 1 from agent.actions a
        where a.grant_id = new.grant_id
          and a.statut = 'envoye'
          and a.valide_par is not null
          and a.traite_le > now() - interval '10 minutes'
          and a.outil ->> 'nom' = 'noter_lecon'
          and (
            new.lecon = btrim(a.outil -> 'arguments' ->> 'lecon', E' \t\r\n')
            or (length(new.lecon) >= 990 and starts_with(btrim(a.outil -> 'arguments' ->> 'lecon', E' \t\r\n'), new.lecon))
          )
      );
    end if;
    return new;
  end if;
  new.cree_par := old.cree_par;
  new.grant_id := old.grant_id;
  -- Seule une session (un fondateur dans la page Agents) change la confirmation.
  if auth.uid() is null then
    new.confirmee := old.confirmee;
  end if;
  return new;
end $$;
drop trigger if exists alfred_lecon_origine on agent.lecons;
create trigger alfred_lecon_origine before insert or update on agent.lecons
  for each row execute function agent.lecon_origine();
revoke execute on function agent.lecon_origine() from public, anon, authenticated;
alter table agent.journal add column if not exists grant_id uuid;
alter table agent.memoire_createurs add column if not exists grant_id uuid;
comment on column agent.journal.grant_id is 'Connexion du connecteur (mcp_grants.id) qui a écrit l''entrée ; null si écrite depuis l''app ou par la base';
comment on column agent.memoire_createurs.grant_id is 'Connexion du connecteur (mcp_grants.id) qui a écrit la note ; null si écrite depuis l''app';

-- ════════════════════════════════════════════════════════════════════════════
-- Notes (repliée depuis la production le 27/11/2026). Aucun script daté : ni dans sql/,
-- ni dans migrations/, et aucun code de ce dépôt ne s'en sert. La table a été créée à la
-- main pour un outil extérieur au dépôt (sans doute un coffre de notes), qui y écrit avec
-- la clé serveur : une note par chemin (path), avec titre, dossier, contenu et date de
-- mise à jour. Aucune règle d'écriture.
-- Lecture : le seul compte de Marc, désigné par son adresse dans la règle (« lecture
-- agence », nom gardé tel qu'en production).
-- Droits de table : ceux que Supabase donne à toute nouvelle table de public (anon et
-- authenticated compris), comme en production. C'est la RLS qui protège la table : ne
-- jamais la créer sans la RLS et la règle qui suivent.
-- ════════════════════════════════════════════════════════════════════════════
create table if not exists public.notes (
  path       text primary key,
  title      text not null,
  folder     text default '',
  content    text not null,
  updated_at timestamptz default now()
);
alter table public.notes enable row level security;
drop policy if exists "lecture agence" on public.notes;
create policy "lecture agence" on public.notes for select to authenticated
  using ((auth.jwt() ->> 'email') = 'marcbouraoui@gmail.com');

-- ════════════════════════════════════════════════════════════════════════════
-- Noms canoniques (2026-11-29, sql/2026-11-29-noms-canoniques.sql, qui garde la reprise de
-- l'existant et le détail). Un nom de créateur écrit autrement que son compte (casse, accents,
-- espaces) est remis comme le compte à chaque écriture, pour que `creator = my_creator()` le
-- trouve. Rien ne change si plusieurs noms (comptes ou fiches) ont le même pli. Factures :
-- brouillons seulement (une facture émise garde le nom imprimé). Le déclencheur, nommé en
-- « zz_ », passe après les gardes et ne bloque jamais une écriture.
-- ════════════════════════════════════════════════════════════════════════════
-- 1) Pli d'un nom (miroir de foldName) -----------------------------------------------------
create or replace function public.pli_nom(p_nom text) returns text
  language sql immutable parallel safe set search_path = public, pg_temp as $$
  select btrim(regexp_replace(
           lower(translate(regexp_replace(normalize(coalesce(p_nom, ''), NFD), '[̀-ͯ]', '', 'g'), '’‘', '''''')),
           '[^a-z0-9'']+', ' ', 'g'));
$$;

-- 2) Nom canonique ---------------------------------------------------------------------------
create or replace function public.nom_createur_canonique(p_nom text) returns text
  language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  k text;
  noms text[];
begin
  if p_nom is null or btrim(p_nom) = '' then
    return p_nom;
  end if;
  -- Déjà le nom exact d'un compte : le cas courant, rien à faire.
  if exists (select 1 from public.profiles p where p.role = 'creator' and p.creator_name = p_nom) then
    return p_nom;
  end if;
  k := public.pli_nom(p_nom);
  if k = '' then
    return p_nom;
  end if;
  select array_agg(distinct x.n) into noms
    from (select p.creator_name as n from public.profiles p where p.role = 'creator' and p.creator_name is not null
          union
          select c.name from public.creators c where c.name is not null) x
   where public.pli_nom(x.n) = k;
  -- Un seul nom porte ce pli, et c'est un compte : c'est lui. Sinon (aucun, plusieurs, ou
  -- seulement une fiche sans compte) : le texte reçu.
  if cardinality(noms) = 1
     and exists (select 1 from public.profiles p where p.role = 'creator' and p.creator_name = noms[1]) then
    return noms[1];
  end if;
  return p_nom;
exception when others then
  return p_nom;
end $$;
revoke execute on function public.nom_createur_canonique(text) from public, anon, authenticated;

-- 3) Déclencheur -----------------------------------------------------------------------------
create or replace function public.creator_nom_canonique() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_creator text;
  v_creators text[];
begin
  begin
    -- Facture : seulement un brouillon (une facture émise garde son nom tel qu'imprimé).
    if tg_table_name = 'invoices' then
      if new.status is distinct from 'brouillon' then
        return new;
      end if;
    end if;
    v_creator := public.nom_createur_canonique(new.creator);
    if tg_table_name = 'todos' then
      v_creators := new.creators;
      if new.creators is not null then
        -- Chaque nom remis comme le compte, sans doublon, dans l'ordre (le 1er reste le
        -- créateur principal, comme todos_creators_sync).
        select coalesce(array_agg(y.n order by y.pos), '{}'::text[]) into v_creators
          from (select distinct on (x.n) x.n, x.pos
                  from (select public.nom_createur_canonique(u.n) as n, u.pos
                          from unnest(new.creators) with ordinality as u(n, pos)) x
                 order by x.n, x.pos) y;
      end if;
      new.creators := v_creators;
    end if;
    new.creator := v_creator;
  exception when others then
    null; -- jamais bloquant : la valeur reçue reste
  end;
  return new;
end $$;
revoke execute on function public.creator_nom_canonique() from public, anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['todos', 'ideas', 'briefs', 'collabs', 'invoices', 'collab_posts',
                           'contacts', 'gifting', 'messages', 'documents'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop trigger if exists zz_creator_nom_canonique on public.%I', t);
      execute format('create trigger zz_creator_nom_canonique before insert or update on public.%I '
                     'for each row execute function public.creator_nom_canonique()', t);
    end if;
  end loop;
end $$;


-- ============================================================================
-- Valider les envois d'Alfred depuis Telegram (sql/2026-11-29-validation-telegram.sql) :
-- le déclencheur de validation accepte, sans session, le compte posé par
-- agent.valider_par_telegram (rôle service seulement, l'agent du compte qui valide).
-- Remplace les versions plus haut de agent.action_validation et agent.action_validee.
-- ============================================================================
-- 1. Le déclencheur de validation : sans session, le compte posé par valider_par_telegram ----
create or replace function agent.action_validation() returns trigger
  language plpgsql set search_path = public, agent, pg_temp as $$
declare
  v_tg text;
begin
  if tg_op = 'INSERT' then
    -- Une proposition déposée « validée » d'office ne compte jamais comme validée.
    new.valide_par := null;
    new.valide_le := null;
    -- Écrite depuis l'app (session) : le compte connecté, jamais une connexion du connecteur.
    if auth.uid() is not null then
      new.cree_par := auth.uid();
      new.grant_id := null;
    end if;
    return new;
  end if;
  new.outil := old.outil;
  new.cree_par := old.cree_par;
  new.grant_id := old.grant_id;
  if new.statut = 'valide' and old.statut is distinct from 'valide' then
    v_tg := nullif(current_setting('agent.valideur_telegram', true), '');
    -- Une session (page Agents) l'emporte toujours ; sans session (rôle service), seulement le
    -- compte posé par agent.valider_par_telegram, sinon personne (la validation ne compte pas).
    new.valide_par := coalesce(auth.uid(), case when v_tg ~ '^[0-9a-f-]{36}$' then v_tg::uuid end);
    new.valide_le := now();
  else
    new.valide_par := old.valide_par;
    new.valide_le := old.valide_le;
  end if;
  return new;
end $$;
drop trigger if exists alfred_action_validation on agent.actions;
create trigger alfred_action_validation before insert or update on agent.actions
  for each row execute function agent.action_validation();

-- 2. La nouvelle « validé » pour Alfred : l'auteur, même sans session --------------------------
create or replace function agent.action_validee() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  -- Pas pour la proposition d'un second agent (Muse, clé « cle_… ») : la validation ne sert qu'à sa
  -- connexion, Alfred essaierait pour rien (sql/2026-12-30-second-agent.sql).
  if new.statut = 'valide' and coalesce(old.statut, '') <> 'valide' and new.valide_par is not null
    and not exists (select 1 from public.mcp_grants g where g.id = new.grant_id and g.client_id like 'cle\_%') then
    insert into agent.evenements (type, cible, detail, lien, auteur)
    values ('valide_dans_app', new.cible, coalesce(new.contexte, '') || ' [action ' || new.id || ']', '/?open=view&view=agent',
      coalesce(agent.qui_agit(), (select coalesce(nullif(trim(p.display_name), ''), 'Marc') from public.profiles p where p.user_id = new.valide_par limit 1)));
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alfred_action_validee on agent.actions;
create trigger alfred_action_validee after update on agent.actions
  for each row execute function agent.action_validee();
revoke execute on function agent.action_validee() from public, anon, authenticated;

-- 3. Valider ou refuser depuis Telegram (rôle service seulement) ----------------------------
create or replace function agent.valider_par_telegram(p_action uuid, p_valider boolean, p_compte uuid)
returns jsonb
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  a agent.actions%rowtype;
  g record;
begin
  if not exists (select 1 from public.profiles p where p.user_id = p_compte and p.role = 'agency' and coalesce(p.agency_role, 'member') = 'founder') then
    return jsonb_build_object('ok', false, 'raison', 'compte');
  end if;
  select * into a from agent.actions where id = p_action for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'introuvable'); end if;
  if a.statut <> 'a_valider' then return jsonb_build_object('ok', false, 'raison', 'deja', 'statut', a.statut, 'cible', a.cible); end if;
  if a.cree_le < now() - interval '7 days' then return jsonb_build_object('ok', false, 'raison', 'perimee', 'cible', a.cible); end if;
  if a.grant_id is null then return jsonb_build_object('ok', false, 'raison', 'connexion', 'cible', a.cible); end if;
  select gr.user_id, gr.valideur, gr.agent, gr.revoked_at into g from public.mcp_grants gr where gr.id = a.grant_id;
  -- Seulement l'agent du compte qui valide (jamais celui d'un autre membre), sans autre valideur.
  if not found or g.revoked_at is not null or not g.agent or g.user_id <> p_compte or (g.valideur is not null and g.valideur <> p_compte) then
    return jsonb_build_object('ok', false, 'raison', 'connexion', 'cible', a.cible);
  end if;
  if not p_valider then
    update agent.actions set statut = 'ecarte', traite_le = now() where id = a.id;
    insert into agent.journal (action, detail) values ('marc_ecarte', coalesce(a.type, '') || ' · ' || coalesce(a.cible, '') || ' · depuis Telegram');
    return jsonb_build_object('ok', true, 'statut', 'ecarte', 'cible', a.cible, 'type', a.type);
  end if;
  -- Seulement les envois et appels que l'agent fait lui même (pas une étape de collab ni un message à copier).
  if a.type <> 'brouillon_mail' and a.outil is null then
    return jsonb_build_object('ok', false, 'raison', 'page_agents', 'cible', a.cible);
  end if;
  perform set_config('agent.valideur_telegram', p_compte::text, true);
  update agent.actions set statut = 'valide', traite_le = now() where id = a.id;
  perform set_config('agent.valideur_telegram', '', true);
  insert into agent.journal (action, detail) values ('marc_valide', coalesce(a.type, '') || ' · ' || coalesce(a.cible, '') || ' · depuis Telegram');
  return jsonb_build_object('ok', true, 'statut', 'valide', 'cible', a.cible, 'type', a.type);
end $$;
revoke all on function agent.valider_par_telegram(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function agent.valider_par_telegram(uuid, boolean, uuid) to service_role;


-- ============================================================================
-- Alertes en direct dans le groupe Telegram (sql/2026-11-29-alertes-telegram.sql) : facture
-- payée, deal signé, mail revenu en erreur, rangés dans agent.alertes_telegram et envoyés par
-- la fonction validation-telegram (route /alertes, réveillée par pg_net).
-- ============================================================================
create table if not exists agent.alertes_telegram (
  id        uuid primary key default gen_random_uuid(),
  type      text not null,
  texte     text not null,
  cree_le   timestamptz not null default now(),
  envoye_le timestamptz,
  essais    int not null default 0
);
create index if not exists alertes_telegram_attente_idx on agent.alertes_telegram (cree_le) where envoye_le is null;
alter table agent.alertes_telegram enable row level security;
revoke all on agent.alertes_telegram from anon, authenticated;
grant select, insert, update, delete on agent.alertes_telegram to service_role;

-- Ranger une alerte et réveiller la fonction (jamais d'erreur vers l'appelant).
create or replace function agent.alerte(p_type text, p_texte text) returns void
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  insert into agent.alertes_telegram (type, texte) values (left(p_type, 40), left(p_texte, 1000));
  begin
    perform net.http_post(
      url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/validation-telegram/alertes',
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb
    );
  exception when others then null;
  end;
exception when others then null;
end $$;
revoke execute on function agent.alerte(text, text) from public, anon, authenticated;
grant execute on function agent.alerte(text, text) to service_role;

-- 1. Facture payée
create or replace function agent.alerte_facture() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.status = 'payee' and coalesce(old.status, '') <> 'payee' then
    perform agent.alerte('facture_payee', '💶 Facture payée : ' || coalesce(new.ref, '') || ' · ' || coalesce(new.party, '') || ' · ' || coalesce(new.amount::text, ''));
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alerte_facture on public.invoices;
create trigger alerte_facture after update on public.invoices
  for each row execute function agent.alerte_facture();

-- 2. Deal signé (collab gagnée)
create or replace function agent.alerte_deal() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.status = 'gagnee' and (tg_op = 'INSERT' or coalesce(old.status, '') <> 'gagnee') then
    perform agent.alerte('deal_signe', '🤝 Deal signé : ' || coalesce(new.brand, '') || coalesce(' × ' || nullif(new.creator, ''), '') || coalesce(' · ' || nullif(new.cachet, ''), ''));
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alerte_deal on public.collabs;
create trigger alerte_deal after insert or update on public.collabs
  for each row execute function agent.alerte_deal();

-- 3. Mail revenu en erreur
create or replace function agent.alerte_rebond() returns trigger
language plpgsql security definer set search_path = public, agent as $$
begin
  if new.source = 'inbox-rebond' then
    perform agent.alerte('rebond', '⚠️ Mail revenu en erreur : ' || coalesce(nullif(new.contact_email, ''), 'adresse inconnue') || coalesce(' · ' || nullif(left(new.subject, 120), ''), ''));
  end if;
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alerte_rebond on public.email_activity;
create trigger alerte_rebond after insert on public.email_activity
  for each row execute function agent.alerte_rebond();

revoke execute on function agent.alerte_facture(), agent.alerte_deal(), agent.alerte_rebond() from public, anon, authenticated;

-- Alerte Telegram à chaque nouveau bug du journal (sql/2026-12-01-alerte-bugs-telegram.sql, page
-- ajoutée par sql/2026-12-13-controle-matin-sauvegarde-semaine.sql) : texte fixe (le message vient
-- d'un appelant non connecté), page et espace lus dans des listes fermées, une par message sur
-- 30 min, une toutes les 10 min ; les erreurs « [test] » ont leur propre compteur.
create or replace function agent.alerte_bug() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  est_test boolean := left(coalesce(new.message, ''), 6) = '[test]';
  v_type   text    := case when left(coalesce(new.message, ''), 6) = '[test]' then 'bug_test' else 'bug' end;
  espace   text    := case new.role when 'agency' then 'espace agence' when 'creator' then 'espace créateur' else null end;
  -- La page n'entre que par cette liste fermée (titres des pages de l'agence) : un texte écrit
  -- par l'appelant n'arrive jamais dans Telegram.
  v_page   text    := case when new.page = any (array[
    'Aujourd''hui', 'To-do', 'Mails', 'DM Instagram', 'Collabs', 'Agenda', 'Posts Instagram', 'Liste',
    'Accompagnement', 'Évolution', 'Engagement', 'Créateurs', 'Sportifs', 'Agence', 'Fichiers', 'Tarifs',
    'Répertoire', 'À contacter', 'Pipeline', 'Sourcing', 'Base créateurs', 'Araignée', 'Briefs',
    'Marque × Créateur', 'Représentation', 'Contrat UGC', 'Fins de contrat', 'Exclusivités', 'Debrief', 'Idées',
    'Factures', 'Devis', 'Relances', 'Reversements', 'Compta', 'Chiffres', 'Objectifs', 'Agents', 'Documents',
    'Modèles', 'Checklist', 'Comptes app', 'E-mails créateurs', 'Paramètres', 'Activité', 'Diagnostic', 'Corbeille'
  ]) then new.page else null end;
begin
  -- Deux bugs au même instant : l'un après l'autre, pour que le compteur de 10 minutes tienne.
  perform pg_advisory_xact_lock(hashtext('agent.alerte_bug'));
  -- Même message déjà reçu dans les 30 dernières minutes : pas de nouvelle alerte.
  if exists (
    select 1 from public.error_log e
    where e.message = new.message and e.id <> new.id and e.created_at > now() - interval '30 minutes'
  ) then
    return new;
  end if;
  -- Une alerte du même genre (bug ou test) dans les 10 dernières minutes : on s'arrête là.
  if exists (
    select 1 from agent.alertes_telegram a
    where a.type = v_type and a.cree_le > now() - interval '10 minutes'
  ) then
    return new;
  end if;
  if est_test then
    perform agent.alerte('bug_test', '🧪 Test de l''alerte bugs : l''erreur de test est bien arrivée dans le journal. Détail dans Diagnostic.');
  else
    perform agent.alerte('bug', '🐞 Bug dans l''app' || coalesce(' (' || nullif(concat_ws(', ', 'page ' || v_page, espace), '') || ')', '') || ', détail dans Diagnostic.');
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function agent.alerte_bug() from public, anon, authenticated;

drop trigger if exists alerte_bug on public.error_log;
create trigger alerte_bug after insert on public.error_log
  for each row execute function agent.alerte_bug();

-- ============================================================================
-- « C'est fait » et « Demain » de la page Aujourd'hui, par compte (sql/2026-11-30-gestes-aujourdhui.sql) :
-- agence et créateur, synchronisés entre appareils. RLS : ses propres lignes seulement.
-- ============================================================================
create table if not exists public.today_marks (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  page       text not null check (page in ('agence', 'createur')),
  item       text not null check (char_length(item) between 1 and 300),
  kind       text not null check (kind in ('fait', 'demain')),
  day        date not null,
  label      text not null default '' check (char_length(label) <= 300),
  updated_at timestamptz not null default now(),
  primary key (user_id, page, kind, item)
);
alter table public.today_marks enable row level security;
drop policy if exists today_marks_own on public.today_marks;
create policy today_marks_own on public.today_marks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.today_marks from anon;
grant select, insert, update, delete on public.today_marks to authenticated;

-- Date de la dernière écriture, posée par la base.
create or replace function public.today_marks_touch() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists today_marks_touch on public.today_marks;
create trigger today_marks_touch before insert or update on public.today_marks
  for each row execute function public.today_marks_touch();

-- Purge : les vieilles lignes du compte qui écrit (droits de l'appelant, donc RLS).
create or replace function public.today_marks_purge() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null then
    delete from public.today_marks where user_id = auth.uid() and day < current_date - 14;
  end if;
  return null;
end $$;
drop trigger if exists today_marks_purge on public.today_marks;
create trigger today_marks_purge after insert on public.today_marks
  for each statement execute function public.today_marks_purge();
revoke execute on function public.today_marks_touch(), public.today_marks_purge() from public, anon, authenticated;

-- ── Carnet de négociation et profils des interlocuteurs (sql/2026-12-01-negociation-profils) ──
create table if not exists agent.negociations (
  id            uuid primary key default gen_random_uuid(),
  marque        text not null,
  createur      text,
  collab_id     uuid,
  secteur       text,
  livrables     text,
  prix_demande  numeric,
  prix_obtenu   numeric,
  issue         text not null default 'en_cours' check (issue in ('en_cours', 'gagnee', 'perdue')),
  objections    text,
  deblocage     text,
  decideur      text,
  notes         text,
  cree_le       timestamptz not null default now(),
  maj_le        timestamptz not null default now()
);
create index if not exists agent_negociations_marque_idx on agent.negociations (lower(marque));
create index if not exists agent_negociations_secteur_idx on agent.negociations (lower(secteur));

create table if not exists agent.profils_contacts (
  id        uuid primary key default gen_random_uuid(),
  email     text not null unique,
  marque    text,
  personne  text,
  style     text,
  delai     text,
  decideur  text,
  leviers   text,
  freins    text,
  notes     text,
  cree_le   timestamptz not null default now(),
  maj_le    timestamptz not null default now()
);
create index if not exists agent_profils_contacts_marque_idx on agent.profils_contacts (lower(marque));

drop trigger if exists agent_negociations_touch on agent.negociations;
create trigger agent_negociations_touch before update on agent.negociations
  for each row execute function agent.touch_maj();
drop trigger if exists agent_profils_contacts_touch on agent.profils_contacts;
create trigger agent_profils_contacts_touch before update on agent.profils_contacts
  for each row execute function agent.touch_maj();

alter table agent.negociations enable row level security;
drop policy if exists negociations_fondateurs on agent.negociations;
create policy negociations_fondateurs on agent.negociations for all to authenticated
  using (public.is_founder()) with check (public.is_founder());

alter table agent.profils_contacts enable row level security;
drop policy if exists profils_contacts_agence on agent.profils_contacts;
create policy profils_contacts_agence on agent.profils_contacts for all to authenticated
  using (public.is_agency()) with check (public.is_agency());

grant select, insert, update, delete on agent.negociations, agent.profils_contacts to authenticated, service_role;
revoke all on agent.negociations, agent.profils_contacts from anon;

-- ============================================================================
-- TTP Validation : les messages du groupe suivent l'état (sql/2026-12-05-validation-message-id.sql,
-- histoire 3 de agents/alfred/specs/001-validation-fluide). L'identifiant du message posté, et
-- un réveil de validation-telegram/maj quand le statut quitte « a_valider ».
-- ============================================================================
alter table agent.actions add column if not exists telegram_message_id bigint;

create or replace function agent.maj_message_validation() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  if old.statut = 'a_valider' and new.statut is distinct from 'a_valider' and new.telegram_message_id is not null then
    begin
      perform net.http_post(
        url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/validation-telegram/maj',
        body := jsonb_build_object('id', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb
      );
    exception when others then null;
    end;
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function agent.maj_message_validation() from public, anon, authenticated;

drop trigger if exists maj_message_validation on agent.actions;
create trigger maj_message_validation after update of statut on agent.actions
  for each row execute function agent.maj_message_validation();

-- ============================================================================
-- Alfred apprend tout de suite ce qui change (sql/2026-12-06-alfred-evenements.sql, lot 3 de
-- docs/DONNEES-ET-ALFRED.md) : nouvelles discrètes (agent.evenements.silencieux), nouveau mail,
-- nouveau DM, proposition écartée, texte modifié par Marc, leçon et mémoire, gestes de Marc, et le
-- connecteur Claude noté dans agency_activity (en-tête x-ttp-acteur). Remplace, pour
-- agent.action_equipe et public.log_agency_activity, les versions plus haut dans ce fichier.
-- ============================================================================

-- L'en-tête du connecteur est lu par public.acteur_connecteur(), définie plus haut (repères « nouveau »).

-- 1. Les nouvelles discrètes ------------------------------------------------------------------
alter table agent.evenements add column if not exists silencieux boolean not null default false;
comment on column agent.evenements.silencieux is
  'Nouvelle discrète : ne réveille pas Alfred, lue à son passage suivant (lot 3, 2026-12-06)';

-- 2. Nouveau mail reçu ------------------------------------------------------------------------
create or replace function agent.mail_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  v_lien text := '/?open=mails';
begin
  if coalesce(new.direction, '') <> 'in' or coalesce(new.source, '') = 'inbox-rebond' then
    return null;
  end if;
  if coalesce(new.thread_id, '') ~ '^[A-Za-z0-9_-]{1,64}$' then
    v_lien := v_lien || '&thread=' || new.thread_id
      || case when new.box in ('partnerships', 'talent') then '&box=' || new.box else '' end;
  end if;
  if exists (select 1 from agent.evenements e where e.type = 'mail_recu' and e.lien = v_lien and e.livre_le is null) then
    return null;
  end if;
  insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
  values ('mail_recu',
    left(concat_ws(' ', nullif(trim(new.contact_name), ''), case when nullif(trim(new.contact_email), '') is not null then '<' || trim(new.contact_email) || '>' end), 200),
    left(concat_ws(' · ', coalesce(nullif(trim(new.subject), ''), '(sans objet)'),
      case new.box when 'partnerships' then 'boîte partnerships@' when 'talent' then 'boîte talent@' end,
      case when new.source = 'inbox-douteux' then 'expéditeur non vérifié' end), 300),
    v_lien, null, new.read_at is not null);
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_mail_recu on public.email_activity;
create trigger alfred_mail_recu after insert on public.email_activity
  for each row execute function agent.mail_vers_alfred();
revoke execute on function agent.mail_vers_alfred() from public, anon, authenticated;

-- 3. Nouveau DM Instagram reçu ------------------------------------------------------------------
create or replace function agent.dm_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  v_cible text;
begin
  if new.me or new.id like 'sent:%' or new.at < now() - interval '1 day' then
    return null;
  end if;
  select '@' || nullif(trim(t.username), '') into v_cible from public.ig_threads t where t.id = new.thread_id;
  v_cible := coalesce(v_cible, 'conversation ' || left(new.thread_id, 40));
  if exists (select 1 from agent.evenements e where e.type = 'dm_recu' and e.cible = v_cible and e.livre_le is null) then
    return null;
  end if;
  insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
  values ('dm_recu', v_cible, 'DM Instagram reçu sur le compte de l''agence', '/?open=view&view=messages', null, false);
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_dm_recu on public.ig_messages;
create trigger alfred_dm_recu after insert on public.ig_messages
  for each row execute function agent.dm_vers_alfred();
revoke execute on function agent.dm_vers_alfred() from public, anon, authenticated;

-- 4 et 5. Proposition écartée, texte modifié par Marc (journal des agents) ----------------------
create or replace function agent.journal_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  if new.action = 'marc_ecarte' then
    insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
    values ('proposition_ecartee', null, left(new.detail, 300), '/?open=view&view=agent',
      coalesce(agent.qui_agit(), case when coalesce(new.detail, '') like '%depuis Telegram' then 'TTP Validation (Telegram)' end, 'Claude'),
      coalesce(new.detail, '') like '%(via Claude)');
  elsif new.action = 'marc_modifie' then
    insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
    values ('texte_modifie', null, left(new.detail, 1000), '/?open=view&view=agent', coalesce(agent.qui_agit(), 'Marc'), false);
  end if;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_journal on agent.journal;
create trigger alfred_journal after insert on agent.journal
  for each row execute function agent.journal_vers_alfred();
revoke execute on function agent.journal_vers_alfred() from public, anon, authenticated;

-- 6. Leçon confirmée ou supprimée, mémoire d'un créateur supprimée (discrètes) -------------------
create or replace function agent.lecon_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  if tg_op = 'UPDATE' then
    if coalesce((to_jsonb(new) ->> 'confirmee')::boolean, false) and not coalesce((to_jsonb(old) ->> 'confirmee')::boolean, false) then
      insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
      values ('lecon_confirmee', new.module, left(new.lecon, 300), '/?open=view&view=agent', agent.qui_agit(), true);
    end if;
  elsif tg_op = 'DELETE' then
    insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
    values ('lecon_supprimee', old.module, left(old.lecon, 300), '/?open=view&view=agent', agent.qui_agit(), true);
  end if;
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_lecon on agent.lecons;
create trigger alfred_lecon after update or delete on agent.lecons
  for each row execute function agent.lecon_vers_alfred();
revoke execute on function agent.lecon_vers_alfred() from public, anon, authenticated;

create or replace function agent.memoire_vers_alfred() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  insert into agent.evenements (type, cible, detail, lien, auteur, silencieux)
  values ('memoire_supprimee', old.creatrice, left(concat_ws(' · ', old.categorie, old.info), 300), '/?open=view&view=agent', agent.qui_agit(), true);
  return null;
exception when others then
  return null;
end $$;
drop trigger if exists alfred_memoire on agent.memoire_createurs;
create trigger alfred_memoire after delete on agent.memoire_createurs
  for each row execute function agent.memoire_vers_alfred();
revoke execute on function agent.memoire_vers_alfred() from public, anon, authenticated;

-- 7. Les gestes de l'équipe (agency_activity) ----------------------------------------------------
-- Gianni ou un autre membre (dans l'app ou par son Claude) : réveille Alfred, comme avant.
-- Marc (dans l'app ou par son Claude) : discret, lu au passage suivant. Alfred et les
-- automatismes : rien (il le sait déjà). Un créateur ajouté au roster : tout de suite, même par
-- Marc (sql/2026-12-26-alfred-nouveau-createur.sql).
create or replace function agent.action_equipe() returns trigger
language plpgsql security definer set search_path = public, agent as $$
declare
  v_quoi text := concat_ws(' · ',
    case new.verb when 'add' then 'ajout' when 'done' then 'fait' when 'reopen' then 'rouvert'
      when 'delete' then 'suppression' when 'status' then 'statut' when 'step' then 'étape' else new.verb end,
    new.label, new.detail, new.creator);
begin
  if coalesce(new.actor_name, '') ~* '^(alfred|automatique)' then
    return new;
  end if;
  -- Un créateur ajouté au roster, par Marc aussi : Alfred s'en occupe tout de suite (son espace,
  -- son alias, son message de bienvenue).
  if new.entity = 'creators' and new.verb = 'add' then
    insert into agent.evenements (type, cible, detail, auteur, silencieux)
    values ('createur_ajoute', left(coalesce(new.label, ''), 200), null, new.actor_name, false);
    return new;
  end if;
  insert into agent.evenements (type, cible, detail, auteur, silencieux)
  values (case when agent.est_marc(new.actor_name) then 'geste_marc' else 'action_equipe' end,
    new.entity, left(v_quoi, 300), new.actor_name, agent.est_marc(new.actor_name));
  return new;
exception when others then
  return new;
end $$;
drop trigger if exists alfred_action_equipe on public.agency_activity;
create trigger alfred_action_equipe after insert on public.agency_activity
  for each row execute function agent.action_equipe();
revoke execute on function agent.action_equipe() from public, anon, authenticated;

-- 8. Le connecteur Claude dans le journal de l'équipe ------------------------------------------
-- Même corps qu'avant pour une session de l'app. Sans session : seulement l'en-tête du connecteur
-- lu par public.acteur_connecteur() (rôle service, format « alfred:<id> » ou « claude:<id> »), pour
-- un compte agence. Les crons, la synchro Google et les autres fonctions n'envoient pas cet
-- en-tête : toujours rien de noté pour eux.
create or replace function public.log_agency_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  n jsonb;
  o jsonb;
  r jsonb;
  v text;
  d text;
  who text;
  lbl text;
  v_acteur text;
  v_connecteur boolean := false;
begin
  if uid is null then
    v_acteur := public.acteur_connecteur();
    if v_acteur is null then
      return null;
    end if;
    begin
      uid := nullif(substr(v_acteur, 8), '')::uuid;
    exception when others then
      uid := null;
    end;
    if uid is null or not exists (select 1 from public.profiles p where p.user_id = uid and p.role = 'agency') then
      return null;
    end if;
    v_connecteur := true;
  elsif not public.is_agency() then
    return null;
  end if;
  n := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  o := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  r := coalesce(n, o);
  if tg_op = 'INSERT' then
    v := 'add';
  elsif tg_op = 'DELETE' then
    v := 'delete';
  elsif tg_table_name = 'todos' then
    if coalesce(n->>'status', '') = 'Fait' and coalesce(o->>'status', '') <> 'Fait' then v := 'done';
    elsif coalesce(o->>'status', '') = 'Fait' and coalesce(n->>'status', '') <> 'Fait' then v := 'reopen';
    end if;
  elsif tg_table_name = 'todo_routines' then
    if jsonb_array_length(coalesce(n->'done_log', '[]'::jsonb)) > jsonb_array_length(coalesce(o->'done_log', '[]'::jsonb)) then
      v := 'done';
    end if;
  elsif tg_table_name = 'collabs' then
    if (n->>'status') is distinct from (o->>'status') then v := 'status'; d := n->>'status';
    elsif coalesce((n->>'step')::int, 0) > coalesce((o->>'step')::int, 0) then v := 'step'; d := n->>'step';
    end if;
  elsif tg_table_name = 'events' then
    if coalesce((n->>'deleted')::boolean, false) and not coalesce((o->>'deleted')::boolean, false) then v := 'delete'; end if;
  elsif n ? 'status' and (n->>'status') is distinct from (o->>'status') then
    v := 'status'; d := n->>'status';
  end if;
  if v is null then
    return null;
  end if;
  select coalesce(nullif(trim(p.display_name), ''), split_part(u.email::text, '@', 1))
    into who
    from auth.users u left join public.profiles p on p.user_id = u.id
   where u.id = uid;
  if v_connecteur then
    who := case when v_acteur like 'alfred%' then 'Alfred' else coalesce(nullif(trim(who), ''), 'Quelqu''un') || ' (Claude)' end;
  end if;
  lbl := case tg_table_name
    when 'invoices' then concat_ws(' · ', nullif(r->>'ref', ''), nullif(r->>'party', ''))
    else coalesce(nullif(r->>'text', ''), nullif(r->>'brand', ''), nullif(r->>'name', ''),
                  nullif(r->>'title', ''), nullif(r->>'person', ''), nullif(r->>'email', ''))
  end;
  -- Le connecteur : pushed_at posé d'office, team-notify (appelé par l'app) ne l'envoie jamais.
  insert into public.agency_activity (actor_id, actor_name, verb, entity, label, detail, creator, pushed_at)
  values (uid, left(coalesce(who, 'Quelqu''un'), 40), v, tg_table_name,
          left(coalesce(nullif(lbl, ''), '(sans titre)'), 200), d, r->>'creator',
          case when v_connecteur then now() end);
  return null;
exception when others then
  return null;
end $$;
revoke execute on function public.log_agency_activity() from public, anon, authenticated;

-- ============================================================================
-- Ce qu'Alfred sait revient dans l'app (sql/2026-12-06-alfred-retour-app.sql, lot 4 de
-- docs/DONNEES-ET-ALFRED.md) : agent.rappels (rappels et délégations d'Alfred, lecture fondateurs,
-- écriture serveur), statut « reporte » et colonne reporte_jusqu de agent.actions, et TTP
-- Validation qui laisse attendre une proposition remise à plus tard. Placé après les
-- définitions plus haut de maj_message_validation et valider_par_telegram : ce bloc les remplace.
-- ============================================================================
-- 1. Rappels et délégations ---------------------------------------------------
create table if not exists agent.rappels (
  id             uuid primary key default gen_random_uuid(),
  genre          text not null check (genre in ('rappel', 'delegation')),
  quand          text,
  echeance       timestamptz,
  texte          text not null check (length(texte) between 1 and 400),
  envoi_autorise boolean not null default false,
  ordre          int not null default 0,
  maj_le         timestamptz not null default now()
);
comment on table agent.rappels is 'Rappels et délégations en cours d''Alfred (etat/rappels.md, etat/delegations.md), remplacés en bloc par alfred-pont ; lecture fondateurs, écriture serveur';
create index if not exists agent_rappels_ordre_idx on agent.rappels (genre, ordre);
alter table agent.rappels enable row level security;
drop policy if exists rappels_lire on agent.rappels;
create policy rappels_lire on agent.rappels for select to authenticated using (public.is_founder());
-- Le « grant … on all tables in schema agent to authenticated » (et les droits par défaut du
-- schéma) donneraient l'écriture aux comptes connectés : retirée ici, lecture seule.
revoke all on agent.rappels from public, anon, authenticated;
grant select on agent.rappels to authenticated;
grant select, insert, update, delete on agent.rappels to service_role;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'ttp_agent') then
    execute 'revoke all on agent.rappels from ttp_agent';
  end if;
end $$;

-- 2. « Remis à plus tard » ------------------------------------------------------
alter table agent.actions add column if not exists reporte_jusqu timestamptz;
comment on column agent.actions.reporte_jusqu is 'Statut reporte : l''heure à partir de laquelle Alfred la remontre à Marc';
alter table agent.actions drop constraint if exists actions_statut_check;
alter table agent.actions add constraint actions_statut_check
  check (statut = any (array['a_valider', 'valide', 'envoye', 'modifie_envoye', 'ecarte', 'reporte']));

-- 3. TTP Validation : une proposition remise à plus tard attend encore ----------------
create or replace function agent.maj_message_validation() returns trigger
language plpgsql security definer set search_path = public, agent, pg_temp as $$
begin
  if old.statut in ('a_valider', 'reporte') and new.statut not in ('a_valider', 'reporte') and new.telegram_message_id is not null then
    begin
      perform net.http_post(
        url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/validation-telegram/maj',
        body := jsonb_build_object('id', new.id),
        headers := '{"Content-Type": "application/json"}'::jsonb
      );
    exception when others then null;
    end;
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function agent.maj_message_validation() from public, anon, authenticated;
drop trigger if exists maj_message_validation on agent.actions;
create trigger maj_message_validation after update of statut on agent.actions
  for each row execute function agent.maj_message_validation();

create or replace function agent.valider_par_telegram(p_action uuid, p_valider boolean, p_compte uuid)
returns jsonb
language plpgsql security definer set search_path = public, agent, pg_temp as $$
declare
  a agent.actions%rowtype;
  g record;
begin
  if not exists (select 1 from public.profiles p where p.user_id = p_compte and p.role = 'agency' and coalesce(p.agency_role, 'member') = 'founder') then
    return jsonb_build_object('ok', false, 'raison', 'compte');
  end if;
  select * into a from agent.actions where id = p_action for update;
  if not found then return jsonb_build_object('ok', false, 'raison', 'introuvable'); end if;
  -- « reporte » (lot 4) : remise à plus tard par Marc, elle attend toujours sa décision.
  if a.statut not in ('a_valider', 'reporte') then return jsonb_build_object('ok', false, 'raison', 'deja', 'statut', a.statut, 'cible', a.cible); end if;
  if a.cree_le < now() - interval '7 days' then return jsonb_build_object('ok', false, 'raison', 'perimee', 'cible', a.cible); end if;
  if a.grant_id is null then return jsonb_build_object('ok', false, 'raison', 'connexion', 'cible', a.cible); end if;
  select gr.user_id, gr.valideur, gr.agent, gr.revoked_at into g from public.mcp_grants gr where gr.id = a.grant_id;
  -- Seulement l'agent du compte qui valide (jamais celui d'un autre membre), sans autre valideur.
  if not found or g.revoked_at is not null or not g.agent or g.user_id <> p_compte or (g.valideur is not null and g.valideur <> p_compte) then
    return jsonb_build_object('ok', false, 'raison', 'connexion', 'cible', a.cible);
  end if;
  if not p_valider then
    update agent.actions set statut = 'ecarte', traite_le = now() where id = a.id;
    insert into agent.journal (action, detail) values ('marc_ecarte', coalesce(a.type, '') || ' · ' || coalesce(a.cible, '') || ' · depuis Telegram');
    return jsonb_build_object('ok', true, 'statut', 'ecarte', 'cible', a.cible, 'type', a.type);
  end if;
  -- Seulement les envois et appels que l'agent fait lui même (pas une étape de collab ni un message à copier).
  if a.type <> 'brouillon_mail' and a.outil is null then
    return jsonb_build_object('ok', false, 'raison', 'page_agents', 'cible', a.cible);
  end if;
  perform set_config('agent.valideur_telegram', p_compte::text, true);
  update agent.actions set statut = 'valide', traite_le = now() where id = a.id;
  perform set_config('agent.valideur_telegram', '', true);
  insert into agent.journal (action, detail) values ('marc_valide', coalesce(a.type, '') || ' · ' || coalesce(a.cible, '') || ' · depuis Telegram');
  return jsonb_build_object('ok', true, 'statut', 'valide', 'cible', a.cible, 'type', a.type);
end $$;
revoke all on function agent.valider_par_telegram(uuid, boolean, uuid) from public, anon, authenticated;
grant execute on function agent.valider_par_telegram(uuid, boolean, uuid) to service_role;

-- ── Compteur anonyme des ouvertures de media kits (2026-12-16-mediakit-ouvertures.sql) ──
-- Un nombre par créateur et par jour, rien sur le visiteur (règles CNIL dans le fichier daté).
create table if not exists public.mediakit_ouvertures (
  creator_id uuid not null references public.creators(id) on delete cascade,
  jour date not null,
  n int not null default 0,
  primary key (creator_id, jour)
);
alter table public.mediakit_ouvertures enable row level security;
revoke all on public.mediakit_ouvertures from anon, authenticated;
grant select on public.mediakit_ouvertures to authenticated;
drop policy if exists mediakit_ouvertures_lecture on public.mediakit_ouvertures;
create policy mediakit_ouvertures_lecture on public.mediakit_ouvertures
  for select to authenticated using (public.is_agency());

create or replace function public.mediakit_ouverture(p_nom text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c uuid;
  j date := (now() at time zone 'Europe/Paris')::date;
begin
  if p_nom is null or length(p_nom) > 120 then return; end if;
  select id into c from public.creators
   where name = p_nom and coalesce(status, 'actif') <> 'inactif' order by sort_order limit 1;
  if c is null then return; end if;
  insert into public.mediakit_ouvertures as o (creator_id, jour, n) values (c, j, 1)
    on conflict (creator_id, jour) do update set n = o.n + 1 where o.n < 300;
  delete from public.mediakit_ouvertures where jour < (j - interval '13 months')::date;
end $$;
revoke all on function public.mediakit_ouverture(text) from public, anon, authenticated;
grant execute on function public.mediakit_ouverture(text) to anon;

-- ============================================================================
-- Mémoire de travail des sessions Claude (2026-12-17, sql/2026-12-17-memoire-claude.sql) :
-- règles de l'agence, DM Instagram à envoyer, fiche du Scouting à jour à chaque envoi de la file.
-- ============================================================================
-- 1) Règles de l'agence ------------------------------------------------------------
create table if not exists public.regles_agence (
  id uuid primary key default gen_random_uuid(),
  portee text not null check (portee in ('agence', 'marque', 'createur', 'contact', 'routine')),
  cible text,
  sujet text not null,
  regle text not null,
  debut date,
  fin date,
  decide_par text,
  decide_le date not null default current_date,
  source text,
  close_le date,
  created_at timestamptz not null default now(),
  check (portee = 'agence' or coalesce(trim(cible), '') <> ''),
  check (fin is null or debut is null or fin >= debut)
);
comment on table public.regles_agence is 'Règles de l''agence pour les sessions Claude (outils regles, noter_regle, changer_regle). Pas affiché dans l''app.';
create index if not exists regles_agence_cible_idx on public.regles_agence (lower(cible));
alter table public.regles_agence enable row level security;
drop policy if exists regles_agence_fondateurs on public.regles_agence;
create policy regles_agence_fondateurs on public.regles_agence for all using (public.is_founder()) with check (public.is_founder());
revoke all on public.regles_agence from anon;

-- 2) DM Instagram à envoyer --------------------------------------------------------
create table if not exists public.dm_a_envoyer (
  id uuid primary key default gen_random_uuid(),
  compte text not null check (compte ~ '^[a-z0-9._]{1,30}$'),
  nom text,
  texte text not null,
  priorite smallint not null default 5 check (priorite between 0 and 9),
  source text,
  note text,
  statut text not null default 'a_envoyer' check (statut in ('a_envoyer', 'envoye', 'ecarte')),
  propose_le timestamptz not null default now(),
  traite_le timestamptz
);
comment on table public.dm_a_envoyer is 'DM Instagram préparés par Claude que Gianni copie-colle lui-même (outils dm_a_envoyer, proposer_dms, dms_traites). Pas affiché dans l''app.';
create unique index if not exists dm_a_envoyer_compte_attente_idx on public.dm_a_envoyer (compte) where statut = 'a_envoyer';
create index if not exists dm_a_envoyer_statut_idx on public.dm_a_envoyer (statut, propose_le);
alter table public.dm_a_envoyer enable row level security;
drop policy if exists dm_a_envoyer_fondateurs on public.dm_a_envoyer;
create policy dm_a_envoyer_fondateurs on public.dm_a_envoyer for all using (public.is_founder()) with check (public.is_founder());
revoke all on public.dm_a_envoyer from anon;

-- 3) Fiche du Scouting à jour quand un mail part de la file --------------------------
-- Les adresses sont lues dans envoi_file.destinataires (texte libre : « a@b.fr, c@d.fr »).
-- La date ne recule jamais ; une erreur ne bloque jamais l'envoi (exception when others).
create or replace function public.envoi_file_fiches_contactees() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  adresses text[];
  quand timestamptz := coalesce(new.envoye_at, now());
begin
  if new.statut = 'envoye' and coalesce(old.statut, '') <> 'envoye' then
    select array_agg(distinct lower(m[1])) into adresses
    from regexp_matches(coalesce(new.destinataires, ''), '([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})', 'g') as m;
    if adresses is not null then
      update public.creator_pool set last_contacted = quand
       where lower(trim(email)) = any (adresses) and (last_contacted is null or last_contacted < quand);
      update public.athlete_pool set last_contacted = quand
       where lower(trim(email)) = any (adresses) and (last_contacted is null or last_contacted < quand);
    end if;
  end if;
  return new;
exception when others then
  return new;
end $$;
revoke execute on function public.envoi_file_fiches_contactees() from public, anon, authenticated;
drop trigger if exists envoi_file_fiches_contactees on public.envoi_file;
create trigger envoi_file_fiches_contactees after update of statut on public.envoi_file
  for each row execute function public.envoi_file_fiches_contactees();

-- Rattrapage : les mails déjà partis (une seule fois, la date ne recule jamais).
with envois as (
  select lower(m[1]) as adresse, max(coalesce(f.envoye_at, f.created_at)) as quand
  from public.envoi_file f,
       regexp_matches(coalesce(f.destinataires, ''), '([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})', 'g') as m
  where f.statut = 'envoye'
  group by 1
)
update public.creator_pool p set last_contacted = e.quand
from envois e
where lower(trim(p.email)) = e.adresse and (p.last_contacted is null or p.last_contacted < e.quand);

with envois as (
  select lower(m[1]) as adresse, max(coalesce(f.envoye_at, f.created_at)) as quand
  from public.envoi_file f,
       regexp_matches(coalesce(f.destinataires, ''), '([A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,})', 'g') as m
  where f.statut = 'envoye'
  group by 1
)
update public.athlete_pool p set last_contacted = e.quand
from envois e
where lower(trim(p.email)) = e.adresse and (p.last_contacted is null or p.last_contacted < e.quand);


-- ── Idées et Planning reliés à Alfred et Gianni (sql/2026-12-18-idees-planning-alfred.sql) ──
alter table public.ideas add column if not exists origine  text;
alter table public.ideas add column if not exists echeance text;
alter table public.ideas add column if not exists collab_id uuid references public.collabs(id) on delete set null;
alter table public.events add column if not exists idea_id uuid references public.ideas(id) on delete set null;

do $$ begin
  alter table public.ideas add constraint ideas_origine_check
    check (origine is null or origine in ('whatsapp', 'mail', 'dm', 'espace', 'appel', 'agence'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.ideas add constraint ideas_echeance_check
    check (echeance is null or echeance ~ '^\d{4}-\d{2}-\d{2}$');
exception when duplicate_object then null; end $$;

create index if not exists ideas_collab_idx on public.ideas (collab_id);
create index if not exists events_idea_idx  on public.events (idea_id);

-- Hors agence, collab_id d'une idée = vide ou une collab du créateur connecté.
drop trigger if exists ideas_collab_link_guard on public.ideas;
create trigger ideas_collab_link_guard before insert or update of collab_id on public.ideas
  for each row execute function public.collab_link_guard();

-- Hors agence, idea_id d'un rendez-vous = vide ou une idée du créateur connecté.
create or replace function public.idea_link_guard() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.idea_id is null or auth.uid() is null or public.is_agency() then return new; end if;
  if tg_op = 'UPDATE' and new.idea_id is not distinct from old.idea_id then return new; end if;
  if not exists (select 1 from public.ideas i where i.id = new.idea_id and i.creator = public.my_creator()) then
    raise exception 'idea_id interdit' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.idea_link_guard() from public, anon, authenticated;
drop trigger if exists events_idea_link_guard on public.events;
create trigger events_idea_link_guard before insert or update of idea_id on public.events
  for each row execute function public.idea_link_guard();

-- Idées : nouvelle, texte, sous-tâche, et désormais statut et date.
create or replace function public.ideas_activity() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  actor text; who text; j jsonb; o jsonb; nm text; sub text; title text; cible text;
begin
  begin
    actor := public.activity_actor();
    if actor is null then return new; end if;
    who := public.activity_actor_name();
    j := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    nm := btrim(coalesce(j->>'creator', ''));
    if nm = '' then return new; end if;
    if actor = 'creator' then nm := public.my_creator(); end if;
    title := left(coalesce(j->>'text', ''), 120);
    cible := case when actor = 'agency' then 'creator' else 'agency' end;
    if tg_op = 'INSERT' then
      perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'new', who, title);
    else
      if (j->>'text') is distinct from (o->>'text') and title <> '' then
        perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'text', who, title);
      end if;
      if (j->>'status') is distinct from (o->>'status') and coalesce(j->>'status', '') <> '' then
        perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'status', who, j->>'status');
      end if;
      if (j->>'echeance') is distinct from (o->>'echeance') and coalesce(j->>'echeance', '') <> '' then
        perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'update', who, j->>'echeance');
      end if;
      sub := public.activity_new_subtask(o->'subtasks', j->'subtasks');
      if sub is not null then
        perform public.log_activity_event(cible, nm, 'idea', new.id::text, title, 'subtask', who, sub);
      end if;
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;
drop trigger if exists ideas_activity on public.ideas;
create trigger ideas_activity after insert or update on public.ideas
  for each row execute function public.ideas_activity();

-- ============================================================================
-- ACCÈS FREELANCE (sql/2026-12-20-acces-freelance.sql) : talent managers externes.
-- Aucun accès direct aux tables (politique restrictive « sans_freelance » sur chaque
-- table, gardée EN DERNIER dans ce fichier pour couvrir toutes les tables créées
-- au-dessus) ; lecture et écriture par les fonctions fl_*, sans montant, sur ses
-- créateurs seulement ; journal dans freelance_journal.
-- ============================================================================
-- 1) Rôle -----------------------------------------------------------------------
-- Un freelance n'est jamais rattaché à un créateur par son profil (sinon my_creator()
-- lui ouvrirait l'espace de ce créateur, gains compris).
alter table public.profiles drop constraint if exists profiles_freelance_sans_createur;
alter table public.profiles add constraint profiles_freelance_sans_createur
  check (role not in ('freelance', 'freelance_retire') or creator_name is null);

create or replace function public.is_freelance() returns boolean
  language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.role = 'freelance');
$$;
revoke all on function public.is_freelance() from public, anon;
grant execute on function public.is_freelance() to authenticated;

-- 2) Tables ----------------------------------------------------------------------
-- Ses créateurs (lien par le nom, comme le reste de l'app).
create table if not exists public.freelance_createurs (
  user_id uuid not null references auth.users(id) on delete cascade,
  creator text not null,
  ajoute_par uuid,
  created_at timestamptz not null default now(),
  primary key (user_id, creator)
);
alter table public.freelance_createurs enable row level security;
drop policy if exists freelance_createurs_fondateurs on public.freelance_createurs;
create policy freelance_createurs_fondateurs on public.freelance_createurs for select to authenticated
  using (public.is_founder());

-- Journal : ce que fait chaque freelance (et ce que les fondateurs règlent pour lui).
create table if not exists public.freelance_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  par uuid,
  action text not null,
  creator text,
  cible text,
  detail text,
  created_at timestamptz not null default now()
);
create index if not exists freelance_journal_user_idx on public.freelance_journal (user_id, created_at desc);
alter table public.freelance_journal enable row level security;
drop policy if exists freelance_journal_fondateurs on public.freelance_journal;
create policy freelance_journal_fondateurs on public.freelance_journal for select to authenticated
  using (public.is_founder());

-- Brouillons : un message pour un créateur ou un mail pour une marque, à valider.
create table if not exists public.freelance_brouillons (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  creator text not null,
  pour text not null check (pour in ('createur', 'marque')),
  collab_id uuid,
  destinataire text check (destinataire is null or length(destinataire) <= 200),
  objet text check (objet is null or length(objet) <= 200),
  corps text not null check (length(corps) between 1 and 5000),
  statut text not null default 'a_valider' check (statut in ('a_valider', 'valide', 'refuse')),
  note text check (note is null or length(note) <= 500),
  traite_par uuid,
  traite_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists freelance_brouillons_statut_idx on public.freelance_brouillons (statut, created_at desc);
alter table public.freelance_brouillons enable row level security;
drop policy if exists freelance_brouillons_fondateurs on public.freelance_brouillons;
create policy freelance_brouillons_fondateurs on public.freelance_brouillons for select to authenticated
  using (public.is_founder());

-- Lecture seule pour les comptes connectés (la RLS garde les fondateurs) ; les écritures
-- passent par les fonctions ci-dessous. Rien pour les visiteurs.
revoke all on public.freelance_createurs, public.freelance_journal, public.freelance_brouillons from anon, authenticated;
grant select on public.freelance_createurs, public.freelance_journal, public.freelance_brouillons to authenticated;

-- 3) Fermeture : une politique restrictive sur CHAQUE table protégée ---------------
-- Une politique restrictive s'ajoute en « ET » aux autres : quoi que disent les
-- politiques existantes, un freelance ne lit ni n'écrit aucune ligne en direct.
-- `(select …)` : évalué une fois par requête, pas à chaque ligne.
-- ⚠️ Une NOUVELLE table doit recevoir la même politique : relancer ce bloc
-- (SETUP.sql le relance à la fin) ; le test local `scripts/test-rls-freelance.sh`
-- échoue sinon.
do $$
declare r record;
begin
  for r in
    select n.nspname as s, c.relname as t
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p') and c.relrowsecurity
       and n.nspname in ('public', 'agent')
       and not (n.nspname = 'public' and c.relname = 'profiles')
  loop
    execute format('drop policy if exists sans_freelance on %I.%I', r.s, r.t);
    execute format(
      'create policy sans_freelance on %I.%I as restrictive for all to authenticated '
      || 'using (not (select public.is_freelance())) with check (not (select public.is_freelance()))',
      r.s, r.t);
  end loop;
end $$;

-- Seule exception : sa PROPRE ligne de profil, en lecture (l'app y lit son rôle pour ouvrir
-- l'espace freelance). Jamais en écriture : il ne peut pas changer son rôle.
drop policy if exists sans_freelance on public.profiles;
drop policy if exists sans_freelance_lecture on public.profiles;
drop policy if exists sans_freelance_ajout on public.profiles;
drop policy if exists sans_freelance_modif on public.profiles;
drop policy if exists sans_freelance_retrait on public.profiles;
create policy sans_freelance_lecture on public.profiles as restrictive for select to authenticated
  using (not (select public.is_freelance()) or user_id = auth.uid());
create policy sans_freelance_ajout on public.profiles as restrictive for insert to authenticated
  with check (not (select public.is_freelance()));
create policy sans_freelance_modif on public.profiles as restrictive for update to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
create policy sans_freelance_retrait on public.profiles as restrictive for delete to authenticated
  using (not (select public.is_freelance()));

drop policy if exists sans_freelance on storage.objects;
create policy sans_freelance on storage.objects as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- 4) Lecture freelance (colonnes sans argent, seulement ses créateurs) ------------
create or replace function public.fl_createurs() returns setof text
  language sql stable security definer set search_path = public as $$
  select fc.creator from public.freelance_createurs fc
   where fc.user_id = auth.uid() and public.is_freelance();
$$;

create or replace function public.fl_mes_createurs()
returns table (name text, handle text, niche text, platform text, followers text,
               photo_url text, instagram text, tiktok text, status text, lang text)
  language sql stable security definer set search_path = public as $$
  select c.name, c.handle, c.niche, c.platform, c.followers,
         c.photo_url, c.instagram, c.tiktok, c.status, c.lang
    from public.creators c
   where c.name in (select public.fl_createurs())
   order by c.sort_order, c.name;
$$;

-- Collabs : sans cachet ni note interne.
create or replace function public.fl_collabs(p_creator text default null)
returns table (id uuid, brand text, creator text, contact text, title text, deliverables text,
               step int, status text, brief_id uuid, created_at timestamptz, updated_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select c.id, c.brand, c.creator, c.contact, c.title, c.deliverables,
         c.step, c.status, c.brief_id, c.created_at, c.updated_at
    from public.collabs c
   where c.creator in (select public.fl_createurs())
     and (p_creator is null or c.creator = p_creator)
   order by c.updated_at desc nulls last
   limit 500;
$$;

-- Briefs : sans budget, sans note interne, sans résumé (il peut citer le budget).
create or replace function public.fl_briefs(p_creator text default null)
returns table (id uuid, brand text, creator text, deliverables text, due text, status text,
               consignes text, objectif text, validated boolean, concept text,
               concept_status text, created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select b.id, b.brand, b.creator, b.deliverables, b.due, b.status,
         b.consignes, b.objectif, b.validated, b.concept,
         b.concept_status, b.created_at
    from public.briefs b
   where b.creator in (select public.fl_createurs())
     and (p_creator is null or b.creator = p_creator)
   order by b.created_at desc
   limit 500;
$$;

create or replace function public.fl_idees(p_creator text default null)
returns table (id uuid, text text, creator text, status text, echeance text, created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select i.id, i.text, i.creator, i.status, i.echeance::text, i.created_at
    from public.ideas i
   where i.creator in (select public.fl_createurs())
     and (p_creator is null or i.creator = p_creator)
   order by i.created_at desc
   limit 500;
$$;

-- Relancer ce fichier : la version finale (plus bas) rend une colonne de plus, elle s'enlève d'abord.
drop function if exists public.fl_taches(text);
create or replace function public.fl_taches(p_creator text default null)
returns table (id uuid, text text, descr text, due text, creator text, priority text,
               done boolean, created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select t.id, t.text, t.descr, t.due, t.creator, t.priority, t.done, t.created_at
    from public.todos t
   where t.creator in (select public.fl_createurs())
     and (p_creator is null or t.creator = p_creator)
   order by t.done, t.created_at desc
   limit 500;
$$;

-- Planning : rendez-vous où apparaît un de ses créateurs ; « who » ne garde que les siens
-- (jamais le nom d'un créateur qu'il ne suit pas).
create or replace function public.fl_planning(p_depuis text default null)
returns table (id uuid, date text, "time" text, title text, type text, who text)
  language sql stable security definer set search_path = public as $$
  select e.id, e.date, e.time, e.title, e.type,
         (select string_agg(w, ', ') from unnest(string_to_array(coalesce(e.who, ''), ', ')) w
           where w in (select public.fl_createurs()))
    from public.events e
   where coalesce(e.deleted, false) = false
     and exists (select 1 from unnest(string_to_array(coalesce(e.who, ''), ', ')) w
                  where w in (select public.fl_createurs()))
     and (p_depuis is null or e.date >= p_depuis)
   order by e.date, e.time
   limit 500;
$$;

-- Contenus publiés des collabs (vues, likes… : pas d'argent).
create or replace function public.fl_contenus(p_creator text default null)
returns table (id uuid, collab_id uuid, creator text, url text, platform text, views bigint,
               likes bigint, comments bigint, shares bigint, saves bigint, stats_at timestamptz,
               created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select p.id, p.collab_id, p.creator, p.url, p.platform, p.views,
         p.likes, p.comments, p.shares, p.saves, p.stats_at, p.created_at
    from public.collab_posts p
   where p.creator in (select public.fl_createurs())
     and (p_creator is null or p.creator = p_creator)
   order by p.created_at desc
   limit 500;
$$;

-- Marques : seulement celles des collabs de ses créateurs, avec le contact (sans téléphone).
create or replace function public.fl_marques()
returns table (brand text, person text, role text, email text)
  language sql stable security definer set search_path = public as $$
  select distinct on (lower(k.brand), lower(coalesce(k.email, '')))
         k.brand, k.person, k.role, k.email
    from public.contacts k
   where lower(btrim(k.brand)) in (
           select lower(btrim(c.brand)) from public.collabs c
            where c.creator in (select public.fl_createurs()))
   order by lower(k.brand), lower(coalesce(k.email, ''))
   limit 500;
$$;

create or replace function public.fl_brouillons()
returns table (id uuid, creator text, pour text, collab_id uuid, destinataire text, objet text,
               corps text, statut text, note text, traite_at timestamptz, created_at timestamptz)
  language sql stable security definer set search_path = public as $$
  select b.id, b.creator, b.pour, b.collab_id, b.destinataire, b.objet,
         b.corps, b.statut, b.note, b.traite_at, b.created_at
    from public.freelance_brouillons b
   where b.user_id = auth.uid() and public.is_freelance()
   order by b.created_at desc
   limit 200;
$$;

-- 5) Écriture freelance (toujours journalisée) ------------------------------------
create or replace function public.fl_noter(p_action text, p_creator text, p_cible text, p_detail text)
returns void language sql security definer set search_path = public as $$
  insert into public.freelance_journal (user_id, par, action, creator, cible, detail)
  values (auth.uid(), auth.uid(), p_action, p_creator, left(p_cible, 200), left(p_detail, 500));
$$;
revoke all on function public.fl_noter(text, text, text, text) from public, anon, authenticated;

create or replace function public.fl_verifier(p_creator text) returns void
  language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_freelance() then raise exception 'non_autorise' using errcode = '42501'; end if;
  if p_creator is null or p_creator not in (select public.fl_createurs()) then
    raise exception 'createur_non_assigne' using errcode = '42501';
  end if;
end $$;
revoke all on function public.fl_verifier(text) from public, anon, authenticated;

-- Ouverture de l'espace : une ligne de journal toutes les 6 heures au plus.
create or replace function public.fl_bonjour() returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.is_freelance() then return; end if;
  if not exists (select 1 from public.freelance_journal j
                  where j.user_id = auth.uid() and j.action = 'connexion'
                    and j.created_at > now() - interval '6 hours') then
    perform public.fl_noter('connexion', null, null, null);
  end if;
end $$;

create or replace function public.fl_ajouter_idee(p_creator text, p_text text) returns uuid
  language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_text text := btrim(coalesce(p_text, ''));
begin
  perform public.fl_verifier(p_creator);
  if length(v_text) = 0 or length(v_text) > 500 then raise exception 'texte_invalide' using errcode = '22023'; end if;
  insert into public.ideas (text, creator, source) values (v_text, p_creator, 'agency') returning id into v_id;
  perform public.fl_noter('idee', p_creator, v_text, null);
  return v_id;
end $$;

-- Tâche interne de l'agence (non visible par le créateur, comme un rappel d'équipe).
create or replace function public.fl_ajouter_tache(p_creator text, p_text text, p_due text default null) returns uuid
  language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_text text := btrim(coalesce(p_text, ''));
begin
  perform public.fl_verifier(p_creator);
  if length(v_text) = 0 or length(v_text) > 300 then raise exception 'texte_invalide' using errcode = '22023'; end if;
  if p_due is not null and p_due !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'date_invalide' using errcode = '22023'; end if;
  insert into public.todos (text, creator, due, source, visible_createur)
  values (v_text, p_creator, p_due, 'agency', false) returning id into v_id;
  perform public.fl_noter('tache', p_creator, v_text, p_due);
  return v_id;
end $$;

create or replace function public.fl_cocher_tache(p_id uuid, p_done boolean) returns void
  language plpgsql security definer set search_path = public as $$
declare v_creator text; v_text text;
begin
  select t.creator, t.text into v_creator, v_text from public.todos t where t.id = p_id;
  perform public.fl_verifier(v_creator);
  update public.todos set done = coalesce(p_done, false),
         done_at = case when coalesce(p_done, false) then now() else null end
   where id = p_id;
  perform public.fl_noter(case when p_done then 'tache_faite' else 'tache_rouverte' end, v_creator, v_text, null);
end $$;

-- Brouillon : rien ne part. Un fondateur le valide dans Réglages › Freelances.
create or replace function public.fl_proposer(p_creator text, p_pour text, p_corps text,
  p_objet text default null, p_destinataire text default null, p_collab uuid default null) returns uuid
  language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  perform public.fl_verifier(p_creator);
  if p_pour not in ('createur', 'marque') then raise exception 'type_invalide' using errcode = '22023'; end if;
  if p_collab is not null and not exists (select 1 from public.collabs c where c.id = p_collab and c.creator = p_creator) then
    raise exception 'collab_invalide' using errcode = '42501';
  end if;
  -- Un mail de marque ne vise qu'un contact d'une marque de ses collabs.
  if p_pour = 'marque' and p_destinataire is not null
     and lower(btrim(p_destinataire)) not in (select lower(btrim(m.email)) from public.fl_marques() m where m.email is not null) then
    raise exception 'destinataire_invalide' using errcode = '42501';
  end if;
  insert into public.freelance_brouillons (user_id, creator, pour, collab_id, destinataire, objet, corps)
  values (auth.uid(), p_creator, p_pour, p_collab, nullif(btrim(p_destinataire), ''), nullif(btrim(p_objet), ''), btrim(p_corps))
  returning id into v_id;
  perform public.fl_noter('brouillon', p_creator, coalesce(nullif(btrim(p_objet), ''), left(btrim(p_corps), 80)), p_pour);
  return v_id;
end $$;

-- 6) Fondateurs : liste, créateurs, retrait, validation ---------------------------
create or replace function public.freelances_liste()
returns table (user_id uuid, email text, nom text, actif boolean, createurs text[],
               derniere_action timestamptz, a_valider int, created_at timestamptz)
  language plpgsql stable security definer set search_path = public, auth as $$
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  return query
  select p.user_id, u.email::text, p.display_name, p.role = 'freelance',
         coalesce((select array_agg(fc.creator order by fc.creator) from public.freelance_createurs fc where fc.user_id = p.user_id), '{}'),
         (select max(j.created_at) from public.freelance_journal j where j.user_id = p.user_id),
         (select count(*)::int from public.freelance_brouillons b where b.user_id = p.user_id and b.statut = 'a_valider'),
         p.created_at
    from public.profiles p join auth.users u on u.id = p.user_id
   where p.role in ('freelance', 'freelance_retire')
   order by p.role = 'freelance' desc, p.created_at desc;
end $$;

create or replace function public.freelance_regler(p_user uuid, p_createurs text[], p_nom text default null) returns void
  language plpgsql security definer set search_path = public as $$
declare v_avant text[]; v_apres text[];
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles p where p.user_id = p_user and p.role = 'freelance') then
    raise exception 'pas_un_freelance' using errcode = '22023';
  end if;
  select coalesce(array_agg(creator order by creator), '{}') into v_avant from public.freelance_createurs where user_id = p_user;
  select coalesce(array_agg(distinct c.name order by c.name), '{}') into v_apres
    from public.creators c where c.name = any(coalesce(p_createurs, '{}'));
  delete from public.freelance_createurs where user_id = p_user and not (creator = any(v_apres));
  insert into public.freelance_createurs (user_id, creator, ajoute_par)
    select p_user, x, auth.uid() from unnest(v_apres) x
  on conflict do nothing;
  if p_nom is not null and length(btrim(p_nom)) between 1 and 80 then
    update public.profiles set display_name = btrim(p_nom) where user_id = p_user;
  end if;
  if v_avant is distinct from v_apres then
    insert into public.freelance_journal (user_id, par, action, detail)
    values (p_user, auth.uid(), 'createurs', array_to_string(v_apres, ', '));
  end if;
end $$;

-- Retirer l'accès : effet immédiat (chaque fonction relit le rôle), créateurs détachés.
create or replace function public.freelance_retirer(p_user uuid) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  update public.profiles set role = 'freelance_retire' where user_id = p_user and role = 'freelance';
  if not found then raise exception 'pas_un_freelance' using errcode = '22023'; end if;
  delete from public.freelance_createurs where user_id = p_user;
  insert into public.freelance_journal (user_id, par, action) values (p_user, auth.uid(), 'acces_retire');
end $$;

create or replace function public.freelance_rendre(p_user uuid) returns void
  language plpgsql security definer set search_path = public as $$
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  update public.profiles set role = 'freelance' where user_id = p_user and role = 'freelance_retire';
  if not found then raise exception 'pas_un_freelance' using errcode = '22023'; end if;
  insert into public.freelance_journal (user_id, par, action) values (p_user, auth.uid(), 'acces_rendu');
end $$;

create or replace function public.freelance_traiter(p_id uuid, p_valide boolean, p_note text default null) returns void
  language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_creator text;
begin
  if not public.is_founder() then raise exception 'non_autorise' using errcode = '42501'; end if;
  update public.freelance_brouillons
     set statut = case when p_valide then 'valide' else 'refuse' end,
         note = left(nullif(btrim(p_note), ''), 500), traite_par = auth.uid(), traite_at = now()
   where id = p_id and statut = 'a_valider'
  returning user_id, creator into v_user, v_creator;
  if v_user is null then raise exception 'deja_traite' using errcode = '22023'; end if;
  insert into public.freelance_journal (user_id, par, action, creator, cible)
  values (v_user, auth.uid(), case when p_valide then 'brouillon_valide' else 'brouillon_refuse' end, v_creator, p_id::text);
end $$;

-- 7) Droits d'exécution : jamais anon ------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'fl_createurs()', 'fl_mes_createurs()', 'fl_collabs(text)', 'fl_briefs(text)', 'fl_idees(text)',
    'fl_taches(text)', 'fl_planning(text)', 'fl_contenus(text)', 'fl_marques()', 'fl_brouillons()',
    'fl_bonjour()', 'fl_ajouter_idee(text, text)', 'fl_ajouter_tache(text, text, text)',
    'fl_cocher_tache(uuid, boolean)', 'fl_proposer(text, text, text, text, text, uuid)',
    'freelances_liste()', 'freelance_regler(uuid, text[], text)', 'freelance_retirer(uuid)',
    'freelance_rendre(uuid)', 'freelance_traiter(uuid, boolean, text)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- ════════════════════════════════════════════════════════════════════════════
-- TÂCHES : QUI S'EN CHARGE (2026-12-20, sql/2026-12-20-taches-responsable.sql).
-- Remplace fl_taches, fl_ajouter_tache et fl_cocher_tache définies plus haut.
-- ════════════════════════════════════════════════════════════════════════════
-- 1) Colonnes ----------------------------------------------------------------------
-- Ajoutées SANS défaut (les tâches existantes restent Libres), puis le défaut est posé :
-- une tâche créée par un compte connecté lui revient si l'app ne dit rien d'autre.
alter table public.todos add column if not exists assignee uuid references auth.users(id) on delete set null;
alter table public.todos add column if not exists assigned_by uuid references auth.users(id) on delete set null;
alter table public.todos add column if not exists assigned_at timestamptz;
alter table public.todos alter column assignee set default auth.uid();
create index if not exists todos_assignee_idx on public.todos (assignee) where done is not true;
create index if not exists todos_assigned_by_idx on public.todos (assigned_by);

-- 2) File des notifications « on t'a donné une tâche » -------------------------------
-- Remplie par le déclencheur ci-dessous, lue et vidée par team-notify (clé service).
-- Aucun accès depuis l'app.
create table if not exists public.todo_designations (
  id          uuid primary key default gen_random_uuid(),
  todo_id     uuid not null references public.todos(id) on delete cascade,
  assignee    uuid not null,
  actor_id    uuid not null,
  actor_name  text,
  label       text not null,
  created_at  timestamptz not null default now(),
  pushed_at   timestamptz
);
create index if not exists todo_designations_actor_idx on public.todo_designations (actor_id, created_at) where pushed_at is null;
alter table public.todo_designations enable row level security;
revoke all on public.todo_designations from anon, authenticated;
drop policy if exists sans_freelance on public.todo_designations;
create policy sans_freelance on public.todo_designations as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- 3) Garde et traçabilité -------------------------------------------------------------
-- Créateurs cités par une tâche (liste partagée, sinon le créateur principal).
create or replace function public.todo_noms(p_creator text, p_creators text[]) returns text[]
  language sql immutable set search_path = public, pg_temp as $$
  select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}')
    from unnest(case when coalesce(array_length(p_creators, 1), 0) > 0 then p_creators
                     else array[coalesce(p_creator, '')] end) x;
$$;

create or replace function public.todos_responsable() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  uid uuid := auth.uid();
  v_role text;
  change boolean;
begin
  -- Un créateur (ou tout compte hors agence et freelance) ne choisit pas le responsable.
  if uid is not null and not (public.is_agency() or public.is_freelance()) then
    if tg_op = 'INSERT' then
      new.assignee := null; new.assigned_by := null; new.assigned_at := null;
    else
      new.assignee := old.assignee; new.assigned_by := old.assigned_by; new.assigned_at := old.assigned_at;
    end if;
    return new;
  end if;
  -- Une tâche écrite par un créateur reste la sienne : personne de l'agence n'en est responsable.
  if new.source = 'creator' then
    new.assignee := null; new.assigned_by := null; new.assigned_at := null;
    return new;
  end if;

  change := tg_op = 'INSERT' or new.assignee is distinct from old.assignee;
  if new.assignee is not null and (change
      or new.creator is distinct from old.creator or new.creators is distinct from old.creators) then
    select p.role into v_role from public.profiles p where p.user_id = new.assignee;
    if v_role is null or v_role not in ('agency', 'freelance') then
      raise exception 'responsable_invalide' using errcode = '22023';
    end if;
    -- Une freelance ne reçoit jamais une tâche qui cite un créateur qu'elle ne suit pas.
    if v_role = 'freelance' and exists (
         select 1 from unnest(public.todo_noms(new.creator, new.creators)) n
          where n not in (select fc.creator from public.freelance_createurs fc where fc.user_id = new.assignee)) then
      raise exception 'createur_non_assigne' using errcode = '42501';
    end if;
  end if;

  if change then
    new.assigned_at := now();
    -- Qui l'a donnée (ou prise) : le compte connecté. Sans compte (clé service : connecteur,
    -- tâches automatiques), la valeur écrite est gardée, et vidée si la tâche devient Libre.
    if uid is not null then
      new.assigned_by := uid;
    elsif tg_op = 'UPDATE' and new.assigned_by is not distinct from old.assigned_by then
      new.assigned_by := null;
    end if;
  elsif tg_op = 'UPDATE' then
    new.assigned_by := old.assigned_by;
    new.assigned_at := old.assigned_at;
  end if;
  return new;
end $$;
revoke execute on function public.todos_responsable() from public, anon, authenticated;
drop trigger if exists todos_b_responsable on public.todos;
create trigger todos_b_responsable before insert or update on public.todos
  for each row execute function public.todos_responsable();

-- Notification : une personne désignée par QUELQU'UN D'AUTRE (jamais quand on la prend soi-même).
create or replace function public.todos_designation() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare uid uuid := auth.uid();
begin
  begin
    if uid is null or new.assignee is null or new.assignee = uid or coalesce(new.done, false) then return new; end if;
    if tg_op = 'UPDATE' and new.assignee is not distinct from old.assignee then return new; end if;
    insert into public.todo_designations (todo_id, assignee, actor_id, actor_name, label)
    values (new.id, new.assignee, uid, public.activity_actor_name(), left(coalesce(new.text, ''), 120));
  exception when others then
    null; -- jamais bloquant
  end;
  return new;
end $$;
revoke execute on function public.todos_designation() from public, anon, authenticated;
drop trigger if exists todos_designation on public.todos;
create trigger todos_designation after insert or update of assignee on public.todos
  for each row execute function public.todos_designation();

-- 4) Qui peut recevoir une tâche (liste du choix « Qui s'en charge ») ------------------
create or replace function public.taches_personnes()
returns table (user_id uuid, nom text, genre text)
  language sql stable security definer set search_path = public, auth as $$
  select p.user_id,
         coalesce(nullif(regexp_replace(btrim(p.display_name), '\.\w*$', ''), ''), initcap(split_part(split_part(u.email::text, '@', 1), '.', 1))),
         case when p.role = 'agency' then 'agence' else 'freelance' end
    from public.profiles p join auth.users u on u.id = p.user_id
   where p.role in ('agency', 'freelance') and public.is_agency()
   order by p.role = 'agency' desc, coalesce(p.agency_role, 'member') = 'founder' desc, 2;
$$;
revoke all on function public.taches_personnes() from public, anon;
grant execute on function public.taches_personnes() to authenticated;

-- 5) Espace freelance ---------------------------------------------------------------
-- Ce qu'elle voit : les tâches de ses créateurs (comme avant), plus celles qu'on lui
-- désigne sans créateur. Jamais une tâche qui cite un créateur qu'elle ne suit pas.
create or replace function public.fl_tache_visible(p_creator text, p_creators text[], p_assignee uuid) returns boolean
  language sql stable security definer set search_path = public as $$
  select public.is_freelance()
     and not exists (select 1 from unnest(public.todo_noms(p_creator, p_creators)) n
                      where n not in (select public.fl_createurs()))
     and (coalesce(array_length(public.todo_noms(p_creator, p_creators), 1), 0) > 0 or p_assignee = auth.uid());
$$;
revoke all on function public.fl_tache_visible(text, text[], uuid) from public, anon, authenticated;

create or replace function public.fl_nom(p_user uuid) returns text
  language sql stable security definer set search_path = public as $$
  select coalesce(nullif(regexp_replace(btrim(p.display_name), '\.\w*$', ''), ''), case when p.role = 'freelance' then 'Freelance' else 'L''agence' end)
    from public.profiles p where p.user_id = p_user;
$$;
revoke all on function public.fl_nom(uuid) from public, anon, authenticated;

drop function if exists public.fl_taches(text);
create or replace function public.fl_taches(p_creator text default null)
returns table (id uuid, text text, descr text, due text, creator text, priority text,
               done boolean, created_at timestamptz,
               responsable text, donnee_par text, a_moi boolean, libre boolean, donnee_par_moi boolean)
  language sql stable security definer set search_path = public as $$
  select t.id, t.text, t.descr, t.due, t.creator, t.priority, t.done, t.created_at,
         case when t.assignee is null then null else public.fl_nom(t.assignee) end,
         case when t.assigned_by is null then null else public.fl_nom(t.assigned_by) end,
         t.assignee is not distinct from auth.uid() and t.assignee is not null,
         t.assignee is null and t.source is distinct from 'creator',
         t.assigned_by = auth.uid() and t.assignee is distinct from auth.uid()
    from public.todos t
   where public.fl_tache_visible(t.creator, t.creators, t.assignee)
     and (p_creator is null or t.creator = p_creator)
   order by t.done, t.created_at desc
   limit 500;
$$;

-- Une tâche qu'elle crée lui revient (défaut de la colonne : le compte connecté).
create or replace function public.fl_ajouter_tache(p_creator text, p_text text, p_due text default null) returns uuid
  language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_text text := btrim(coalesce(p_text, ''));
begin
  perform public.fl_verifier(p_creator);
  if length(v_text) = 0 or length(v_text) > 300 then raise exception 'texte_invalide' using errcode = '22023'; end if;
  if p_due is not null and p_due !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'date_invalide' using errcode = '22023'; end if;
  insert into public.todos (text, creator, due, source, visible_createur, assignee)
  values (v_text, p_creator, p_due, 'agency', false, auth.uid()) returning id into v_id;
  perform public.fl_noter('tache', p_creator, v_text, p_due);
  return v_id;
end $$;

-- Cocher : une tâche qu'elle voit (ses créateurs, ou une tâche à elle sans créateur).
create or replace function public.fl_cocher_tache(p_id uuid, p_done boolean) returns void
  language plpgsql security definer set search_path = public as $$
declare v_creator text; v_text text; v_ok boolean;
begin
  select t.creator, t.text, public.fl_tache_visible(t.creator, t.creators, t.assignee)
    into v_creator, v_text, v_ok from public.todos t where t.id = p_id;
  if not coalesce(v_ok, false) then raise exception 'non_autorise' using errcode = '42501'; end if;
  update public.todos set done = coalesce(p_done, false),
         done_at = case when coalesce(p_done, false) then now() else null end
   where id = p_id;
  perform public.fl_noter(case when p_done then 'tache_faite' else 'tache_rouverte' end, v_creator, v_text, null);
end $$;

-- « Je m'en charge » (une tâche Libre de ses créateurs) ou « Je la libère » (la sienne).
create or replace function public.fl_prendre_tache(p_id uuid, p_prendre boolean default true) returns void
  language plpgsql security definer set search_path = public as $$
declare v_creator text; v_text text; v_ok boolean; v_assignee uuid; v_source text;
begin
  select t.creator, t.text, public.fl_tache_visible(t.creator, t.creators, t.assignee), t.assignee, t.source
    into v_creator, v_text, v_ok, v_assignee, v_source from public.todos t where t.id = p_id;
  if not coalesce(v_ok, false) or v_source = 'creator' then raise exception 'non_autorise' using errcode = '42501'; end if;
  if coalesce(p_prendre, true) then
    if v_assignee is not null then raise exception 'deja_prise' using errcode = '22023'; end if;
    update public.todos set assignee = auth.uid() where id = p_id;
  else
    if v_assignee is distinct from auth.uid() then raise exception 'non_autorise' using errcode = '42501'; end if;
    -- Une tâche sans créateur qu'elle libère quitterait son espace : elle la garde.
    if coalesce(array_length(public.todo_noms(v_creator, (select t.creators from public.todos t where t.id = p_id)), 1), 0) = 0 then
      raise exception 'sans_createur' using errcode = '22023';
    end if;
    update public.todos set assignee = null where id = p_id;
  end if;
  perform public.fl_noter(case when coalesce(p_prendre, true) then 'tache_prise' else 'tache_liberee' end, v_creator, v_text, null);
end $$;

do $$
declare f text;
begin
  foreach f in array array['fl_taches(text)', 'fl_ajouter_tache(text, text, text)', 'fl_cocher_tache(uuid, boolean)', 'fl_prendre_tache(uuid, boolean)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- 6) Reprise des tâches ouvertes « Prénom : … » (pistes d'Alfred) -----------------------
-- Prénom affiché d'un compte : « Gianni.V » → « Gianni » (le suffixe après le point est retiré).
create or replace function public.prenom_compte(p text) returns text
  language sql immutable set search_path = public, pg_temp as $$
  select btrim(regexp_replace(btrim(coalesce(p, '')), '\.\w*$', ''));
$$;
-- Une tâche ouverte et Libre dont le titre commence par le prénom d'un compte de l'agence
-- suivi de « : » va à ce compte. Les autres tâches existantes restent Libres.
update public.todos t
   set assignee = p.user_id
  from public.profiles p
 where t.assignee is null and t.done is not true and t.source is distinct from 'creator'
   and p.role = 'agency' and nullif(public.prenom_compte(p.display_name), '') is not null
   and lower(t.text) like lower(public.prenom_compte(p.display_name)) || ' :%'
   and (select count(*) from public.profiles q where q.role = 'agency'
          and lower(public.prenom_compte(q.display_name)) = lower(public.prenom_compte(p.display_name))) = 1;

-- ----------------------------------------------------------------------------
-- Favoris des contacts (sql/2026-12-21-contacts-favoris.sql)

create table if not exists public.contact_favoris (
  id         uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  type       text not null default 'Autre'
             check (type in ('Talent manager', 'Chef de projet', 'Marque', 'Agence', 'Média', 'Autre')),
  note       text check (note is null or char_length(note) <= 280),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (contact_id, user_id)
);
create index if not exists contact_favoris_contact_idx on public.contact_favoris (contact_id);
create index if not exists contact_favoris_user_idx on public.contact_favoris (user_id);

-- Garde : le compte connecté est toujours l'auteur ; on ne réattribue pas un favori.
-- (La clé service du connecteur, sans auth.uid(), pose user_id elle-même.)
create or replace function public.contact_favoris_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null then
    new.user_id := case when tg_op = 'INSERT' then auth.uid() else old.user_id end;
  end if;
  if tg_op = 'UPDATE' then
    new.contact_id := old.contact_id;
    new.created_at := old.created_at;
  end if;
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.contact_favoris_garde() from public, anon, authenticated;
drop trigger if exists contact_favoris_garde on public.contact_favoris;
create trigger contact_favoris_garde before insert or update on public.contact_favoris
  for each row execute function public.contact_favoris_garde();

-- RLS : l'agence lit tous les favoris ; chacun n'écrit que les siens.
alter table public.contact_favoris enable row level security;
revoke all on public.contact_favoris from anon;
grant select, insert, update, delete on public.contact_favoris to authenticated;
drop policy if exists contact_favoris_lire on public.contact_favoris;
create policy contact_favoris_lire on public.contact_favoris for select to authenticated
  using ((select public.is_agency()));
drop policy if exists contact_favoris_ajouter on public.contact_favoris;
create policy contact_favoris_ajouter on public.contact_favoris for insert to authenticated
  with check ((select public.is_agency()) and user_id = (select auth.uid()));
drop policy if exists contact_favoris_changer on public.contact_favoris;
create policy contact_favoris_changer on public.contact_favoris for update to authenticated
  using ((select public.is_agency()) and user_id = (select auth.uid()))
  with check ((select public.is_agency()) and user_id = (select auth.uid()));
drop policy if exists contact_favoris_retirer on public.contact_favoris;
create policy contact_favoris_retirer on public.contact_favoris for delete to authenticated
  using ((select public.is_agency()) and user_id = (select auth.uid()));
-- Règle des freelances (sql/2026-12-20-acces-freelance) : aucune lecture directe.
drop policy if exists sans_freelance on public.contact_favoris;
create policy sans_freelance on public.contact_favoris as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- ----------------------------------------------------------------------------
-- Pages de vente par marque (sql/2026-12-28-pages-de-vente.sql, docs/pages-de-vente.md) :
-- `brouillon` se modifie, `publie` est ce que la marque voit ; les ouvertures ne sont comptées
-- qu'avec l'accord du visiteur, sans IP ni cookie. Aucun accès sans connexion.

create table if not exists public.propositions (
  id          uuid primary key default gen_random_uuid(),
  jeton       text not null unique,
  marque      text not null check (char_length(marque) between 1 and 120),
  contact_id  uuid references public.contacts(id) on delete set null,
  prospect_id uuid references public.prospects(id) on delete set null,
  brouillon   jsonb not null default '{}'::jsonb check (pg_column_size(brouillon) < 200000),
  publie      jsonb check (publie is null or pg_column_size(publie) < 200000),
  publie_le   timestamptz,
  coupe_le    timestamptz,
  version     int not null default 1,
  maj_par     text,
  maj_le      timestamptz not null default now(),
  created_at  timestamptz not null default now()
);
create index if not exists propositions_prospect_idx on public.propositions (prospect_id);
create index if not exists propositions_contact_idx on public.propositions (contact_id);

create table if not exists public.propositions_suivi (
  id             uuid primary key default gen_random_uuid(),
  proposition_id uuid not null references public.propositions(id) on delete cascade,
  type           text not null check (type in ('ouverture', 'choix', 'question')),
  cle            text not null,          -- empêche de compter deux fois la même action
  createur       text,
  formule        text,
  montant        int,                    -- HT, recalculé par le serveur au moment du choix
  detail         jsonb,
  nom            text check (nom is null or char_length(nom) <= 80),
  message        text check (message is null or char_length(message) <= 1000),
  created_at     timestamptz not null default now(),
  unique (proposition_id, cle)
);
create index if not exists propositions_suivi_date_idx on public.propositions_suivi (proposition_id, created_at desc);

create table if not exists public.fiches_vente (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  contenu    jsonb not null default '{}'::jsonb check (pg_column_size(contenu) < 100000),
  version    int not null default 1,
  maj_par    text,
  maj_le     timestamptz not null default now()
);

-- Le jeton est tiré par la base (vide ou d'une autre forme : un nouveau), `version` avance à
-- chaque écriture : deux personnes qui modifient la même page ne s'effacent pas.
create or replace function public.propositions_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if coalesce(new.jeton, '') !~ '^[0-9a-f]{64}$' then
    new.jeton := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  end if;
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
    new.created_at := old.created_at;
  end if;
  new.maj_le := now();
  return new;
end $$;
revoke execute on function public.propositions_garde() from public, anon, authenticated;
drop trigger if exists propositions_garde on public.propositions;
create trigger propositions_garde before insert or update on public.propositions
  for each row execute function public.propositions_garde();

create or replace function public.fiches_vente_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
  new.maj_le := now();
  return new;
end $$;
revoke execute on function public.fiches_vente_garde() from public, anon, authenticated;
drop trigger if exists fiches_vente_garde on public.fiches_vente;
create trigger fiches_vente_garde before insert or update on public.fiches_vente
  for each row execute function public.fiches_vente_garde();

-- RLS : l'agence seulement (ni créateurs, ni freelances, ni visiteurs).
alter table public.propositions enable row level security;
alter table public.propositions_suivi enable row level security;
alter table public.fiches_vente enable row level security;
revoke all on public.propositions, public.propositions_suivi, public.fiches_vente from anon, authenticated;
grant select, insert, update, delete on public.propositions, public.fiches_vente to authenticated;
grant select, delete on public.propositions_suivi to authenticated;
grant all on public.propositions, public.propositions_suivi, public.fiches_vente to service_role;
drop policy if exists propositions_agence on public.propositions;
create policy propositions_agence on public.propositions for all to authenticated
  using ((select public.is_agency())) with check ((select public.is_agency()));
drop policy if exists propositions_suivi_lire on public.propositions_suivi;
create policy propositions_suivi_lire on public.propositions_suivi for select to authenticated
  using ((select public.is_agency()));
drop policy if exists propositions_suivi_effacer on public.propositions_suivi;
create policy propositions_suivi_effacer on public.propositions_suivi for delete to authenticated
  using ((select public.is_agency()));
drop policy if exists fiches_vente_agence on public.fiches_vente;
create policy fiches_vente_agence on public.fiches_vente for all to authenticated
  using ((select public.is_agency())) with check ((select public.is_agency()));
-- Règle des freelances (sql/2026-12-20-acces-freelance) : aucune lecture directe.
drop policy if exists sans_freelance on public.propositions;
create policy sans_freelance on public.propositions as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.propositions_suivi;
create policy sans_freelance on public.propositions_suivi as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.fiches_vente;
create policy sans_freelance on public.fiches_vente as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Images et vidéos des pages : lues par adresse (nom au hasard), écrites par l'agence.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('pages-vente', 'pages-vente', true, 52428800, array['image/jpeg', 'image/png', 'image/webp', 'video/mp4'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists pages_vente_obj_agence on storage.objects;
create policy pages_vente_obj_agence on storage.objects for all to authenticated
  using (bucket_id = 'pages-vente' and (select public.is_agency()) and not (select public.is_freelance()))
  with check (bucket_id = 'pages-vente' and (select public.is_agency()) and not (select public.is_freelance()));

-- Signature et paraphe de chaque compte (sql/2026-12-29-signatures.sql) : chacun voit seulement les siens.
create table if not exists public.signatures (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  signature  jsonb check (signature is null or pg_column_size(signature) < 60000),
  paraphe    jsonb check (paraphe is null or pg_column_size(paraphe) < 60000),
  maj_le     timestamptz not null default now()
);
alter table public.signatures enable row level security;
revoke all on public.signatures from anon, authenticated;
grant select, insert, update, delete on public.signatures to authenticated;
grant all on public.signatures to service_role;
drop policy if exists signatures_a_soi on public.signatures;
create policy signatures_a_soi on public.signatures for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.signatures;
create policy sans_freelance on public.signatures as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Documents envoyés par lien, page « Envois » (sql/2026-12-31-envois.sql). `recu_le` et `recu_par` : la fonction
-- `envoi` seule. Factures, avoirs et devis : fondateurs seulement, fichier compris.
create table if not exists public.envois (
  id            uuid primary key default gen_random_uuid(),
  jeton         text not null unique,
  type          text not null check (type in ('brief', 'bilan', 'facture', 'avoir', 'devis', 'contrat')),
  titre         text not null check (char_length(titre) between 1 and 160),
  ref           text check (char_length(ref) <= 60),
  marque        text check (char_length(marque) <= 160),
  createur      text check (char_length(createur) <= 160),
  -- La facture, le contrat, le brief ou le bilan d'origine : son état s'affiche aussi sur sa fiche.
  objet_id      text check (char_length(objet_id) <= 80),
  -- Qui l'ouvre : la marque, ou le créateur.
  vers          text not null default 'marque' check (vers in ('marque', 'createur')),
  destinataire  text check (char_length(destinataire) <= 320),
  nom_attendu   text check (char_length(nom_attendu) <= 80),
  langue        text not null default 'fr' check (langue in ('fr', 'en')),
  expediteur    text not null default 'TTP Creators' check (char_length(expediteur) <= 60),
  chemin        text not null check (chemin ~ '^(argent|doc)/[0-9a-f-]{36}\.pdf$'),
  apercu        text check (apercu ~ '^(argent|doc)/[0-9a-f-]{36}\.jpg$'),
  envoye_le     timestamptz,
  recu_le       timestamptz,
  recu_par      text check (char_length(recu_par) <= 80),
  confirmations int not null default 0,
  -- L'agence n'est prévenue qu'une fois, même si la confirmation est annulée puis refaite.
  notifie       boolean not null default false,
  relance_le    timestamptz,
  ferme_le      timestamptz,
  expire_le     timestamptz not null default now() + interval '60 days',
  efface_le     timestamptz,
  cree_par      uuid,
  created_at    timestamptz not null default now(),
  constraint envois_argent check ((type in ('facture', 'avoir', 'devis')) = (chemin like 'argent/%'))
);
create index if not exists envois_objet on public.envois (objet_id);

create or replace function public.envois_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' then
    -- Deux fois les 12 premiers signes d'un uuid v4, tous tirés au hasard (la version vient après).
    new.jeton := left(replace(gen_random_uuid()::text, '-', ''), 12) || left(replace(gen_random_uuid()::text, '-', ''), 12);
    new.recu_le := null; new.recu_par := null; new.confirmations := 0; new.notifie := false; new.efface_le := null;
    new.expire_le := least(new.expire_le, now() + interval '60 days');
    new.cree_par := auth.uid();
    new.created_at := now();
  elsif current_user = 'authenticated' then
    -- L'app note l'envoi, la relance et la fermeture. Le reste ne change plus.
    declare
      neuf public.envois := new;
    begin
      new := old;
      new.envoye_le := neuf.envoye_le;
      new.relance_le := neuf.relance_le;
      new.ferme_le := neuf.ferme_le;
      new.destinataire := neuf.destinataire;
    end;
  end if;
  return new;
end $$;
revoke execute on function public.envois_garde() from public, anon, authenticated;
drop trigger if exists envois_garde on public.envois;
create trigger envois_garde before insert or update on public.envois
  for each row execute function public.envois_garde();

alter table public.envois enable row level security;
revoke all on public.envois from anon, authenticated;
grant select, insert, update on public.envois to authenticated;
grant all on public.envois to service_role;
-- Lire, ajouter, noter : personne ne supprime depuis l'app.
drop policy if exists envois_lire on public.envois;
create policy envois_lire on public.envois for select to authenticated
  using ((select public.is_agency()) and (type not in ('facture', 'avoir', 'devis') or (select public.is_founder())));
drop policy if exists envois_ajouter on public.envois;
create policy envois_ajouter on public.envois for insert to authenticated
  with check ((select public.is_agency()) and (type not in ('facture', 'avoir', 'devis') or (select public.is_founder())));
drop policy if exists envois_noter on public.envois;
create policy envois_noter on public.envois for update to authenticated
  using ((select public.is_agency()) and (type not in ('facture', 'avoir', 'devis') or (select public.is_founder())))
  with check ((select public.is_agency()) and (type not in ('facture', 'avoir', 'devis') or (select public.is_founder())));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.envois;
create policy sans_freelance on public.envois as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Le dossier des copies envoyées : privé, PDF et première page en image. L'app y dépose, sans jamais
-- remplacer ni effacer ; « argent/ » est réservé aux fondateurs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('envois', 'envois', false, 26214400, array['application/pdf', 'image/jpeg'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists envois_depot on storage.objects;
create policy envois_depot on storage.objects for insert to authenticated
  with check (bucket_id = 'envois' and (select public.is_agency()) and (name like 'doc/%' or (name like 'argent/%' and (select public.is_founder()))));
drop policy if exists envois_lecture on storage.objects;
create policy envois_lecture on storage.objects for select to authenticated
  using (bucket_id = 'envois' and (select public.is_agency()) and (name like 'doc/%' or (name like 'argent/%' and (select public.is_founder()))));

-- Règles d'accès calculées une fois par requête (sql/2026-12-22-regles-acces-rapides.sql).
-- À garder en DERNIER : le bloc relit toutes les policies créées au-dessus.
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

-- Liens courts (sql/2026-12-29-liens-courts.sql, _shared/lienCourt.ts) :
create table if not exists public.liens_courts (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique,
  type       text not null default 'fichier' check (type in ('fichier', 'gmail', 'instagram')),
  titre      text not null check (char_length(titre) between 1 and 120),
  bucket     text not null default 'documents' check (bucket in ('documents', 'transferts')),
  cible      text not null check (char_length(cible) between 1 and 2000),
  expire_le  timestamptz not null default now() + interval '7 days',
  cree_par   uuid,
  created_at timestamptz not null default now()
);

create or replace function public.liens_courts_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  -- Les 12 premiers signes d'un uuid v4 sont tous tirés au hasard (la version vient après).
  new.code := left(replace(gen_random_uuid()::text, '-', ''), 12);
  new.expire_le := least(new.expire_le, now() + interval '31 days');
  new.cree_par := auth.uid();
  new.created_at := now();
  return new;
end $$;
revoke execute on function public.liens_courts_garde() from public, anon, authenticated;
drop trigger if exists liens_courts_garde on public.liens_courts;
create trigger liens_courts_garde before insert on public.liens_courts
  for each row execute function public.liens_courts_garde();

alter table public.liens_courts enable row level security;
revoke all on public.liens_courts from anon, authenticated;
grant select, insert on public.liens_courts to authenticated;
grant all on public.liens_courts to service_role;
drop policy if exists liens_courts_lire on public.liens_courts;
create policy liens_courts_lire on public.liens_courts for select to authenticated
  using (type = 'fichier' and (select public.is_agency()) and not (select public.is_freelance()));
drop policy if exists liens_courts_creer on public.liens_courts;
create policy liens_courts_creer on public.liens_courts for insert to authenticated
  with check (type = 'fichier' and bucket = 'documents' and (select public.is_agency()) and not (select public.is_freelance()));
-- Règle de toute nouvelle table : jamais pour un freelance (le bloc général est passé avant cette table).
drop policy if exists sans_freelance on public.liens_courts;
create policy sans_freelance on public.liens_courts as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Copie des fichiers dans Google Drive (sql/2026-12-29-copie-fichiers.sql, fonction copie-fichiers) :
-- le registre, les fichiers qui restent à copier et les totaux de Paramètres. Serveur seulement.
-- La tâche de nuit est dans le fichier daté (elle reprend le secret des crons).
create table if not exists public.fichiers_copies (
  id         uuid primary key default gen_random_uuid(),
  cle        text not null unique check (length(cle) between 5 and 1500),
  source     text not null check (source in ('app', 'mail')),
  sens       text not null default 'depose' check (sens in ('depose', 'recu', 'envoye')),
  createur   text,
  marque     text,
  genre      text not null default 'autre',
  nom        text not null default '',
  objet      text,
  dossier    text,
  jour       date,
  mime       text,
  octets     bigint,
  empreinte  text,
  boite      text,
  message    text,
  fil        text,
  drive_id   text,
  etat       text not null check (etat in ('copie', 'doublon', 'video', 'trop_lourd', 'vide', 'echec')),
  essais     integer not null default 0,
  erreur     text,
  recherche  text not null default '',
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now()
);
create index if not exists fichiers_copies_empreinte_idx on public.fichiers_copies (empreinte) where etat = 'copie';
create index if not exists fichiers_copies_dossier_idx on public.fichiers_copies (dossier) where etat = 'copie';
create index if not exists fichiers_copies_message_idx on public.fichiers_copies (message) where message is not null;
create index if not exists fichiers_copies_jour_idx on public.fichiers_copies (jour desc) where etat = 'copie';
create index if not exists documents_path_idx on public.documents (path);

alter table public.fichiers_copies enable row level security;
revoke all on public.fichiers_copies from anon, authenticated;
grant all on public.fichiers_copies to service_role;
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.fichiers_copies;
create policy sans_freelance on public.fichiers_copies as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

drop function if exists public.fichiers_a_copier(integer); -- première version, sans p_chemin
create or replace function public.fichiers_a_copier(p_max integer default 40, p_chemin text default null)
returns table (chemin text, octets bigint, mime text, depose_le timestamptz, createur text, type text, nom text, marque text, essais integer)
language sql stable security definer set search_path = public, pg_temp as $$
  select o.name, nullif(o.metadata->>'size', '')::bigint, o.metadata->>'mimetype', o.created_at,
         coalesce(nullif(d.creator, ''), nullif(p.creator_name, ''), t.createur),
         d.type, coalesce(d.name, t.nom), c.brand, coalesce(f.essais, 0)
    from storage.objects o
    left join public.fichiers_copies f on f.cle = 'app:' || o.name
    -- to_jsonb : la colonne collab_id a été ajoutée après coup (2026-11-27).
    left join lateral (
      select x.creator, x.type, x.name, to_jsonb(x)->>'collab_id' as collab_id
        from public.documents x where x.path = o.name order by x.created_at limit 1
    ) d on true
    left join public.profiles p on o.name like 'creator-uploads/%' and p.user_id::text = split_part(o.name, '/', 2)
    left join lateral (
      select coalesce(nullif(x.creator, ''), case when cardinality(x.creators) = 1 then x.creators[1] end) as createur,
             (select a->>'name' from jsonb_array_elements(case when jsonb_typeof(x.attachments) = 'array' then x.attachments else '[]'::jsonb end) a
               where a->>'path' = o.name limit 1) as nom
        from public.todos x where x.id::text = substring(o.name from 'todo-attachments/([0-9a-f-]{36})/')
    ) t on true
    left join public.collabs c on c.id::text = d.collab_id
   where o.bucket_id = 'documents'
     -- Ni les logos des signatures de mails, ni la mémoire d'Alfred, ni les dossiers vides.
     and o.name !~ '^(signatures|alfred/(historique|dernier))/'
     and o.name !~ '(^|/)\.[^/]*$'
     -- Un contrat pas encore signé est une page de l'app, illisible dans Drive : c'est son PDF signé qui y va.
     and o.name !~ '^contracts/[^/]+\.html?$'
     and (p_chemin is null or o.name = p_chemin)
     and (f.cle is null or (f.etat = 'echec' and f.essais < 5 and f.maj_le < now() - interval '20 hours'))
   order by coalesce(f.essais, 0), o.created_at, o.name
   limit greatest(1, least(coalesce(p_max, 40), 500));
$$;
revoke all on function public.fichiers_a_copier(integer, text) from public, anon, authenticated;
grant execute on function public.fichiers_a_copier(integer, text) to service_role;

create or replace function public.copie_fichiers_bilan() returns jsonb
  language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'fichiers', count(*) filter (where etat = 'copie'),
    'videos', count(*) filter (where etat = 'video'),
    'videosOctets', coalesce(sum(octets) filter (where etat = 'video'), 0),
    'echecs', count(*) filter (where etat in ('echec', 'trop_lourd')),
    'restants', (select count(*) from public.fichiers_a_copier(500)),
    'etat', (select (m.a::jsonb)->'copieFichiers' from public.module_rows m
              where m.module = '__app_state__' and coalesce(m.a, '') <> '' order by m.created_at desc limit 1))
  from public.fichiers_copies;
$$;
revoke all on function public.copie_fichiers_bilan() from public, anon, authenticated;
grant execute on function public.copie_fichiers_bilan() to service_role;

-- « Voir dans Drive » : pour un fondateur, où est chaque fichier de l'app dans Drive, par chemin et par
-- document. Vide pour tout autre compte.
create or replace function public.liens_drive() returns jsonb
  language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_object_agg(k.cle, f.drive_id), '{}'::jsonb)
    from public.fichiers_copies f
    cross join lateral (
      select substr(f.cle, 5) as cle
      union
      select d.id::text from public.documents d where d.path = substr(f.cle, 5)
    ) k
   where f.source = 'app' and f.etat in ('copie', 'doublon') and f.drive_id is not null and (select public.is_founder());
$$;
revoke all on function public.liens_drive() from public, anon;
grant execute on function public.liens_drive() to authenticated, service_role;

-- Espace créateur › Accueil › « Mails envoyés pour toi » (sql/2026-12-30-mails-pour-createur.sql) :
-- combien de mails l'agence a envoyés pour lui, à combien de marques, combien ont répondu, sur 30 et
-- 7 jours. Que des nombres : ni marque, ni adresse, ni objet. Un créateur n'a que les siens, l'agence
-- passe un nom, un freelance n'a rien.
create or replace function public.creator_mails_envoyes(p_creator text default null)
returns jsonb
language sql stable security definer
set search_path to 'public', 'pg_temp'
as $$
  with noms as (
    -- Minuscules, sans accents, un seul espace : « Zoé  Martin » et « zoe martin » sont la même personne.
    select c.name, btrim(regexp_replace(lower(regexp_replace(normalize(coalesce(c.name, ''), NFD), '[̀-ͯ]', '', 'g')), '\s+', ' ', 'g')) as n
      from public.creators c
  ), moi as (
    select x.*, split_part(x.n, ' ', 1) as prenom
      from noms x
     where x.n <> ''
       and lower(btrim(x.name)) = lower(btrim(case when public.is_agency() then coalesce(p_creator, '') else coalesce(public.my_creator(), '') end))
     limit 1
  ), motif as (
    select '\m(' || regexp_replace(m.n, '([.*+?^${}()|\[\]\\])', '\\\1', 'g')
           || case when length(m.prenom) >= 3 and m.prenom ~ '^[[:alpha:]-]+$'
                    and not exists (select 1 from noms a where a.n <> m.n and m.prenom = any (string_to_array(a.n, ' ')))
                   then '|' || m.prenom else '' end
           || ')\M' as re,
           -- Les adresses de tous les créateurs : jamais une marque contactée, ni la réponse d'une marque.
           array(select lower(btrim(x.a)) from (
                   select c.email from public.creators c union select c.email_pro from public.creators c
                   union select s.alias from public.creator_mail_settings s
                   union select unnest(s.aliases) from public.creator_mail_settings s) x(a)
                  where btrim(coalesce(x.a, '')) <> '') as createurs
      from moi m
  ), envois as (
    -- Une ligne par destinataire : les lignes d'un même mail ont le même fil et le même instant.
    select coalesce(e.thread_id, e.id::text) as fil, e.thread_id, e.created_at,
           -- La marque : le domaine de l'adresse, ou l'adresse entière chez Gmail, Orange…
           case when split_part(d.a, '@', 2) ~ '^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|orange|wanadoo|free|laposte|sfr|bbox|neuf|numericable|proton|protonmail|gmx)\.'
                then d.a else split_part(d.a, '@', 2) end as marque
      from motif, public.email_activity e, lateral (select lower(btrim(coalesce(e.contact_email, ''))) as a) d
     where e.direction = 'out' and e.created_at >= now() - interval '30 days'
       and d.a like '%_@_%' and d.a not like '%@ttpcreators.pro' and d.a <> all (motif.createurs)
       and lower(regexp_replace(normalize(coalesce(e.subject, ''), NFD), '[̀-ͯ]', '', 'g')) ~ motif.re
  ), suivis as (
    select v.*, exists (
             select 1 from public.email_activity r
              where r.direction = 'in' and r.thread_id = v.thread_id and r.created_at > v.created_at
                and coalesce(r.source, '') not in ('inbox-rebond', 'inbox-douteux')
                and lower(btrim(coalesce(r.contact_email, ''))) not like '%@ttpcreators.pro'
                and lower(btrim(coalesce(r.contact_email, ''))) <> all (motif.createurs)
                and coalesce(r.subject, '') !~* '(r[ée]ponse auto|automatic reply|auto[- ]?reply|out of office|absen[ct]|abwesen|fuori sede|fuera de (la )?oficina)'
           ) as repondu
      from envois v, motif
  )
  select jsonb_build_object(
           'j30', jsonb_build_object('mails', count(distinct (fil, created_at)), 'marques', count(distinct marque),
                                     'reponses', count(distinct marque) filter (where repondu)),
           'j7', jsonb_build_object('mails', count(distinct (fil, created_at)) filter (where recent), 'marques', count(distinct marque) filter (where recent),
                                    'reponses', count(distinct marque) filter (where recent and repondu)))
    from (select *, created_at >= now() - interval '7 days' as recent from suivis) t;
$$;
revoke all on function public.creator_mails_envoyes(text) from public, anon;
grant execute on function public.creator_mails_envoyes(text) to authenticated;

-- ============================================================================
-- L'APP PLUS RAPIDE (Marc, 30/12/2026 : « l'app mobile est lente ») : relançable sans risque
-- ----------------------------------------------------------------------------
-- 1. compteurs_tables() : dit quelles tables ont été écrites, sans rien en montrer. L'app ne relit
--    alors que celles-là (src/lib/lectures.ts), au lieu d'une soixantaine de listes à chaque tour.
-- 2. Les règles d'accès « réservé à l'agence » étaient recalculées à CHAQUE ligne lue (168 ms pour
--    compter 2 928 mails). Écrites « (select ...) », elles le sont une fois par requête. Personne ne
--    voit ni n'écrit rien de plus qu'avant : c'est la même question, posée une seule fois.
-- ============================================================================

-- ── 1. Les compteurs ──
-- Une empreinte par table, qui change à chaque ajout, modification ou suppression : ni nombre de
-- lignes, ni contenu. Un créateur n'a pas les tables des agents ; un freelance, un visiteur ou un compte
-- sans rôle, rien.
create or replace function public.compteurs_tables()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select case when not (select public.is_agency()) and coalesce((select public.my_creator()), '') = '' then null else (
    select jsonb_object_agg(s.schemaname || '.' || s.relname,
                            left(md5((s.n_tup_ins + s.n_tup_upd + s.n_tup_del)::text || (select auth.uid())::text), 10))
      from pg_catalog.pg_stat_all_tables s
     where s.schemaname = 'public' or (s.schemaname = 'agent' and (select public.is_agency()))
  ) end;
$$;
revoke all on function public.compteurs_tables() from public, anon;
grant execute on function public.compteurs_tables() to authenticated;

-- ── 2. Les règles d'accès, calculées une fois par requête ──
do $$
declare
  p record;
  seule constant text := '^(public\.)?is_(agency|founder)\(\)$';
begin
  for p in
    select schemaname, tablename, policyname, qual, with_check from pg_policies
     where schemaname in ('public', 'agent') and (qual ~ seule or with_check ~ seule)
  loop
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
      || case when p.qual ~ seule then ' using ((select public.' || regexp_replace(p.qual, '^public\.', '') || '))' else '' end
      || case when p.with_check ~ seule then ' with check ((select public.' || regexp_replace(p.with_check, '^public\.', '') || '))' else '' end;
  end loop;
end $$;

-- ── Qui a ouvert les liens envoyés : media kits et pages de vente (sql/2027-01-01-suivi-liens.sql) ──
-- Un code au hasard par adresse, ses pages envoyées et ses ouvertures. Écrit par le serveur ; lu par l'agence.
create table if not exists public.suivi_contacts (
  code       text primary key check (code ~ '^[0-9a-f]{12}$'),
  email      text not null unique check (email = lower(email) and char_length(email) between 3 and 320),
  refus_le   timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.suivi_envois (
  code      text not null references public.suivi_contacts(code) on delete cascade,
  page      text not null check (page ~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$'),
  envoye_le timestamptz not null default now(),
  primary key (code, page, envoye_le)
);
create index if not exists suivi_envois_date on public.suivi_envois (envoye_le desc);
create index if not exists suivi_envois_page on public.suivi_envois (page);

create table if not exists public.suivi_ouvertures (
  code      text not null references public.suivi_contacts(code) on delete cascade,
  page      text not null check (page ~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$'),
  -- La demi-heure : deux ouvertures rapprochées n'en font qu'une.
  tranche   bigint not null,
  ouvert_le timestamptz not null default now(),
  primary key (code, page, tranche)
);
create index if not exists suivi_ouvertures_date on public.suivi_ouvertures (ouvert_le desc);

-- Droits : l'agence lit, le serveur écrit. Ni créateur, ni freelance, ni visiteur.
alter table public.suivi_contacts enable row level security;
alter table public.suivi_envois enable row level security;
alter table public.suivi_ouvertures enable row level security;
revoke all on public.suivi_contacts, public.suivi_envois, public.suivi_ouvertures from anon, authenticated;
grant select on public.suivi_contacts, public.suivi_envois, public.suivi_ouvertures to authenticated;
grant all on public.suivi_contacts, public.suivi_envois, public.suivi_ouvertures to service_role;
drop policy if exists suivi_contacts_lire on public.suivi_contacts;
create policy suivi_contacts_lire on public.suivi_contacts for select to authenticated using ((select public.is_agency()));
drop policy if exists suivi_envois_lire on public.suivi_envois;
create policy suivi_envois_lire on public.suivi_envois for select to authenticated using ((select public.is_agency()));
drop policy if exists suivi_ouvertures_lire on public.suivi_ouvertures;
create policy suivi_ouvertures_lire on public.suivi_ouvertures for select to authenticated using ((select public.is_agency()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.suivi_contacts;
create policy sans_freelance on public.suivi_contacts as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.suivi_envois;
create policy sans_freelance on public.suivi_envois as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.suivi_ouvertures;
create policy sans_freelance on public.suivi_ouvertures as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Le code d'une adresse (créé au besoin), juste avant l'envoi. null : elle a refusé. Serveur seulement.
create or replace function public.suivi_code(p_email text) returns text
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  e text := lower(btrim(coalesce(p_email, '')));
  c text;
  r timestamptz;
begin
  if e !~ '^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$' or char_length(e) > 320 then return null; end if;
  -- Les 12 premiers signes d'un uuid v4 : tous tirés au hasard.
  insert into public.suivi_contacts (code, email)
    values (left(replace(gen_random_uuid()::text, '-', ''), 12), e)
    on conflict (email) do nothing;
  select code, refus_le into c, r from public.suivi_contacts where email = e;
  return case when r is null then c end;
end $$;
revoke all on function public.suivi_code(text) from public, anon, authenticated;
grant execute on function public.suivi_code(text) to service_role;

-- Le mail est parti avec ces pages. Serveur seulement. Fait aussi le ménage des 13 mois.
create or replace function public.suivi_envoi(p_code text, p_pages text[]) returns void
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.suivi_envois (code, page)
    select c.code, p.page
      from public.suivi_contacts c, (select distinct unnest(p_pages[1:20]) as page) p
     where c.code = p_code and c.refus_le is null and p.page ~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$'
    on conflict do nothing;
  delete from public.suivi_contacts c
   where c.refus_le is null and c.created_at < now() - interval '13 months'
     and not exists (select 1 from public.suivi_envois l where l.code = c.code and l.envoye_le >= now() - interval '13 months')
     and not exists (select 1 from public.suivi_ouvertures o where o.code = c.code and o.ouvert_le >= now() - interval '13 months');
end $$;
revoke all on function public.suivi_envoi(text, text[]) from public, anon, authenticated;
grant execute on function public.suivi_envoi(text, text[]) to service_role;

-- La page est ouverte (appelée par le site et la page de vente). Ne répond jamais rien : un code
-- inconnu, un refus ou un excès ne se voient pas. 40 ouvertures par code et par jour au plus.
create or replace function public.lien_ouvert(p_code text, p_page text) returns void
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(p_code, '') !~ '^[0-9a-f]{12}$' or coalesce(p_page, '') !~ '^(mediakit/[a-z0-9-]{1,80}|proposition/[0-9a-f]{12})$' then return; end if;
  if not exists (select 1 from public.suivi_contacts where code = p_code and refus_le is null) then return; end if;
  -- Une vraie page : déjà envoyée à quelqu'un, ou le media kit d'un créateur. Personne n'invente un nom de page.
  if not exists (select 1 from public.suivi_envois where page = p_page)
     and not exists (select 1 from public.creators where 'mediakit/' || lower(coalesce(nullif(mediakit->>'slug', ''), split_part(btrim(name), ' ', 1))) = p_page) then return; end if;
  if (select count(*) from public.suivi_ouvertures where code = p_code and ouvert_le > now() - interval '1 day') >= 40 then return; end if;
  insert into public.suivi_ouvertures (code, page, tranche)
    values (p_code, p_page, floor(extract(epoch from now()) / 1800)::bigint)
    on conflict do nothing;
end $$;
revoke all on function public.lien_ouvert(text, text) from public, anon, authenticated;
grant execute on function public.lien_ouvert(text, text) to anon, authenticated, service_role;

-- La personne refuse : tout ce qui a été compté s'efface, et ses prochains liens partent sans code.
-- Serveur seulement (page de vente), ou à la main après un mail :
--   select public.lien_refus(code) from public.suivi_contacts where email = 'adresse@exemple.fr';
create or replace function public.lien_refus(p_code text) returns void
  language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce(p_code, '') !~ '^[0-9a-f]{12}$' then return; end if;
  update public.suivi_contacts set refus_le = coalesce(refus_le, now()) where code = p_code;
  delete from public.suivi_ouvertures where code = p_code;
  delete from public.suivi_envois where code = p_code;
end $$;
revoke all on function public.lien_refus(text) from public, anon, authenticated;
grant execute on function public.lien_refus(text) to service_role;

-- Une ligne par contact et par page : envoyée quand, ouverte ou non, combien de fois. Une page ouverte
-- sans avoir été envoyée (un créateur vu depuis le media kit de l'agence) a aussi sa ligne.
-- security_invoker : les règles d'accès des tables s'appliquent à celui qui lit.
drop view if exists public.suivi_resume;
create view public.suivi_resume with (security_invoker = true) as
  with e as (select code, page, min(envoye_le) as premier_envoi, max(envoye_le) as dernier_envoi, count(*)::int as envois
               from public.suivi_envois group by code, page),
       o as (select code, page, count(*)::int as ouvertures, min(ouvert_le) as premiere, max(ouvert_le) as derniere
               from public.suivi_ouvertures group by code, page)
  select c.email, page, e.premier_envoi, e.dernier_envoi, coalesce(e.envois, 0) as envois,
         coalesce(o.ouvertures, 0) as ouvertures, o.premiere, o.derniere
    from e full join o using (code, page) join public.suivi_contacts c using (code);
revoke all on public.suivi_resume from anon, authenticated;
grant select on public.suivi_resume to authenticated, service_role;

-- Le bilan d'une période, calculé d'un seul coup par la base : l'app et l'outil ouvertures_liens lisent
-- les mêmes chiffres. Période : du p_du inclus au p_au exclu.
--   envois  : les personnes à qui un lien est parti pendant la période. « Ont ouvert » : après cet envoi,
--             même des mois plus tard. Une personne compte une fois, quel que soit le nombre de mails.
--   visites : ce qui a été ouvert pendant la période, même envoyé avant.
-- p_page : « mediakit/agence », « mediakit/ana » (et « ana-… »), ou « proposition ».
-- Avec les droits de celui qui appelle : un créateur ou un freelance ne reçoit que des zéros.
create or replace function public.suivi_bilan(p_du timestamptz, p_au timestamptz, p_email text default null, p_page text default null, p_ouvert boolean default null, p_limite int default 60)
  returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp
  -- Le calcul s'adapte à chaque période : sans ce réglage, une année de mails prenait plus d'une minute.
  set plan_cache_mode = force_custom_plan as $$
begin
  return (
  with envois as materialized (
    select e.code, c.email, e.page, e.envoye_le
      from public.suivi_envois e join public.suivi_contacts c on c.code = e.code
     where e.envoye_le >= p_du and e.envoye_le < p_au
       and (p_email is null or c.email = lower(btrim(p_email)))
       and (p_page is null or e.page = p_page or e.page like p_page || '-%' or e.page like p_page || '/%')
  ), personnes as materialized (
    select code, email, min(envoye_le) as premier, max(envoye_le) as dernier from envois group by code, email
  ), ouvertures as materialized (
    select o.code, o.page, count(*)::int as fois, min(o.ouvert_le) as premiere, max(o.ouvert_le) as derniere
      from public.suivi_ouvertures o join personnes p on p.code = o.code and o.ouvert_le >= p.premier
     where p_page is null or o.page = p_page or o.page like p_page || '-%' or o.page like p_page || '/%'
     group by o.code, o.page
  ), ouvreurs as materialized (
    select code, sum(fois)::int as fois, min(premiere) as premiere, max(derniere) as derniere from ouvertures group by code
  ), paires as materialized (
    select code, page, min(envoye_le) as premier_envoi, max(envoye_le) as dernier_envoi, count(*)::int as envois from envois group by code, page
  ), pages as (
    select page, count(*)::int as recues, count(o.code)::int as ouvertes from paires left join ouvertures o using (code, page) group by page
  ), semaines as (
    select date_trunc('week', p.premier at time zone 'Europe/Paris')::date as lundi, count(*)::int as personnes, count(o.code)::int as ont_ouvert
      from personnes p left join ouvreurs o using (code) group by 1
  ), choisies as materialized (
    select p.*, o.fois, o.derniere from personnes p left join ouvreurs o using (code)
     where p_ouvert is null or p_ouvert = (o.code is not null)
     order by o.derniere desc nulls last, p.dernier desc, p.email limit greatest(0, least(coalesce(p_limite, 60), 1000))
  ), lignes as (
    select ch.email, ch.derniere as vu, ch.dernier, x.page, x.premier_envoi, x.dernier_envoi, x.envois, 0 as fois, null::timestamptz as premiere, null::timestamptz as derniere
      from choisies ch join paires x using (code)
    union all
    select ch.email, ch.derniere, ch.dernier, y.page, null, null, 0, y.fois, y.premiere, y.derniere
      from choisies ch join ouvertures y using (code)
  ), fusion as (
    select email, vu, dernier, page, max(premier_envoi) as premier_envoi, max(dernier_envoi) as dernier_envoi, max(envois) as envois,
           max(fois) as fois, max(premiere) as premiere, max(derniere) as derniere
      from lignes group by email, vu, dernier, page
  ), detail as (
    select email, vu as derniere, dernier, jsonb_agg(jsonb_build_object('email', email, 'page', page, 'premier_envoi', premier_envoi, 'dernier_envoi', dernier_envoi,
             'envois', envois, 'ouvertures', fois, 'premiere', premiere, 'derniere', derniere) order by derniere desc nulls last, page) as pages
      from fusion group by email, vu, dernier
  ), passage as materialized (
    select c.email, o.page, count(*)::int as fois, max(o.ouvert_le) as derniere
      from public.suivi_ouvertures o join public.suivi_contacts c on c.code = o.code
     where o.ouvert_le >= p_du and o.ouvert_le < p_au
       and (p_email is null or c.email = lower(btrim(p_email)))
       and (p_page is null or o.page = p_page or o.page like p_page || '-%' or o.page like p_page || '/%')
     group by c.email, o.page
  )
  select jsonb_build_object(
    'mails', (select count(*) from (select distinct code, envoye_le from envois) m),
    'personnes', (select count(*) from personnes),
    'ont_ouvert', (select count(*) from ouvreurs),
    'sous_7_jours', (select count(*) from ouvreurs o join personnes p using (code) where o.premiere < p.premier + interval '7 days'),
    'pages', (select coalesce(jsonb_agg(to_jsonb(x) order by x.recues desc, x.page), '[]') from pages x),
    'semaines', (select coalesce(jsonb_agg(to_jsonb(x) order by x.lundi), '[]') from semaines x),
    'liste', (select coalesce(jsonb_agg(d.pages order by d.derniere desc nulls last, d.dernier desc, d.email), '[]') from detail d),
    'visites', (select jsonb_build_object('personnes', count(distinct email), 'fois', coalesce(sum(fois), 0)) from passage),
    'visites_liste', (select coalesce(jsonb_agg(to_jsonb(x) order by x.derniere desc, x.email, x.page), '[]') from (select * from passage order by derniere desc, email, page limit greatest(0, least(coalesce(p_limite, 60), 1000))) x)
  )
  );
end $$;
revoke all on function public.suivi_bilan(timestamptz, timestamptz, text, text, boolean, int) from public, anon, authenticated;
grant execute on function public.suivi_bilan(timestamptz, timestamptz, text, text, boolean, int) to authenticated, service_role;

-- ============================================================================
-- DES ÉCHANGES PLUS RAPIDES ENTRE L'APP IPHONE ET LA WEBAPP (31/12/2026) : relançable sans risque
-- ----------------------------------------------------------------------------
-- Postgres ne publie ses compteurs (compteurs_tables, juste au-dessus) qu'une dizaine de secondes après
-- une écriture. Chaque écriture les fait publier tout de suite : un changement arrive sur l'autre appareil
-- en 10 secondes au plus, au lieu de 20. Aucune donnée, aucun droit et aucune règle d'accès ne changent.
-- Reste après la création de toutes les tables : une table oubliée ici attend 20 secondes, rien de plus.
-- ============================================================================
create or replace function public.compter_tout_de_suite()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_catalog.pg_stat_force_next_flush();
  return null;
exception when others then
  return null;
end;
$$;
revoke all on function public.compter_tout_de_suite() from public, anon, authenticated;

do $$
declare
  t record;
begin
  -- Une table occupée plus de 5 secondes : tout s'arrête sans rien changer, il suffit de relancer.
  perform set_config('lock_timeout', '5s', true);
  for t in
    select n.nspname, c.relname
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'r' and n.nspname in ('public', 'agent')
     order by 1, 2
  loop
    execute format('drop trigger if exists zz_compter_tout_de_suite on %I.%I', t.nspname, t.relname);
    execute format('create trigger zz_compter_tout_de_suite after insert or update or delete on %I.%I for each statement execute function public.compter_tout_de_suite()', t.nspname, t.relname);
  end loop;
end $$;

-- Mails, réponses et collabs par créateur (sql/2027-01-01-mails-par-createur.sql) : page Objectifs et Alfred.
create or replace function public.mails_par_createur(p_jours int default 90)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with borne as (select now() - make_interval(days => least(greatest(coalesce(p_jours, 90), 7), 365)) as depuis),
roster as (
  select name, btrim(regexp_replace(regexp_replace(normalize(lower(name), NFD), '[\u0300-\u036f]', '', 'g'), '[^a-z0-9 -]+', ' ', 'g')) as plie,
         nullif(regexp_replace(lower(coalesce(handle, '')), '[^a-z0-9._]+', '', 'g'), '') as compte
  from creators
),
-- Le prénom seul s'il n'y en a qu'un au roster, sinon le nom entier ; ou le @.
mots as (
  select name, plie,
         '(^|[^a-z0-9@._-])' || case when length(split_part(plie, ' ', 1)) >= 3 and count(*) over (partition by split_part(plie, ' ', 1)) = 1 then split_part(plie, ' ', 1) else plie end || '(?![a-z0-9_@-])'
         || coalesce('|@' || replace(compte, '.', '\.') || '(?![a-z0-9_])', '') as motif
  from roster where plie <> ''
),
partis as (
  select lower(a.contact_email) as adresse, a.thread_id as fil, a.created_at as le,
         regexp_replace(normalize(lower(coalesce(a.subject, '')), NFD), '[\u0300-\u036f]', '', 'g') as objet,
         row_number() over (partition by a.thread_id order by a.created_at) as rang,
         lower(a.contact_email) in (select lower(c.email) from creator_pool c where c.email is not null) as recrue
  from email_activity a, borne
  where a.direction = 'out' and a.created_at >= borne.depuis and a.thread_id is not null and a.contact_email is not null
    and lower(a.contact_email) not like '%@ttpcreators.pro'
),
fils as (
  select p.fil, min(p.le) as le, count(distinct p.le) as mails, max(p.objet) filter (where p.rang = 1) as objet, array_agg(distinct p.adresse) as adresses, bool_or(p.recrue) as recrue
  from partis p group by p.fil
),
prospection as (
  select f.* from fils f
  where f.objet !~ '^\s*(re|rép|rep|tr|fwd?|fw|aw)\s*:'
    and f.objet !~ '^\s*(tes|ton|ta|vos|your) (collab|partenariat|video|compte|contenu|reel|post)'
    and not f.recrue
    and not exists (select 1 from email_activity i where i.thread_id = f.fil and i.direction = 'in' and i.created_at < f.le)
),
proposes as (select m.name, p.* from prospection p join mots m on p.objet ~ m.motif),
contacts_par as (
  select name, adresses[1] as adresse, min(le) as le, sum(mails) as mails, array_agg(fil) as fils
  from proposes group by name, adresses[1]
),
recues as (
  select c.name, c.adresse, jsonb_agg(jsonb_build_object('objet', i.subject, 'extrait', left(i.snippet, 220), 'de', i.contact_email, 'le', i.created_at) order by i.created_at) as messages
  from contacts_par c
  join email_activity i on i.thread_id = any (c.fils) and i.direction = 'in' and i.created_at > c.le
   and i.source is distinct from 'inbox-rebond' and i.source is distinct from 'inbox-douteux'
  group by c.name, c.adresse
)
select jsonb_build_object(
  'depuis', (select depuis from borne),
  'sans_nom', (select count(*) from prospection p where not exists (select 1 from mots m where p.objet ~ m.motif)),
  'createurs', coalesce((
    select jsonb_agg(jsonb_build_object(
      'nom', m.name,
      'contacts', coalesce((select jsonb_agg(jsonb_build_object('a', c.adresse, 'le', c.le, 'mails', c.mails, 'recus', r.messages) order by c.le)
                            from contacts_par c left join recues r on r.name = c.name and r.adresse = c.adresse where c.name = m.name), '[]'::jsonb),
      'collabs', (select count(*) from collabs k, borne where k.created_at >= borne.depuis and position(m.plie in regexp_replace(normalize(lower(coalesce(k.creator, '')), NFD), '[\u0300-\u036f]', '', 'g')) > 0),
      'discussions', (select count(*) from prospects d where d.collab_id is null and d.stage ~* 'n.gociation' and position(m.plie in regexp_replace(normalize(lower(coalesce(d.creator, '')), NFD), '[\u0300-\u036f]', '', 'g')) > 0)
    ) order by m.name) from mots m), '[]'::jsonb)
);
$$;

revoke all on function public.mails_par_createur(int) from public, anon;
grant execute on function public.mails_par_createur(int) to authenticated, service_role;

-- Dossier privé et relevés de chaque créateur, fondateurs seulement (sql/2027-01-01-dossiers-createurs.sql).
create table if not exists public.dossiers_createurs (
  creator_id uuid primary key references public.creators(id) on delete cascade,
  contenu    jsonb not null default '{}'::jsonb check (pg_column_size(contenu) < 100000),
  version    int not null default 1,
  maj_par    text check (maj_par is null or char_length(maj_par) <= 80),
  maj_le     timestamptz not null default now()
);
create table if not exists public.releves_createurs (
  id         uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.creators(id) on delete cascade,
  reseau     text not null check (reseau in ('instagram', 'tiktok', 'youtube')),
  -- Le nom exact : une vue, un compte touché et une interaction ne se mélangent jamais.
  chiffre    text not null check (chiffre in ('abonnes', 'vues_habituelles', 'vues', 'comptes_touches', 'interactions', 'partages', 'enregistrements', 'vues_story', 'public')),
  valeur     numeric check (valeur is null or valeur >= 0),
  -- Pour « public » : { ages: [{nom, pct}], villes: [...], pays: [...], femmes, hommes }.
  detail     jsonb check (detail is null or pg_column_size(detail) < 8000),
  -- La période écrite sur la capture (« 30 jours ») ; vide : le chiffre du jour.
  periode    text check (periode is null or char_length(periode) <= 40),
  releve_le  date not null,
  capture    text check (capture is null or char_length(capture) <= 300),
  saisi_par  text check (saisi_par is null or char_length(saisi_par) <= 80),
  created_at timestamptz not null default now(),
  check (valeur is not null or detail is not null)
);
create index if not exists releves_createurs_idx on public.releves_createurs (creator_id, chiffre, releve_le desc);

-- `version` avance à chaque écriture : deux personnes qui modifient le même dossier ne s'effacent pas.
create or replace function public.dossiers_createurs_garde() returns trigger
  language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'UPDATE' then new.version := old.version + 1; end if;
  new.maj_le := now();
  return new;
end $$;
revoke execute on function public.dossiers_createurs_garde() from public, anon, authenticated;
drop trigger if exists dossiers_createurs_garde on public.dossiers_createurs;
create trigger dossiers_createurs_garde before insert or update on public.dossiers_createurs
  for each row execute function public.dossiers_createurs_garde();

alter table public.dossiers_createurs enable row level security;
alter table public.releves_createurs enable row level security;
revoke all on public.dossiers_createurs, public.releves_createurs from anon, authenticated;
grant select, insert, update, delete on public.dossiers_createurs, public.releves_createurs to authenticated;
grant all on public.dossiers_createurs, public.releves_createurs to service_role;
drop policy if exists dossiers_createurs_fondateurs on public.dossiers_createurs;
create policy dossiers_createurs_fondateurs on public.dossiers_createurs for all to authenticated
  using ((select public.is_founder())) with check ((select public.is_founder()));
drop policy if exists releves_createurs_fondateurs on public.releves_createurs;
create policy releves_createurs_fondateurs on public.releves_createurs for all to authenticated
  using ((select public.is_founder())) with check ((select public.is_founder()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.dossiers_createurs;
create policy sans_freelance on public.dossiers_createurs as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.releves_createurs;
create policy sans_freelance on public.releves_createurs as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- ============================================================================
-- 2027-01-01 : les appels de Marc (Duo Calls App), résumé et texte entier, lus par deux comptes seulement.
-- ----------------------------------------------------------------------------
-- `appels_resumes` : le compte rendu (l'essentiel, décidé, à faire, à savoir, pas tranché, à vérifier, la suite), déposé par Alfred.
-- `appels_textes` : le texte entier et le débrief de Marc, envoyés par le programme de l'iMac. Il part avec son résumé.
-- `chercher_appels` : les appels dont le texte contient ces mots, et les passages. Mêmes droits que la table.
-- `appels_lecteurs` : les comptes qui ont le droit de les lire, Marc et Gianni. Trois comptes ont le niveau
--   fondateur : ce niveau ne suffit donc pas. La liste ne se lit et ne se change que dans le SQL Editor.
-- L'app lit seulement. Rien pour un membre, un créateur, un freelance, un visiteur ou l'autre fondateur.
-- Ajoute trois tables et deux fonctions. Aucune donnée existante ne change. Relançable sans risque.
-- ============================================================================
create table if not exists public.appels_lecteurs (
  user_id uuid primary key references public.profiles(user_id) on delete cascade
);
create table if not exists public.appels_resumes (
  -- L'identifiant de l'appel dans Duo Calls App : un appel repris remplace son résumé.
  id         uuid primary key,
  contact    text not null check (char_length(contact) between 1 and 120),
  type       text not null constraint appels_resumes_type_check check (type in ('createur', 'marque', 'interne')),
  creator_id uuid references public.creators(id) on delete set null,
  contact_id uuid references public.contacts(id) on delete set null,
  marque     text check (marque is null or char_length(marque) <= 120),
  jour       date not null,
  heure      text check (heure is null or heure ~ '^\d{2}:\d{2}$'),
  duree_min  int check (duree_min is null or duree_min between 0 and 1440),
  presents   text check (presents is null or char_length(presents) <= 300),
  -- L'essentiel, en quelques phrases.
  resume     text not null check (char_length(resume) between 1 and 4000),
  -- Le reste du compte rendu : [{ a: "12:40", texte }], et [{ a, qui, quoi, pour }] pour ce qui est à faire.
  decide      jsonb not null default '[]'::jsonb check (jsonb_typeof(decide) = 'array' and pg_column_size(decide) < 20000),
  promesses   jsonb not null default '[]'::jsonb check (jsonb_typeof(promesses) = 'array' and pg_column_size(promesses) < 20000),
  a_savoir    jsonb not null default '[]'::jsonb check (jsonb_typeof(a_savoir) = 'array' and pg_column_size(a_savoir) < 20000),
  pas_tranche jsonb not null default '[]'::jsonb check (jsonb_typeof(pas_tranche) = 'array' and pg_column_size(pas_tranche) < 20000),
  a_verifier  jsonb not null default '[]'::jsonb check (jsonb_typeof(a_verifier) = 'array' and pg_column_size(a_verifier) < 20000),
  ensuite     text check (ensuite is null or char_length(ensuite) <= 400),
  -- Les marques à démarcher : [{ marque, de }], « de » disant qui en a parlé (createur, marc ou autre).
  pistes     jsonb not null default '[]'::jsonb check (jsonb_typeof(pistes) = 'array' and pg_column_size(pistes) < 8000),
  partiel    boolean not null default false,
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now()
);
-- Le texte, dans une table à part : une liste d'appels ne le lit jamais par mégarde.
create table if not exists public.appels_textes (
  id        uuid primary key references public.appels_resumes(id) on delete cascade,
  texte     text check (texte is null or char_length(texte) <= 1000000),
  debrief   text check (debrief is null or char_length(debrief) <= 20000),
  -- Ce qui manque, en une phrase (« la voix de Nova manque à partir de 2:34 ») ; null : appel complet.
  manque    text check (manque is null or char_length(manque) <= 300),
  maj_le    timestamptz not null default now(),
  -- Sans accents ni majuscules, pour la recherche.
  recherche text generated always as (lower(regexp_replace(normalize(coalesce(debrief, '') || E'\n' || coalesce(texte, ''), NFD), '[\u0300-\u036f]', '', 'g'))) stored,
  check (texte is not null or debrief is not null)
);
create index if not exists appels_resumes_jour_idx on public.appels_resumes (jour desc, heure desc);
create index if not exists appels_resumes_createur_idx on public.appels_resumes (creator_id) where creator_id is not null;
create index if not exists appels_resumes_contact_idx on public.appels_resumes (contact_id) where contact_id is not null;

-- Ce compte peut-il lire les appels ? Dans la liste, et toujours fondateur (un accès retiré ferme tout).
create or replace function public.lit_appels() returns boolean
  language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.appels_lecteurs l join public.profiles p on p.user_id = l.user_id
    where l.user_id = (select auth.uid()) and p.role = 'agency' and p.agency_role = 'founder'
  );
$$;
revoke all on function public.lit_appels() from public, anon;
grant execute on function public.lit_appels() to authenticated, service_role;

-- Les appels dont le texte ou le débrief contient tous ces mots, avec quatre passages au plus (« [12:40] … »).
-- Droits de celui qui cherche (security invoker) : un autre compte ne trouve rien.
create or replace function public.chercher_appels(p_mots text) returns table (id uuid, extraits text[])
  language sql stable security invoker set search_path = '' as $$
  with cherche as (
    select array_agg(distinct m) as mots
    from regexp_split_to_table(lower(regexp_replace(normalize(left(coalesce(p_mots, ''), 120), NFD), '[\u0300-\u036f]', '', 'g')), '[^a-z0-9]+') m
    where char_length(m) >= 2
  )
  select t.id, coalesce((
    select array_agg(x.ligne order by x.n) from (
      select left(l.ligne, 300) as ligne, l.n
      from regexp_split_to_table(t.texte, E'\n') with ordinality l(ligne, n)
      cross join lateral (
        select count(*) as trouves from unnest(c.mots) m
        where strpos(lower(regexp_replace(normalize(l.ligne, NFD), '[\u0300-\u036f]', '', 'g')), m) > 0
      ) k
      where l.ligne like '[%' and k.trouves > 0
      order by k.trouves desc, l.n limit 4
    ) x), '{}')
  from public.appels_textes t, cherche c
  where cardinality(c.mots) > 0 and not exists (select 1 from unnest(c.mots) m where strpos(t.recherche, m) = 0);
$$;
revoke all on function public.chercher_appels(text) from public, anon;
grant execute on function public.chercher_appels(text) to authenticated, service_role;

alter table public.appels_lecteurs enable row level security;
alter table public.appels_resumes enable row level security;
alter table public.appels_textes enable row level security;
revoke all on public.appels_lecteurs, public.appels_resumes, public.appels_textes from anon, authenticated;
grant select on public.appels_resumes, public.appels_textes to authenticated;
grant all on public.appels_lecteurs, public.appels_resumes, public.appels_textes to service_role;
drop policy if exists appels_resumes_lecteurs on public.appels_resumes;
create policy appels_resumes_lecteurs on public.appels_resumes for select to authenticated
  using ((select public.lit_appels()));
drop policy if exists appels_textes_lecteurs on public.appels_textes;
create policy appels_textes_lecteurs on public.appels_textes for select to authenticated
  using ((select public.lit_appels()));
-- Règle de toute nouvelle table (sql/2026-12-20-acces-freelance.sql) : jamais pour un freelance.
drop policy if exists sans_freelance on public.appels_resumes;
create policy sans_freelance on public.appels_resumes as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.appels_textes;
create policy sans_freelance on public.appels_textes as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));
drop policy if exists sans_freelance on public.appels_lecteurs;
create policy sans_freelance on public.appels_lecteurs as restrictive for all to authenticated
  using (not (select public.is_freelance())) with check (not (select public.is_freelance()));

-- Un résumé déposé ou retiré se voit tout de suite (sql/2026-12-31-echanges-rapides.sql).
do $$
begin
  if to_regprocedure('public.compter_tout_de_suite()') is not null then
    drop trigger if exists zz_compter_tout_de_suite on public.appels_resumes;
    create trigger zz_compter_tout_de_suite after insert or update or delete on public.appels_resumes
      for each statement execute function public.compter_tout_de_suite();
    drop trigger if exists zz_compter_tout_de_suite on public.appels_textes;
    create trigger zz_compter_tout_de_suite after insert or update or delete on public.appels_textes
      for each statement execute function public.compter_tout_de_suite();
    drop trigger if exists zz_compter_tout_de_suite on public.appels_lecteurs;
    create trigger zz_compter_tout_de_suite after insert or update or delete on public.appels_lecteurs
      for each statement execute function public.compter_tout_de_suite();
  end if;
end $$;

-- Les deux lecteurs, une seule fois : les comptes fondateurs dont le nom affiché commence par ces prénoms.
-- Un prénom absent ou porté par deux comptes : la liste reste vide et personne ne lit rien.
do $$
declare marc uuid[]; gianni uuid[];
begin
  if exists (select 1 from public.appels_lecteurs) then return; end if;
  select coalesce(array_agg(user_id) filter (where lower(display_name) ~ '^marc\M'), '{}'),
         coalesce(array_agg(user_id) filter (where lower(display_name) ~ '^gianni\M'), '{}')
    into marc, gianni
    from public.profiles where role = 'agency' and agency_role = 'founder';
  if cardinality(marc) = 1 and cardinality(gianni) = 1 then
    insert into public.appels_lecteurs (user_id) values (marc[1]), (gianni[1]);
  else
    raise warning 'appels_lecteurs reste vide : un compte fondateur par prénom attendu (trouvés : % et %).', cardinality(marc), cardinality(gianni);
  end if;
end $$;

-- ── Tout ce qu'un créateur fait arrive dans la cloche de l'agence (sql/2027-01-02-actions-createurs-cloche.sql) ──
create or replace function public.action_createur_cloche() returns trigger
  language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n jsonb; o jsonb; v_nom text; v_type text; v_id text; v_titre text; v_quoi text; v_detail text; v_trace uuid;
begin
  begin
    if public.activity_actor() is distinct from 'creator' then return null; end if;
    v_nom := public.my_creator();
    n := to_jsonb(new);
    o := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
    v_id := n->>'id';
    v_quoi := case when tg_op = 'INSERT' then 'new' else 'update' end;

    if tg_table_name = 'events' then
      if tg_op = 'INSERT' then return null; end if; -- un nouveau rendez-vous a déjà sa ligne
      v_type := 'event';
      v_titre := n->>'title';
      if coalesce((n->>'deleted')::boolean, false) and not coalesce((o->>'deleted')::boolean, false) then
        v_quoi := 'deleted';
      elsif (n->'date', n->'time', n->'title', n->'description') is not distinct from (o->'date', o->'time', o->'title', o->'description') then
        return null;
      end if;
      v_detail := concat_ws(' à ', to_char(nullif(n->>'date', '')::date, 'DD/MM'), nullif(nullif(n->>'time', ''), '—'));
    elsif tg_table_name = 'gifting' then
      if tg_op = 'UPDATE' then
        if (n->>'status') is not distinct from (o->>'status') then return null; end if;
        v_quoi := 'status';
      end if;
      v_type := 'gift';
      v_titre := coalesce(nullif(btrim(n->>'brand'), ''), n->>'product');
      v_detail := n->>'status';
    elsif tg_table_name = 'contacts' then
      if tg_op = 'UPDATE' and (n->'brand', n->'person', n->'role', n->'email', n->'phone') is not distinct from (o->'brand', o->'person', o->'role', o->'email', o->'phone') then
        return null;
      end if;
      v_type := 'contact';
      v_titre := n->>'brand';
    elsif tg_table_name = 'collab_posts' then
      if (n->>'stats_at') is not null and (n->>'stats_at') is distinct from (o->>'stats_at') then
        v_quoi := 'stats';
      elsif tg_op = 'UPDATE' then
        return null;
      end if;
      v_type := 'post';
      v_id := n->>'collab_id';
      select c.brand into v_titre from public.collabs c where c.id::text = v_id;
    elsif tg_table_name = 'creator_roadmap' then
      if (n->'self_cadence') is not distinct from (o->'self_cadence') then return null; end if;
      v_type := 'roadmap';
      select c.id::text into v_id from public.creators c where c.name = v_nom limit 1;
    end if;
    if v_type is null or coalesce(v_id, '') = '' or coalesce(v_nom, '') = '' then return null; end if;

    -- Le même changement du même objet, à moins de 10 minutes : une seule trace.
    select e.id into v_trace from public.activity_events e
     where e.target = 'agency' and e.object_type = v_type and e.object_id = v_id and e.what = v_quoi
       and e.updated_at > now() - interval '10 minutes'
     order by e.updated_at desc limit 1;
    if v_trace is not null then
      update public.activity_events set updated_at = now(), count = count + 1, object_title = left(v_titre, 120), excerpt = left(v_detail, 200)
       where id = v_trace;
    else
      insert into public.activity_events (target, creator, object_type, object_id, object_title, what, actor, excerpt, read_at)
      values ('agency', v_nom, v_type, v_id, left(v_titre, 120), v_quoi, left(public.activity_actor_name(), 60), left(v_detail, 200), now());
    end if;
  exception when others then
    null; -- jamais bloquant
  end;
  return null;
end $$;
revoke all on function public.action_createur_cloche() from public, anon, authenticated;

drop trigger if exists action_createur_cloche on public.events;
create trigger action_createur_cloche after update on public.events
  for each row execute function public.action_createur_cloche();
drop trigger if exists action_createur_cloche on public.gifting;
create trigger action_createur_cloche after insert or update on public.gifting
  for each row execute function public.action_createur_cloche();
drop trigger if exists action_createur_cloche on public.contacts;
create trigger action_createur_cloche after insert or update on public.contacts
  for each row execute function public.action_createur_cloche();
drop trigger if exists action_createur_cloche on public.collab_posts;
create trigger action_createur_cloche after insert or update on public.collab_posts
  for each row execute function public.action_createur_cloche();
drop trigger if exists action_createur_cloche on public.creator_roadmap;
create trigger action_createur_cloche after insert or update on public.creator_roadmap
  for each row execute function public.action_createur_cloche();

-- ============================================================================
-- DROITS DE L'API : ce bloc reste le DERNIER du fichier (vérifié par src/lib/setupSql.test.ts)
-- ----------------------------------------------------------------------------
-- Avant le 30/05/2026, Supabase donnait ces droits d'office à chaque nouvelle table. Un projet créé
-- depuis ne les donne plus (https://supabase.com/changelog/45329) : sans ce bloc, une base recréée
-- avec ce fichier aurait toutes ses tables, mais l'app ne pourrait ni les lire ni y écrire.
--
-- Ce sont les droits de la base en ligne, relevés le 29/12/2026. Ils n'ouvrent rien à eux seuls :
-- les règles d'accès (RLS) décident ensuite, ligne par ligne. Un visiteur sans compte n'a rien ici.
-- Une nouvelle table n'entre pas dans la liste : elle écrit ses droits à côté d'elle, comme
-- public.signatures.
-- ============================================================================
-- Le serveur (Edge Functions).
grant all on all tables in schema public to service_role;
grant usage, select, update on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Un compte connecté.
grant select, insert, update, delete on
  public.agency_activity, public.agency_mediakit, public.app_state_backups, public.athlete_pool,
  public.briefs, public.collab_steps, public.collabs, public.contacts, public.creator_base_meta,
  public.creator_lists, public.creator_mail_notes, public.creator_mail_settings,
  public.creator_mail_status_log, public.creator_mail_threads, public.creator_pool,
  public.creator_roadmap, public.creators, public.dm_a_envoyer, public.documents,
  public.email_activity, public.email_sequences, public.envoi_file, public.error_log, public.events,
  public.gifting, public.ideas, public.ig_messages, public.ig_planned, public.ig_profile_history,
  public.ig_profiles, public.ig_quota, public.ig_radar, public.ig_rivals, public.ig_sync_state,
  public.ig_threads, public.invoices, public.mail_reply_drafts, public.messages, public.module_rows,
  public.nav_seen, public.ne_plus_contacter, public.notes, public.profiles, public.prospects,
  public.push_subscriptions, public.regles_agence, public.sequence_enrollments, public.todo_routines,
  public.todos, public.tt_brand_status, public.tt_commercial, public.yt_channels, public.yt_quota,
  public.yt_radar
  to authenticated;
