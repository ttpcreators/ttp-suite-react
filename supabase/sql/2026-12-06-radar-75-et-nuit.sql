-- ============================================================================
-- Radar Instagram : plafond du quota Meta à 75 % et passages en plus la nuit
-- Titre Supabase : « Instagram · radar 75 % et nuit »
-- ============================================================================
-- Décision de Gianni du 06/12/2026 (vivier de créatrices) : le radar (ig-sourcing)
-- est le goulot pour vérifier les nouvelles créatrices (preuve des partenariats).
--   1) La tâche ig-sourcing-2h s'arrête désormais à 75 % du quota Meta au lieu de 60 %
--      (body "quota":75). La lecture des profils demandée par Claude ou l'app garde
--      sa marge jusqu'à 85 % (_shared/quotaMeta.ts). L'import de l'historique des DM
--      (75 %) est en pause (tâche ig-historique-import inactive).
--   2) Nouvelle tâche ig-sourcing-nuit : un passage de plus aux heures impaires de la
--      nuit (23 h 40, 1 h 40, 3 h 40, 5 h 40 UTC), entre ceux des heures paires : la nuit,
--      le radar passe toutes les heures, quand l'app ne sert à rien d'autre.
-- Le secret est repris de la tâche ig-sourcing-2h elle-même (rien à copier).
-- Relançable sans risque.
-- ============================================================================
do $do$
declare v_cmd text;
begin
  select command into v_cmd from cron.job where jobname = 'ig-sourcing-2h';
  if v_cmd is null then
    raise notice 'Tâche ig-sourcing-2h introuvable : rien changé.';
    return;
  end if;
  v_cmd := regexp_replace(v_cmd, '"quota":\s*\d+', '"quota":75');
  perform cron.alter_job(job_id := (select jobid from cron.job where jobname = 'ig-sourcing-2h'), command := v_cmd);
  perform cron.unschedule('ig-sourcing-nuit') where exists (select 1 from cron.job where jobname = 'ig-sourcing-nuit');
  perform cron.schedule('ig-sourcing-nuit', '40 1,3,5,23 * * *', v_cmd);
end $do$;

-- Contrôle : deux tâches actives, toutes les deux à "quota":75.
select jobname, schedule, active, substring(command from '"quota":\s*(\d+)') as quota
  from cron.job where jobname like 'ig-sourcing%' order by jobname;
