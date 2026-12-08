-- ============================================================================
-- Radar Instagram : plafond du quota Meta à 60 % le jour, pour laisser de la marge au vivier
-- Titre Supabase : « Instagram · radar 60 % le jour »
-- ============================================================================
-- Décision de Gianni du 08/12/2026 (vivier de créatrices) : le 08/12, le radar
-- (ig-sourcing) avait déjà pris 79 % du quota Meta quand le vivier de 13 h 47 a
-- démarré, et le vivier s'est arrêté après 4 lectures. Le radar passe surtout
-- son quota à vérifier les marques citées.
--   1) La tâche ig-sourcing-2h (le jour) s'arrête désormais à 60 % du quota Meta
--      au lieu de 75 % (body "quota":60). Les lectures demandées par Claude ou
--      l'app (le vivier) gardent leur limite à 85 % (_shared/quotaMeta.ts) :
--      environ 25 points de marge à chaque passage du vivier.
--   2) La tâche de nuit ig-sourcing-nuit reste à 75 % (le vivier ne tourne pas la nuit).
-- Contrepartie : la vérification des nouvelles marques avance un peu moins vite le jour.
-- Retour arrière : relancer 2026-12-06-radar-75-et-nuit.sql.
-- Rien à déployer. Le secret reste celui de la tâche (rien à copier). Relançable sans risque.
-- ============================================================================
do $do$
declare v_cmd text;
begin
  select command into v_cmd from cron.job where jobname = 'ig-sourcing-2h';
  if v_cmd is null then
    raise notice 'Tâche ig-sourcing-2h introuvable : rien changé.';
    return;
  end if;
  v_cmd := regexp_replace(v_cmd, '"quota":\s*\d+', '"quota":60');
  perform cron.alter_job(job_id := (select jobid from cron.job where jobname = 'ig-sourcing-2h'), command := v_cmd);
end $do$;

-- Contrôle : ig-sourcing-2h à "quota":60, ig-sourcing-nuit à "quota":75, toutes deux actives.
select jobname, schedule, active, substring(command from '"quota":\s*(\d+)') as quota
  from cron.job where jobname like 'ig-sourcing%' order by jobname;
