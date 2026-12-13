-- TITRE : TTP Suite · Contrôle du matin, sauvegarde lisible du lundi, page dans l'alerte bug (2026-12-13)
-- ============================================================================
-- Lot 1 des « 20 idées du 13 décembre » (docs/feuille-de-route-decembre.md), idées 5, 6 et 7.
--
-- 1) L'alerte Telegram d'un bug (déclencheur alerte_bug, SQL 2026-12-01) dit aussi la page,
--    mais seulement si son titre est dans la liste fermée des pages de l'agence ci-dessous
--    (titres de src/lib/nav.tsx, vérifiés par src/lib/bugSignal.test.ts). report-error ne
--    demande pas de connexion : un autre texte n'arrive jamais dans Telegram.
-- 2) Cron « controle-matin » : 6 h et 7 h UTC, la fonction ne travaille qu'au passage de 8 h à
--    Paris (été comme hiver). Message à Marc seulement en cas de panne.
-- 3) Cron « sauvegarde-semaine » : le lundi à 5 h 30 UTC (6 h 30 à Paris l'hiver, 7 h 30
--    l'été). Le fichier Excel va dans Google Drive.
--
-- AVANT ce SQL : fusionner la PR, puis déployer controle-matin et sauvegarde-semaine (sinon les
-- deux crons appellent une fonction absente, sans autre dégât).
-- Le secret des crons est repris d'un cron existant : rien à coller. Rien de destructif. Peut
-- être relancé sans risque.
-- ============================================================================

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

-- Les deux crons (secret repris d'un cron existant, comme 2026-11-09-alerte-alfred.sql).
do $do$
declare v_secret text;
begin
  select substring(command from 'Bearer ([^'']+)') into v_secret
    from cron.job
   where (jobname = 'agent-watchdog' or jobname = 'tt-sync-quotidien' or command like '%functions/v1/gmail-%') and command like '%Bearer %'
   order by (jobname = 'agent-watchdog') desc, jobid limit 1;
  if v_secret is null or v_secret like 'REMPLACE_MOI%' then
    raise notice 'Secret des crons introuvable : controle-matin et sauvegarde-semaine NON planifiés.';
    return;
  end if;
  perform cron.unschedule('controle-matin') where exists (select 1 from cron.job where jobname = 'controle-matin');
  perform cron.schedule('controle-matin', '0 6,7 * * *', format($cmd$
    select net.http_post(
      url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/controle-matin',
      headers := jsonb_build_object('Authorization', 'Bearer %s', 'Content-Type', 'application/json'),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $cmd$, v_secret));
  perform cron.unschedule('sauvegarde-semaine') where exists (select 1 from cron.job where jobname = 'sauvegarde-semaine');
  perform cron.schedule('sauvegarde-semaine', '30 5 * * 1', format($cmd$
    select net.http_post(
      url := 'https://zizvggziggswhrbuyhuo.supabase.co/functions/v1/sauvegarde-semaine',
      headers := jsonb_build_object('Authorization', 'Bearer %s', 'Content-Type', 'application/json'),
      body := '{}'::jsonb,
      timeout_milliseconds := 120000
    );
  $cmd$, v_secret));
end $do$;

-- Contrôle (une ligne) : attendu « true · 1 · false · 2 »
select
  pg_get_functiondef('agent.alerte_bug()'::regprocedure) like '%v_page%'                               as page_dans_alerte,
  (select count(*) from pg_trigger where tgname = 'alerte_bug' and tgrelid = 'public.error_log'::regclass) as declencheur,
  has_function_privilege('authenticated', 'agent.alerte_bug()', 'execute')                             as connecte_execute,
  (select count(*) from cron.job where jobname in ('controle-matin', 'sauvegarde-semaine') and active)  as crons;
