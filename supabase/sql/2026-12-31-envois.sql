-- ============================================================================
-- 2026-12-31-envois.sql : suivre les documents envoyés par lien (page « Envois »)
-- ----------------------------------------------------------------------------
-- Demande de Marc (31/12) : savoir si une marque a bien reçu un brief, un bilan, une facture ou un
-- contrat. Le mail porte un lien vers app.ttpcreators.pro/recu/. La marque choisit entre « Ouvrir et
-- confirmer » (l'agence voit son nom et l'heure) et « Ouvrir sans confirmer » (rien n'est compté).
-- Jamais de traceur caché : sans confirmation, l'app dit seulement « Envoyé ».
--
-- Une ligne par document envoyé, avec sa copie figée dans le dossier privé « envois ». Le jeton (96
-- bits au hasard) est tiré par la base. `recu_le` et `recu_par` ne sont écrits que par la fonction
-- `envoi`, jamais par l'app. Factures, avoirs et devis : fondateurs seulement, fichier compris.
-- Aucun accès sans connexion : la page publique passe par la fonction. Relançable sans risque.
-- ============================================================================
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

-- Les échanges rapides entre appareils, si leur fichier est déjà passé (sql/2026-12-31-echanges-rapides.sql).
do $$
begin
  if to_regprocedure('public.compter_tout_de_suite()') is not null then
    execute format('drop trigger if exists %I on public.envois', 'zz_compter_tout_de_suite');
    execute format('create trigger %I after insert or update or delete on public.envois for each statement execute function public.compter_tout_de_suite()', 'zz_compter_tout_de_suite');
  end if;
end $$;

-- Contrôle : attendu 1, 4, false, false, 1, 2.
select
  (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'envois') as table_1,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'envois') as regles_4,
  has_table_privilege('anon', 'public.envois', 'select') as visiteur_lit_non,
  has_table_privilege('authenticated', 'public.envois', 'delete') as app_supprime_non,
  (select count(*) from storage.buckets where id = 'envois' and not public) as dossier_prive_1,
  (select count(*) from pg_policies where schemaname = 'storage' and policyname in ('envois_depot', 'envois_lecture')) as regles_dossier_2;
