-- TITRE : TTP Suite · Copie des fichiers dans Google Drive (2026-12-29)
-- ============================================================================
-- Chaque nuit, la fonction `copie-fichiers` copie dans le Google Drive de l'agence les fichiers
-- de l'app (contrats, factures, captures, briefs…) et les PDF et Word des mails reçus et envoyés.
-- Règles de rangement : supabase/functions/_shared/copieFichiers.ts.
--
--   1. fichiers_copies : le registre. Une ligne par fichier vu : où il est dans Drive, à quel
--      créateur et à quelle marque il se rattache, ou pourquoi il n'est pas copié (vidéo, trop
--      lourd, échec). Il évite de copier deux fois, et sert à l'outil `fichiers` d'Alfred.
--   2. fichiers_a_copier() : les fichiers de l'app pas encore copiés, avec leur créateur, leur
--      type et leur nom. Un fichier refusé est réessayé une fois par nuit, cinq nuits au plus.
--      p_chemin : ce fichier seulement (facture émise ou contrat signé à l'instant).
--   3. copie_fichiers_bilan() : les totaux affichés dans Paramètres, et l'état du dernier passage.
--      liens_drive() : « Voir dans Drive » dans l'app, pour les fondateurs (30 décembre 2026).
--   4. La tâche de nuit : toutes les 10 minutes de 1 h à 4 h 50 UTC (2 h à 5 h 50 à Paris en
--      hiver). Dès que tout est copié, les passages suivants de la nuit s'arrêtent aussitôt.
--
-- Tout est réservé au serveur (rôle service), sauf liens_drive() : un fondateur y lit seulement le chemin
-- d'un fichier et son identifiant dans Drive.
-- Rien n'est supprimé, ni dans l'app, ni dans Drive : un fichier supprimé dans l'app reste copié.
-- Ordre : fusion, ce SQL, puis déploiement de `copie-fichiers` et de `ttp-mcp`. Avant la fonction,
-- la tâche appelle une adresse vide, sans effet. Rien de destructif. Peut être relancé sans risque.
-- ============================================================================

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

-- La tâche de nuit. Le secret des crons est repris d'une tâche déjà en place (jamais écrit ici).
do $do$
declare v_secret text;
begin
  select substring(command from 'Bearer ([^'']+)') into v_secret
    from cron.job
   where (jobname = 'agent-watchdog' or jobname = 'tt-sync-quotidien' or command like '%functions/v1/gmail-%')
     and command like '%Bearer %'
   order by (jobname = 'agent-watchdog') desc, jobid limit 1;
  if v_secret is null or v_secret like 'REMPLACE_MOI%' then
    raise notice 'Secret des crons introuvable : tâche copie-fichiers non créée.';
    return;
  end if;
  perform cron.unschedule('copie-fichiers') where exists (select 1 from cron.job where jobname = 'copie-fichiers');
  perform cron.schedule('copie-fichiers', '*/10 1-4 * * *', format($cmd$
    select net.http_post(
      url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/copie-fichiers',
      headers := jsonb_build_object('Authorization', 'Bearer %s', 'Content-Type', 'application/json'),
      body := '{}'::jsonb, timeout_milliseconds := 120000);
  $cmd$, v_secret));
end $do$;

-- Contrôle : attendu 1, 3, 0, 1. (Le nombre de fichiers à copier est donné à la suite, pour info.)
select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'fichiers_copies') as regle_freelance,
  (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('fichiers_a_copier', 'copie_fichiers_bilan', 'liens_drive')) as fonctions,
  (select count(*) from information_schema.role_table_grants
    where table_schema = 'public' and table_name = 'fichiers_copies' and grantee in ('anon', 'authenticated')) as acces_de_l_app,
  (select count(*) from cron.job where jobname = 'copie-fichiers') as tache_de_nuit,
  (public.copie_fichiers_bilan()->>'restants')::int as a_copier_500_au_plus;
